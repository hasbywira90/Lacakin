// Skor keandalan vendor (0-100), dihitung kode dari tiga komponen. Bobot bisa diatur tanpa mengubah kode solver.
//   Ketepatan waktu : persen pengiriman yang tiba sebelum waktu yang dijanjikan.
//   Kecepatan balas : tiap permintaan tarif dinilai 100 bila dibalas dalam 30 menit, turun linear ke 0 pada 24 jam,
//                     dan 0 bila tidak dibalas; skor = rata-rata.
//   Kestabilan tarif: 100 - (simpangan baku / rata-rata harga acuan riwayat) / 25% x 100, dibatasi 0-100 (butuh riwayat
//                     dari buku tarif, minimal 3 catatan).
// Skor baru ditampilkan dan dipakai bila vendor punya minimal 5 pengiriman tercatat. Komponen yang datanya belum ada
// dilewati, dan bobot sisanya dinormalkan.
import { pickReal } from './vendorEvents.js'

export const MIN_DELIVERIES = 5
export const MIN_QUOTES = 3
export const REPLY_FAST_MIN = 30
export const REPLY_SLOW_MIN = 1440
export const STABILITY_CV_ZERO = 0.25
export const DEFAULT_WEIGHTS = { ontime: 0.5, reply: 0.3, stability: 0.2 }
export const COMPONENT_LABEL = { ontime: 'ketepatan waktu', reply: 'kecepatan membalas tarif', stability: 'kestabilan tarif' }
const clamp = (x) => Math.max(0, Math.min(100, x))
const MIN = 60000

// vendor_event: { id, vendorId, orderId, promisedAt, deliveredAt|null, quoteRequestedAt, quoteRepliedAt|null }
// satu catatan memuat bagian pengiriman, bagian permintaan tarif, atau keduanya; bagian yang kosong bernilai null
export function scoreVendor(vendorId, events, quotes, weights = DEFAULT_WEIGHTS) {
  const mine = events.filter((e) => e.vendorId === vendorId)
  const deliv = mine.filter((e) => e.promisedAt != null && e.deliveredAt != null)
  const reqs = mine.filter((e) => e.quoteRequestedAt != null)
  const comp = { ontime: null, reply: null, stability: null }

  if (deliv.length) {
    const ok = deliv.filter((e) => e.deliveredAt <= e.promisedAt).length
    comp.ontime = { value: (100 * ok) / deliv.length, detail: `${ok} dari ${deliv.length} pengiriman tepat waktu` }
  }
  if (reqs.length) {
    const per = reqs.map((e) => (e.quoteRepliedAt == null ? 0 : clamp((100 * (REPLY_SLOW_MIN - (e.quoteRepliedAt - e.quoteRequestedAt) / MIN)) / (REPLY_SLOW_MIN - REPLY_FAST_MIN))))
    const unanswered = reqs.filter((e) => e.quoteRepliedAt == null).length
    const mins = reqs.filter((e) => e.quoteRepliedAt != null).map((e) => (e.quoteRepliedAt - e.quoteRequestedAt) / MIN).sort((a, b) => a - b)
    const med = mins.length ? (mins.length % 2 ? mins[mins.length >> 1] : (mins[mins.length / 2 - 1] + mins[mins.length / 2]) / 2) : null
    comp.reply = { value: per.reduce((s, x) => s + x, 0) / per.length, detail: `${reqs.length} permintaan${med != null ? `, median balasan ${med < 90 ? `${Math.round(med)} menit` : `${(med / 60).toFixed(1).replace('.', ',')} jam`}` : ''}${unanswered ? `, ${unanswered} belum dibalas` : ''}` }
  }
  const prices = quotes.filter((q) => q.vendorId === vendorId).map((q) => q.priceIdr)
  if (prices.length >= MIN_QUOTES) {
    const mean = prices.reduce((s, x) => s + x, 0) / prices.length
    const cv = Math.sqrt(prices.reduce((s, x) => s + (x - mean) ** 2, 0) / prices.length) / mean
    comp.stability = { value: clamp(100 * (1 - cv / STABILITY_CV_ZERO)), detail: `variasi harga acuan ${(cv * 100).toFixed(1).replace('.', ',')}% dari ${prices.length} catatan` }
  }

  const avail = Object.keys(comp).filter((k) => comp[k] && (weights[k] ?? 0) > 0)
  const wsum = avail.reduce((s, k) => s + weights[k], 0)
  const enough = deliv.length >= MIN_DELIVERIES
  const score = enough && wsum > 0 ? Math.round(avail.reduce((s, k) => s + (weights[k] / wsum) * comp[k].value, 0)) : null
  const ranked = Object.keys(comp).filter((k) => comp[k]).sort((a, b) => comp[a].value - comp[b].value)
  return { vendorId, score, enough, deliveries: deliv.length, comp, weakest: ranked[0] ?? null, weightsUsed: Object.fromEntries(avail.map((k) => [k, weights[k] / wsum])) }
}

// Skor semua vendor. Kejadian dan catatan tarif NYATA dipakai bila ada; contoh simulasi hanya dipakai bila belum ada
// data nyata sama sekali, dan skornya ditandai simulated (tampil berlabel SIMULASI, tidak dipakai solver).
export function scoreAll(vendors, events, quotes, weights) {
  const ev = pickReal(events ?? []), qs0 = pickReal(quotes ?? [])
  // skor dari kejadian nyata tidak dicampur tarif contoh: bila buku tarif masih simulasi, komponen kestabilan dilewati
  const qs = !ev.simulated && qs0.simulated ? { list: [], simulated: false } : qs0
  return Object.fromEntries(vendors.map((v) => {
    const s = scoreVendor(v.id, ev.list, qs.list, weights)
    return [v.id, { ...s, simulated: ev.simulated || (qs.simulated && !!s.comp.stability) }]
  }))
}

// pecahan penalti untuk solver: (100 - skor) / 100, hanya untuk vendor yang datanya cukup DAN berasal dari data nyata,
// agar usulan yang dinilai selama pilot tidak dipengaruhi riwayat contoh
export const relFracMap = (scores) => Object.fromEntries(Object.values(scores).filter((s) => s.score != null && !s.simulated).map((s) => [s.vendorId, (100 - s.score) / 100]))

// Riwayat contoh (SIMULASI): profil berbeda per vendor; vendor ke-3 sengaja punya sedikit pengiriman agar "data belum cukup" terlihat.
const PROFILES = [
  { n: 14, ontime: 0.93, reply: [10, 40], req: 6, miss: 0 },
  { n: 12, ontime: 0.67, reply: [240, 1500], req: 6, miss: 1 },
  { n: 4, ontime: 1, reply: [30, 120], req: 4, miss: 0 },
]
export function seedEvents(vendors, now = Date.now()) {
  const out = []
  let seed = 11
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  vendors.forEach((v, i) => {
    const p = PROFILES[i % PROFILES.length], late = Math.round(p.n * (1 - p.ontime))
    for (let k = 0; k < p.n; k++) {
      const promisedAt = now - (k * 2 + 2) * 86400000
      const isLate = k % Math.max(1, Math.floor(p.n / Math.max(1, late))) === 0 && k / Math.floor(p.n / Math.max(1, late)) < late
      out.push({ id: `E-${v.id}-d${k}`, vendorId: v.id, orderId: `RIW-${i}${k}`, promisedAt, deliveredAt: promisedAt + (isLate ? (45 + rnd() * 150) * MIN : -rnd() * 60 * MIN), quoteRequestedAt: null, quoteRepliedAt: null, simulated: true })
    }
    for (let k = 0; k < p.req; k++) {
      const req = now - (k * 11 + 3) * 86400000
      out.push({ id: `E-${v.id}-q${k}`, vendorId: v.id, orderId: null, promisedAt: null, deliveredAt: null, quoteRequestedAt: req, quoteRepliedAt: k < p.miss ? null : req + (p.reply[0] + rnd() * (p.reply[1] - p.reply[0])) * MIN, simulated: true })
    }
  })
  return out
}
