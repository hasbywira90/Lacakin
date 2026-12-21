// Riwayat contoh untuk UJI (bukan bagian aplikasi): buku tarif dan kejadian vendor buatan dengan pola tetap.
import { makeQuote } from '../../src/pricing/tarifBook.js'
import { manualPlan, replay } from '../../src/planning/solver.js'
import { HISTORY_HEADER } from '../../src/pilot/backtest.js'
import { HUBS, fmtJam } from '../../src/data/data.js'
const DAY = 86400000, MIN = 60000

// Riwayat contoh (SIMULASI) agar buku tarif tidak kosong: tarif berlaku sekarang tercatat pada umur tarifnya, tarif
// sebelumnya mengikuti pola tetap. Vendor ke-2 dibuat naik tajam supaya peringatan terlihat di demo.
const PATTERNS = [[0.97, 0.99, 1.0, 0.98], [0.76, 0.8, 0.78, 0.79], [1.02, 0.98, 1.0, 1.01]]
export function seedQuotes(vendors, now = Date.now()) {
  const out = []
  vendors.forEach((v, i) => {
    const pat = PATTERNS[i % PATTERNS.length], lastAt = now - v.rateAgeDays * DAY
    pat.forEach((f, j) => {
      const rates = { base: Math.round(v.base * f), perKm: Math.round(v.perKm * f), perKg: Math.round(v.perKg * f), min: Math.round(v.min * f) }
      out.push(makeQuote({ vendorId: v.id, rates, source: j % 2 ? 'manual' : 'csv', quotedAt: lastAt - (pat.length - j) * 28 * DAY, note: 'Riwayat contoh (simulasi)', simulated: true }))
    })
    out.push(makeQuote({ vendorId: v.id, rates: v, source: 'manual', quotedAt: lastAt, note: 'Tarif berlaku (simulasi)', simulated: true }))
  })
  return out
}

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

// riwayat contoh untuk uji mundur (dulu tombol 'Isi riwayat contoh' di aplikasi)
// Hari kerja (Senin–Sabtu) mundur dari `now`. Keputusan "nyata" = rencana manual dengan sebagian order dialihkan ke vendor
// lain (meniru kebiasaan dispatcher), biaya aktual = biaya model x derau deterministik. Semua berlabel SIMULASI: bukan bukti.
export function sampleHistoryCsv({ vehicles, vendors, genOrders, days = 20, perDay = 30, now = Date.now() }) {
  let seed = 20261
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const lines = [HISTORY_HEADER]
  let made = 0
  for (let k = 1; made < days && k < days * 2; k++) {
    const d = new Date(now - k * 86400000)
    if (d.getDay() === 0) continue
    made++
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const orders = genOrders(perDay, 1000 + k * 37)
    const ctx = { orders, vehicles, vendors }
    const man = manualPlan(ctx)
    const assign = { ...man.assign }
    const used = {}
    for (const o of orders) if (vendors.some((v) => v.id === assign[o.id])) used[assign[o.id]] = (used[assign[o.id]] || 0) + 1
    for (const o of orders) {
      if (rnd() >= 0.15) continue // kebiasaan: sebagian order dialihkan ke vendor langganan yang masih punya slot
      const vd = vendors[Math.floor(rnd() * vendors.length)]
      if (vd.id === assign[o.id] || o.kg > vd.maxKg || (used[vd.id] || 0) >= vd.slots) continue
      if (used[assign[o.id]]) used[assign[o.id]]--
      used[vd.id] = (used[vd.id] || 0) + 1
      assign[o.id] = vd.id
    }
    const rows = Object.fromEntries(replay(ctx, assign).rows.map((r) => [r.order.id, r]))
    for (const o of orders) {
      const r = rows[o.id], own = vehicles.some((v) => v.id === assign[o.id])
      const noise = own ? 1 + (rnd() - 0.5) * 0.16 : 1 + (rnd() - 0.4) * 0.12
      const cost = own && rnd() < 0.6 ? '' : Math.round((r.cost * noise) / 1000) * 1000 // biaya armada sendiri sering tidak dirinci per order
      const hub = HUBS.find((h) => h.id === o.hub)?.short ?? o.hub
      lines.push([day, o.id, o.client, hub, o.dest, '', '', '', o.kg, fmtJam(o.deadline), assign[o.id], cost].join(','))
    }
  }
  return lines.join('\n')
}
