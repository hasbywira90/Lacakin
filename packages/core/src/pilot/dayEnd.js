// Ringkasan akhir hari: biaya realisasi (simulasi) dibanding rencana manual, plus perbandingan skenario lain
// sebagai USULAN AWAL untuk besok. Pendapatan per order belum ada di data, jadi ukuran "untung/rugi" di sini
// adalah selisih biaya terhadap rencana manual, bukan margin.
import { K, PRESETS } from '../planning/solver.js'
import { fmtJam } from '../data/data.js'
import { slowFactor } from '../planning/tracking.js'

// Realisasi simulasi: tiap kendaraan sendiri berjalan slowFactor× lebih lambat dari rencana (sama dengan peta pelacakan).
// Jam tambahan dibayar sebagai biaya sopir; order yang melewati batas jam dihitung terlambat.
export function realize(p) {
  let extraCost = 0, late = 0
  const lateIds = []
  for (const r of p.routes) {
    if (!r.seq.length) continue
    const f = slowFactor(r.id)
    extraCost += r.hours * (f - 1) * K.driverPerHour
    for (const s of r.stops) if (s.slack - (s.arrive - K.departH) * (f - 1) < 0) { late++; lateIds.push(s.id) }
  }
  for (const v of p.vendorTrips) if (v.stops.some((s) => s.slack < 0)) { late++; lateIds.push(v.orderId) }
  const t = p.totals
  return { plan: t.total, extraCost, actual: t.total + extraCost, co2: t.co2, late, lateIds, nOwn: t.nOwn, nVendor: t.nVendor }
}

export function daySummary({ plan, manual, scenario, P }) {
  if (!plan || !manual || !P?.ready) return null
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const today = realize(plan), base = realize(manual)
  const diff = base.actual - today.actual // positif = lebih hemat dari rencana manual
  const alts = Object.entries(P.scen).map(([k, p]) => ({ key: k, label: PRESETS[k].label, ...realize(p), current: k === scenario }))
  const best = [...alts].sort((a, b) => a.actual - b.actual)[0]
  return { label, today, base, diff, alts, best, bestIsToday: best.key === scenario }
}

// ---- ekspor CSV ----
const q = (v) => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t }
export const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n')
export const dayStamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// satu baris per order: siapa yang mengantar, biaya, dan hasilnya (tepat waktu atau terlambat menurut simulasi)
export function ordersCsv({ plan, vendors }, sum) {
  const late = new Set(sum.today.lateIds)
  const head = ['order_id', 'klien', 'hub_asal', 'tujuan', 'berat_kg', 'batas_jam', 'pelaksana', 'jenis', 'jarak_total_rute_pelaksana_km', 'biaya_alokasi_rp', 'margin_jam_rencana', 'status_rencana', 'hasil_simulasi']
  const rows = plan.rows.map((r) => {
    const o = r.order
    const who = r.own ? r.resId : vendors.find((v) => v.id === r.resId)?.name ?? r.resId
    const hasil = r.status === 'tidak-layak' ? 'tidak layak (tidak dihitung)' : late.has(o.id) ? 'terlambat' : 'tepat waktu'
    return [o.id, o.client, o.hub, o.dest, o.kg, fmtJam(o.deadline), who, r.own ? 'armada sendiri' : 'vendor', r.km != null ? r.km.toFixed(1) : '', Math.round(r.cost ?? 0), r.slack.toFixed(2), r.status, hasil]
  })
  return toCsv([head, ...rows])
}

export function summaryCsv(sum, tanggal) {
  const rp = (n) => Math.round(n)
  const t = sum.today
  const rows = [
    ['ringkasan_hari', tanggal], ['catatan', 'Data simulasi. Selisih = biaya rencana manual dikurangi biaya realisasi; pendapatan per order belum ada di data.'],
    ['skenario_dipakai', sum.label], ['order_armada_sendiri', t.nOwn], ['order_vendor', t.nVendor], ['order_terlambat', t.late],
    ['biaya_rencana_rp', rp(t.plan)], ['biaya_jam_tambahan_rp', rp(t.extraCost)], ['biaya_realisasi_rp', rp(t.actual)], ['biaya_manual_rp', rp(sum.base.actual)],
    ['selisih_vs_manual_rp', rp(sum.diff)], ['hasil', sum.diff >= 0 ? 'untung (lebih hemat dari manual)' : 'rugi (lebih boros dari manual)'], ['emisi_kg_co2e', rp(t.co2)],
    [], ['perbandingan_skenario'], ['skenario', 'biaya_realisasi_rp', 'emisi_kg_co2e', 'order_terlambat', 'dipakai_hari_ini', 'terbaik'],
    ...sum.alts.map((a) => [a.label, rp(a.actual), rp(a.co2), a.late, a.current ? 'ya' : '', a.key === sum.best.key ? 'ya' : '']),
    [], ['usulan_besok', sum.best.label], ['catatan_usulan', 'Usulan awal, bukan keputusan; dihitung ulang besok dengan cuaca, kemacetan, dan armada tersedia.'],
  ]
  return toCsv(rows)
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
