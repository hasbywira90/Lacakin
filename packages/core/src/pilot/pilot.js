// Pilot bayangan (Tahap 3): 2–4 minggu, dispatcher tetap memutuskan sendiri, Lacakin mencatat usulan dan keputusan nyata.
// Semua angka di sini dihitung kode dari decision_record NYATA dalam periode pilot (catatan simulasi tidak ikut, kecuali
// pratinjau yang diberi label). Hipotesis dan aturan keputusan sama dengan yang tertulis sejak awal prototipe:
//   H1 data masuk · H2 lebih murah (>= 5% lolos, < 2% gagal) · H3 dipakai (>= 60% lolos, < 30% gagal) · H4 mau membayar
//   · H5 penjelasan AI berguna. H4 dan H5 tidak bisa diukur aplikasi: dicatat manual oleh tim.
import { BT } from './backtest.js'
import { toCsv } from './dayEnd.js'

export const PILOT = {
  WEEKS: [2, 3, 4],       // lama pilot yang boleh dipilih
  H3_PASS: 0.6,           // minimal 60% usulan disetujui (sama persis, atau berbeda tapi dinilai masuk akal)
  H3_FAIL: 0.3,           // di bawah 30% dianggap gagal
  MIN_JUDGED: 100,        // minimal order yang sudah dinilai sebelum H3 diputuskan (ASUMSI tim, bukan dari data)
}

// alasan dispatcher saat keputusan nyata berbeda dari usulan
export const FEEDBACK_REASONS = [
  { id: 'info', label: 'Ada informasi yang tidak dimiliki Lacakin', hint: 'permintaan klien, akses lokasi, kondisi kendaraan atau driver' },
  { id: 'tarif', label: 'Tarif atau ketersediaan vendor berbeda dari data', hint: 'vendor penuh, harga hari itu lain' },
  { id: 'relasi', label: 'Kebiasaan atau hubungan dengan vendor/driver', hint: 'jatah vendor, kesepakatan tidak tertulis' },
  { id: 'usulan', label: 'Usulan tidak masuk akal', hint: 'rute, muatan, atau jam tidak mungkin' },
  { id: 'lain', label: 'Lainnya', hint: 'jelaskan di catatan' },
]
export const reasonLabel = (id) => FEEDBACK_REASONS.find((r) => r.id === id)?.label ?? id

export const MANUAL_STATUS = ['belum', 'lolos', 'gagal'] // H4 dan H5

const pad = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)

// pengaturan pilot yang sah (dokumen 'pilot' di server); null bila belum dimulai
export function cleanPilot(p) {
  if (!p || !isDay(p.start)) return null
  const weeks = PILOT.WEEKS.includes(Number(p.weeks)) ? Number(p.weeks) : 4
  const manual = (s) => (MANUAL_STATUS.includes(s?.status) ? { status: s.status, note: String(s.note ?? '').slice(0, 500) } : { status: 'belum', note: '' })
  return { start: p.start, weeks, h4: manual(p.h4), h5: manual(p.h5) }
}

// hari kerja pilot (Senin–Sabtu), dari tanggal mulai sampai akhir periode
export function pilotDays(pilot) {
  const out = [], d = parse(pilot.start), end = parse(pilot.start)
  end.setDate(end.getDate() + pilot.weeks * 7 - 1)
  for (; d <= end; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0) out.push(keyOf(d))
  return out
}
export const pilotEnd = (pilot) => { const d = parse(pilot.start); d.setDate(d.getDate() + pilot.weeks * 7 - 1); return keyOf(d) }

const isSim = (r) => !!(r.simulated || r.baselineSimulated)
const compared = (r) => r.baselineCostIdr != null && r.recommendedCostIdr != null && r.baselineDecision && r.recommendedResource
const same = (r) => r.baselineDecision === r.recommendedResource
// "disetujui": keputusan nyata sama dengan usulan, atau berbeda tetapi dispatcher menilai usulannya masuk akal
const judged = (r) => same(r) || typeof r.feedback?.reasonable === 'boolean'
const accepted = (r) => same(r) || r.feedback?.reasonable === true

// catatan yang masuk hitungan pilot: dalam periode, sudah dibandingkan, dan nyata (atau semua bila pratinjau simulasi)
export function pilotRecords(records, pilot, { includeSimulated = false } = {}) {
  const end = pilotEnd(pilot)
  return records.filter((r) => r.day >= pilot.start && r.day <= end && compared(r) && (includeSimulated || !isSim(r)))
}

const pctTxt = (x) => `${(x * 100).toFixed(1).replace('.', ',')}%`

// kartu nilai pilot: H1–H5 dan putusan menurut aturan keputusan
export function pilotSummary(records, pilot, { today, includeSimulated = false } = {}) {
  const rs = pilotRecords(records, pilot, { includeSimulated })
  const days = [...new Set(rs.map((r) => r.day))].sort()
  const end = pilotEnd(pilot), over = today > end

  // H2: biaya menurut model yang sama, usulan vs keputusan nyata; batas keras: usulan tidak boleh menambah order telat
  const baseline = rs.reduce((s, r) => s + r.baselineCostIdr, 0), rec = rs.reduce((s, r) => s + r.recommendedCostIdr, 0)
  const saving = baseline - rec, savingPct = baseline ? saving / baseline : 0
  const late = { rec: rs.filter((r) => r.lateRecommended).length, base: rs.filter((r) => r.lateBaseline).length }
  const withCost = rs.filter((r) => r.actualCostIdr != null)
  const actual = withCost.reduce((s, r) => s + r.actualCostIdr, 0), model = withCost.reduce((s, r) => s + r.baselineCostIdr, 0)
  const calib = { n: withCost.length, actual, model, bias: actual ? (model - actual) / actual : null, wape: actual ? withCost.reduce((s, r) => s + Math.abs(r.baselineCostIdr - r.actualCostIdr), 0) / actual : null }
  const h2 = { saving, savingPct, baseline, recommended: rec, late, calib, reasons: [] }
  if (days.length < BT.MIN_DAYS || rs.length < BT.MIN_ORDERS) { h2.code = 'kurang-data'; h2.reasons.push(`Baru ${days.length} hari dan ${rs.length} order dibandingkan; perlu minimal ${BT.MIN_DAYS} hari dan ${BT.MIN_ORDERS} order.`) }
  else if (late.rec > late.base) { h2.code = 'melanggar'; h2.reasons.push(`Usulan punya ${late.rec} order telat, keputusan nyata ${late.base}.`) }
  else if (calib.n < BT.MIN_CALIB) { h2.code = 'belum-kalibrasi'; h2.reasons.push(`Baru ${calib.n} order punya biaya aktual; perlu minimal ${BT.MIN_CALIB} untuk memeriksa model biaya terhadap tagihan.`) }
  else if (Math.abs(calib.bias) > BT.CALIB_MAX_BIAS) { h2.code = 'belum-kalibrasi'; h2.reasons.push(`Model biaya meleset ${pctTxt(calib.bias)} dari biaya aktual (batas ±${BT.CALIB_MAX_BIAS * 100}%). Perbaiki asumsi biaya atau tarif dulu.`) }
  else if (savingPct >= BT.PASS) h2.code = 'lolos'
  else if (savingPct < BT.FAIL) h2.code = 'gagal'
  else h2.code = 'abu-abu'

  // H3: persen usulan yang disetujui di antara order yang sudah dinilai
  const nJudged = rs.filter(judged).length, nAccepted = rs.filter(accepted).length, nSame = rs.filter(same).length
  const differing = rs.filter((r) => !same(r)), pending = differing.filter((r) => typeof r.feedback?.reasonable !== 'boolean')
  const reasons = FEEDBACK_REASONS.map((x) => ({ ...x, n: differing.filter((r) => r.feedback?.reason === x.id).length })).filter((x) => x.n)
  const rate = nJudged ? nAccepted / nJudged : null
  const h3 = { judged: nJudged, accepted: nAccepted, same: nSame, differing: differing.length, pending: pending.length, rate, reasons }
  h3.code = nJudged < PILOT.MIN_JUDGED ? 'kurang-data' : rate >= PILOT.H3_PASS ? 'lolos' : rate < PILOT.H3_FAIL ? 'gagal' : 'abu-abu'

  // H1: data nyata benar-benar masuk; gagal bila periode selesai tanpa cukup hari
  const h1 = { days: days.length, code: days.length >= BT.MIN_DAYS ? 'lolos' : over ? 'gagal' : 'berjalan' }

  const outcome = decide({ h1: h1.code, h2: h2.code, h3: h3.code, h4: pilot.h4.status })
  return { pilot, end, over, records: rs, days, n: rs.length, simulated: rs.some(isSim), h1, h2, h3, h4: pilot.h4, h5: pilot.h5, outcome }
}

// aturan keputusan (tidak berubah sejak awal prototipe)
export const RULES = [
  { id: 'lanjut', label: 'Lanjut', when: 'H1 sampai H4 lolos: buka tahap berikutnya di roadmap.' },
  { id: 'sumber-uang', label: 'Ubah sumber uang', when: 'H1–H3 lolos tetapi H4 gagal: cari pembayar lain atau model harga lain, jangan ubah produk.' },
  { id: 'proses', label: 'Ubah proses atau antarmuka', when: 'H2 lolos tetapi H3 gagal: solver menghemat tetapi dispatcher tidak memakainya.' },
  { id: 'produk', label: 'Ubah produk atau berhenti', when: 'H1 atau H2 gagal: tanpa data atau tanpa selisih biaya, tidak ada yang bisa dijual.' },
]
export function decide({ h1, h2, h3, h4 }) {
  if (h1 === 'gagal' || h2 === 'gagal' || h2 === 'melanggar') return { id: 'produk', ...RULES[3] }
  if (h2 === 'lolos' && h3 === 'gagal') return { id: 'proses', ...RULES[2] }
  if (h1 === 'lolos' && h2 === 'lolos' && h3 === 'lolos' && h4 === 'gagal') return { id: 'sumber-uang', ...RULES[1] }
  if (h1 === 'lolos' && h2 === 'lolos' && h3 === 'lolos' && h4 === 'lolos') return { id: 'lanjut', ...RULES[0] }
  const missing = []
  if (h1 !== 'lolos') missing.push('H1 (hari dengan data nyata)')
  if (h2 !== 'lolos') missing.push('H2 (selisih biaya)')
  if (h3 !== 'lolos') missing.push('H3 (usulan disetujui)')
  if (h4 !== 'lolos' && h4 !== 'gagal') missing.push('H4 (kesediaan membayar, dicatat manual)')
  return { id: 'belum', label: 'Belum bisa diputuskan', when: `Menunggu ${missing.join(', ')}.` }
}

// progres per hari pilot: apa yang sudah masuk
export function dayProgress(records, pilot, { today, includeSimulated = false } = {}) {
  const rs = pilotRecords(records, pilot, { includeSimulated })
  const by = {}
  for (const r of rs) (by[r.day] ||= []).push(r)
  return pilotDays(pilot).map((day) => {
    const list = by[day] ?? []
    const diff = list.filter((r) => !same(r))
    const row = {
      day, n: list.length, same: list.length - diff.length, saving: list.reduce((s, r) => s + r.baselineCostIdr - r.recommendedCostIdr, 0),
      baseline: list.reduce((s, r) => s + r.baselineCostIdr, 0), withCost: list.filter((r) => r.actualCostIdr != null).length,
      differing: diff.length, judged: diff.filter((r) => typeof r.feedback?.reasonable === 'boolean').length, frozen: list.some((r) => r.frozen),
    }
    row.status = day > today ? 'nanti' : !list.length ? (day === today ? 'hari-ini' : 'kosong') : row.withCost < list.length || row.judged < row.differing ? 'sebagian' : 'lengkap'
    return row
  })
}

// langkah harian dispatcher; done = sudah, null = tidak berlaku
export function todayChecklist({ day, source, proposal, actual, records }) {
  const today = records.filter((r) => r.day === day && compared(r) && !isSim(r))
  const diff = today.filter((r) => !same(r))
  const realOrders = source?.kind === 'unggahan' && !source.validation?.fatal // order hari ini dari unggahan, bukan data contoh
  return [
    { id: 'orders', label: 'Unggah order hari ini', detail: realOrders ? `${source.name}` : 'Masih data contoh', done: !!realOrders, tab: 'data' },
    { id: 'proposal', label: 'Setujui usulan pagi (dibekukan)', detail: proposal?.day === day ? `${proposal.scenario} · ${new Date(proposal.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : 'Belum; perbandingan memakai usulan terkini', done: proposal?.day === day, tab: 'plan' },
    // dari catatan tersimpan, bukan unggahan terakhir: contoh simulasi sesudahnya tidak menghapus keputusan nyata yang sudah tercatat
    { id: 'actual', label: 'Unggah keputusan nyata', detail: today.length ? `${today.length} order tercatat` : actual?.day === day && !actual.simulated ? `${Object.keys(actual.assign).length} order` : 'Belum', done: today.length > 0 || (actual?.day === day && !actual.simulated), tab: 'shadow' },
    { id: 'cost', label: 'Isi biaya aktual (kolom biaya_aktual)', detail: today.length ? `${today.filter((r) => r.actualCostIdr != null).length} dari ${today.length} order` : '—', done: today.length ? today.every((r) => r.actualCostIdr != null) : false, tab: 'shadow' },
    { id: 'feedback', label: 'Beri alasan untuk order yang berbeda', detail: today.length ? `${diff.filter((r) => typeof r.feedback?.reasonable === 'boolean').length} dari ${diff.length} order` : '—', done: today.length ? diff.every((r) => typeof r.feedback?.reasonable === 'boolean') : false, tab: 'shadow' },
  ]
}

export const H_LABEL = {
  lolos: 'Lolos', gagal: 'Gagal', 'abu-abu': 'Belum meyakinkan', 'kurang-data': 'Data belum cukup', melanggar: 'Tidak sah',
  'belum-kalibrasi': 'Model belum terkalibrasi', berjalan: 'Berjalan', belum: 'Belum dicatat',
}

// laporan pilot per order (CSV)
export function pilotCsv(summary, nameOf = (x) => x) {
  const s = summary
  return toCsv([
    ['tanggal', 'order_id', 'klien', 'tujuan', 'usulan', 'biaya_model_usulan_rp', 'keputusan_nyata', 'biaya_model_nyata_rp', 'selisih_rp', 'biaya_aktual_rp', 'sama', 'masuk_akal', 'alasan', 'catatan', 'usulan_dibekukan', 'telat_usulan', 'telat_nyata', 'simulasi'],
    ...s.records.map((r) => [r.day, r.orderId, r.client, r.dest, nameOf(r.recommendedResource), r.recommendedCostIdr, nameOf(r.baselineDecision), r.baselineCostIdr, r.baselineCostIdr - r.recommendedCostIdr, r.actualCostIdr ?? '', same(r) ? 'ya' : 'tidak',
      same(r) ? '' : typeof r.feedback?.reasonable === 'boolean' ? (r.feedback.reasonable ? 'ya' : 'tidak') : 'belum dinilai', r.feedback?.reason ? reasonLabel(r.feedback.reason) : '', r.feedback?.note ?? '', r.frozen ? 'ya' : 'tidak', r.lateRecommended ? 'ya' : 'tidak', r.lateBaseline ? 'ya' : 'tidak', isSim(r) ? 'ya' : 'tidak']),
    [], ['ringkasan'],
    ['periode', `${s.pilot.start} s.d. ${s.end}`], ['hari_dengan_data', s.days.length], ['order_dibandingkan', s.n],
    ['H2_selisih_rp', Math.round(s.h2.saving)], ['H2_selisih_persen', (s.h2.savingPct * 100).toFixed(2)], ['H2_putusan', H_LABEL[s.h2.code]],
    ['H2_order_biaya_aktual', s.h2.calib.n], ['H2_bias_model_persen', s.h2.calib.bias == null ? '' : (s.h2.calib.bias * 100).toFixed(2)],
    ['H3_disetujui', s.h3.accepted], ['H3_dinilai', s.h3.judged], ['H3_persen', s.h3.rate == null ? '' : (s.h3.rate * 100).toFixed(1)], ['H3_putusan', H_LABEL[s.h3.code]],
    ['H4', H_LABEL[s.h4.status]], ['H5', H_LABEL[s.h5.status]], ['aturan_keputusan', s.outcome.label],
    ['catatan', 'Biaya usulan dan keputusan nyata dihitung dengan model biaya Lacakin yang sama; biaya aktual dipakai untuk memeriksa model.'],
  ])
}
