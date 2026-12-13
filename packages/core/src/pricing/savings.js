// Laporan penghematan: catatan keputusan per order (rekomendasi Lacakin vs keputusan nyata), dihitung kode.
// Penghematan = biaya patokan (keputusan nyata) - biaya rekomendasi, HANYA untuk order yang kedua nilainya tercatat.
// Order tanpa patokan tidak dihitung dan jumlahnya ditampilkan.
import { toCsv } from '../pilot/dayEnd.js'

const pad = (n) => String(n).padStart(2, '0')
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const toDate = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export const weekKey = (day) => { const d = toDate(day), back = (d.getDay() + 6) % 7; d.setDate(d.getDate() - back); return dayKey(d.getTime()) } // Senin
export const monthKey = (day) => day.slice(0, 7)

// decision_record: { id, day, orderId, client, dest, kg, recommendedScenario, recommendedResource, recommendedCostIdr,
//   baselineDecision, baselineCostIdr|null, baselineSimulated, chosenBy, chosenAt, approved, mode: 'shadow'|'live', simulated,
//   // pilot bayangan (Tahap 3), diisi dari perbandingan dengan keputusan nyata:
//   frozen (usulan dibekukan sebelum keputusan nyata), lateRecommended, lateBaseline, actualCostIdr|null (tagihan nyata),
//   feedback: { reasonable: bool, reason, note, by, at } (penilaian dispatcher atas usulan yang berbeda) }
export const recordId = (day, orderId) => `${day}|${orderId}`

// gabungkan catatan baru ke yang lama; patokan lama tidak terhapus oleh catatan tanpa patokan. Biaya aktual dan penilaian
// dispatcher tetap selama pasangan usulan dan keputusan nyatanya sama; bila keputusan nyata berubah, penilaian lama dibuang
// (penilaian itu untuk pasangan yang lain).
export const isSimRecord = (r) => !!(r.simulated || r.baselineSimulated)

export function mergeRecords(existing, incoming) {
  const map = new Map(existing.map((r) => [r.id, r]))
  for (const n of incoming) {
    const old = map.get(n.id)
    if (!old) { map.set(n.id, n); continue }
    // bukti pilot: catatan nyata yang sudah punya patokan tidak pernah ditimpa data simulasi (contoh simulasi untuk order yang sama)
    if (!isSimRecord(old) && old.baselineCostIdr != null && isSimRecord(n)) continue
    const keepBase = n.baselineCostIdr == null && old.baselineCostIdr != null
    const merged = { ...old, ...n, ...(keepBase ? { baselineDecision: old.baselineDecision, baselineCostIdr: old.baselineCostIdr, baselineSimulated: old.baselineSimulated } : {}) }
    const samePair = merged.baselineDecision === old.baselineDecision && merged.recommendedResource === old.recommendedResource
    if (!samePair) { if (!('feedback' in n)) delete merged.feedback; if (n.actualCostIdr == null) merged.actualCostIdr = null }
    else if (n.actualCostIdr == null && old.actualCostIdr != null) merged.actualCostIdr = old.actualCostIdr
    map.set(n.id, merged)
  }
  return [...map.values()].sort((a, b) => a.chosenAt - b.chosenAt).slice(-5000)
}

const base = (o, ctx) => ({ id: recordId(ctx.day, o.id), day: ctx.day, orderId: o.id, client: o.client, dest: o.dest, kg: o.kg, recommendedScenario: ctx.scenario, chosenBy: ctx.who, chosenAt: ctx.at, approved: !!ctx.approved, mode: ctx.mode, simulated: !!ctx.simulated, baselineDecision: null, baselineCostIdr: null, baselineSimulated: false })

// dari rencana yang disetujui: rekomendasi tercatat, patokan belum ada
export const planRecords = (plan, ctx) => plan.rows.map((r) => ({ ...base(r.order, ctx), recommendedResource: r.resId, recommendedCostIdr: Math.round(r.cost) }))

// dari perbandingan bayangan (compareShadow): rekomendasi dan patokan sama-sama tercatat. opts.actualCosts: biaya aktual per
// order (CSV keputusan nyata); opts.frozen: usulan dibandingkan adalah usulan yang dibekukan sebelum keputusan nyata.
export const comparisonRecords = (cmp, ctx, baselineSimulated = false, { actualCosts = {}, frozen = false } = {}) => cmp.diffs.map((d) => ({
  ...base(d.order, ctx), recommendedResource: d.proposed, recommendedCostIdr: Math.round(d.costProposed), baselineDecision: d.actual, baselineCostIdr: Math.round(d.costActual), baselineSimulated,
  frozen: !!frozen, lateRecommended: !!d.lateProposed, lateBaseline: !!d.lateActual, actualCostIdr: actualCosts[d.order.id] ?? null,
}))

// ringkasan satu kumpulan catatan
export function summarize(records) {
  const withBase = records.filter((r) => r.baselineCostIdr != null && r.recommendedCostIdr != null)
  const saving = withBase.reduce((s, r) => s + (r.baselineCostIdr - r.recommendedCostIdr), 0)
  const approved = records.filter((r) => r.approved).length
  return {
    total: records.length, compared: withBase.length, noBaseline: records.length - withBase.length,
    saving, baselineTotal: withBase.reduce((s, r) => s + r.baselineCostIdr, 0),
    approvedPct: records.length ? approved / records.length : null,
    simulated: records.some((r) => r.simulated || r.baselineSimulated),
    top: [...withBase].map((r) => ({ ...r, diff: r.baselineCostIdr - r.recommendedCostIdr })).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 5),
  }
}

// per minggu (Senin) atau per bulan, terbaru dulu
export function buckets(records, kind) {
  const keyOf = kind === 'month' ? monthKey : weekKey, g = {}
  for (const r of records) (g[keyOf(r.day)] ||= []).push(r)
  return Object.keys(g).sort().reverse().map((k) => ({ key: k, records: g[k], ...summarize(g[k]) }))
}

export const savingsCsv = (records, nameOf = (x) => x) => toCsv([
  ['tanggal', 'order_id', 'klien', 'tujuan', 'skenario', 'rekomendasi', 'biaya_rekomendasi_rp', 'keputusan_patokan', 'biaya_patokan_rp', 'selisih_rp', 'disetujui', 'mode', 'oleh', 'simulasi'],
  ...records.map((r) => [r.day, r.orderId, r.client, r.dest, r.recommendedScenario, nameOf(r.recommendedResource), r.recommendedCostIdr, r.baselineDecision ? nameOf(r.baselineDecision) : '', r.baselineCostIdr ?? '', r.baselineCostIdr != null ? r.baselineCostIdr - r.recommendedCostIdr : 'tanpa patokan', r.approved ? 'ya' : 'tidak', r.mode, r.chosenBy, r.simulated || r.baselineSimulated ? 'ya' : 'tidak']),
])

// riwayat contoh (SIMULASI): beberapa hari mundur dari rencana dan rencana manual saat ini, dengan variasi kecil yang deterministik
export function sampleHistory({ plan, manual, scenario, who, days = 28, now = Date.now() }) {
  const out = [], mrows = Object.fromEntries(manual.rows.map((r) => [r.order.id, r]))
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  for (let k = 1; k <= days; k++) {
    const at = now - k * 86400000, wd = new Date(at).getDay()
    if (wd === 0) continue // tanpa pengiriman hari Minggu
    const ctx = { day: dayKey(at), scenario, who, at, approved: rnd() < 0.85, mode: 'shadow', simulated: true }
    for (const r of plan.rows) {
      if (rnd() > 0.45) continue
      const m = mrows[r.order.id]; if (!m) continue
      out.push({ ...base(r.order, ctx), recommendedResource: r.resId, recommendedCostIdr: Math.round(r.cost * (0.96 + rnd() * 0.08)), baselineDecision: m.resId, baselineCostIdr: rnd() < 0.12 ? null : Math.round(m.cost * (0.97 + rnd() * 0.08)), baselineSimulated: true })
    }
  }
  return out.map((r) => (r.baselineCostIdr == null ? { ...r, baselineDecision: null, baselineSimulated: false } : r))
}
