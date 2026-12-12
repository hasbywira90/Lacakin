// Margin per order = tarif klien - biaya. Dihitung kode, bukan LLM. Tarif klien yang kosong TIDAK ditebak:
// order itu ditandai "belum diisi" dan tidak ikut jumlah margin.
//
// Biaya armada sendiri (satu rute, lalu dibagi ke order menurut kg):
//   solar (liter x harga) + tol dan perawatan (km x Rp/km) + sopir (jam x Rp/jam) + penyusutan, gaji, asuransi (Rp/hari per tipe)
//   km sudah mencakup perjalanan pulang kosong ke hub; porsi km kosong ditampilkan terpisah.
// Biaya vendor = tarif vendor terpilih untuk order itu (tanpa penalti keandalan; penalti hanya alat bantu pemilihan).
// Asumsi yang sama diteruskan ke solver (ctx.cost), jadi biaya di sini sama persis dengan biaya solver dan mengubah asumsi
// juga menyusun ulang alokasi.
import { K, legKm } from '../planning/solver.js'
import { HUBS, orderPos } from '../data/data.js'

export const defaultAssumptions = () => ({
  fuelPrice: K.fuelPrice, maintPerKm: K.maintPerKm, driverPerHour: K.driverPerHour, fixedPerDay: { ...K.fixedPerDay },
})

export const ASSUMPTION_FIELDS = [
  ['fuelPrice', 'Harga solar', 'Rp/L'],
  ['maintPerKm', 'Tol + perawatan', 'Rp/km'],
  ['driverPerHour', 'Sopir', 'Rp/jam'],
]

// bersihkan masukan pengguna: angka tak negatif; yang rusak kembali ke bawaan
export function cleanAssumptions(a) {
  const d = defaultAssumptions()
  const pick = (v, dv) => (Number.isFinite(Number(v)) && Number(v) >= 0 && v !== '' && v !== null ? Number(v) : dv)
  return {
    fuelPrice: pick(a?.fuelPrice, d.fuelPrice), maintPerKm: pick(a?.maintPerKm, d.maintPerKm), driverPerHour: pick(a?.driverPerHour, d.driverPerHour),
    fixedPerDay: Object.fromEntries(Object.keys(d.fixedPerDay).map((t) => [t, pick(a?.fixedPerDay?.[t], d.fixedPerDay[t])])),
  }
}

// biaya satu rute armada sendiri, dirinci per komponen
export function ownRouteParts(route, vehicle, a) {
  if (!route?.seq?.length) return { fuel: 0, toll: 0, driver: 0, fixed: 0, total: 0, emptyKmCost: 0 }
  const fuel = route.liters * a.fuelPrice
  const toll = route.km * a.maintPerKm
  const driver = route.hours * a.driverPerHour
  const fixed = a.fixedPerDay[vehicle?.type] ?? 0
  const perKm = route.km ? (fuel + toll) / route.km : 0
  return { fuel, toll, driver, fixed, total: fuel + toll + driver + fixed, emptyKmCost: route.emptyKm * perKm } // jam sopir dan tetap dibagi rata, bukan per km
}

// margin tiap order dari satu rencana. tariffs = { orderId: Rp }; tarif kosong, nol, atau bukan angka dianggap belum diisi
export function orderMargins(plan, vehicles, tariffs, assumptions) {
  const a = cleanAssumptions(assumptions)
  const out = {}
  if (!plan) return out
  const partsByRoute = {}
  for (const r of plan.routes) partsByRoute[r.id] = ownRouteParts(r, vehicles.find((v) => v.id === r.id), a)
  for (const row of plan.rows) {
    const o = row.order
    let cost = row.cost, detail = null
    if (row.own) {
      const r = plan.routes.find((x) => x.id === row.resId), p = partsByRoute[row.resId]
      const share = r && r.load ? o.kg / r.load : 0
      cost = p.total * share
      detail = { kind: 'own', fuel: p.fuel * share, toll: p.toll * share, driver: p.driver * share, fixed: p.fixed * share, emptyKm: r ? r.emptyKm * share : 0, emptyKmCost: p.emptyKmCost * share }
    }
    const raw = tariffs?.[o.id]
    const has = raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw)) && Number(raw) > 0
    if (!has) { out[o.id] = { state: 'unknown', tariff: null, cost, margin: null, marginPct: null, detail }; continue }
    const tariff = Number(raw), margin = tariff - cost
    out[o.id] = { state: margin < 0 ? 'negative' : 'ok', tariff, cost, margin, marginPct: margin / tariff, detail }
  }
  return out
}

export function marginSummary(margins) {
  const list = Object.values(margins)
  const known = list.filter((m) => m.state !== 'unknown')
  const revenue = known.reduce((s, m) => s + m.tariff, 0), cost = known.reduce((s, m) => s + m.cost, 0)
  return {
    total: list.length, known: known.length, unknown: list.length - known.length, negative: known.filter((m) => m.state === 'negative').length,
    revenue, cost, margin: revenue - cost, marginPct: revenue ? (revenue - cost) / revenue : null,
  }
}

// ambil kolom tarif_klien dari baris CSV yang sudah divalidasi (opsional); nilai tidak sah dicatat sebagai masalah, tidak ditebak
// angka Rupiah dari teks: "1250000", "1.250.000", atau "Rp 1250000" -> bilangan bulat; null bila kosong, undefined bila rusak
export function parseRupiah(text) {
  const t = String(text ?? '').trim()
  if (!t) return null
  const n = Number(t.replace(/[.\s]/g, '').replace(',', '.').replace(/^rp/i, ''))
  return Number.isFinite(n) && n > 0 && n <= 1e9 ? Math.round(n) : undefined
}
export const parseTariff = (text) => {
  const v = parseRupiah(text)
  if (v === undefined) return { value: null, issue: 'tarif_klien bukan angka yang sah: dianggap belum diisi' }
  return { value: v, issue: null }
}

// tarif contoh (SIMULASI), dibuat hanya atas permintaan pengguna: harga acuan vendor termurah x faktor tetap per order.
// Faktor 0,85-1,4 sehingga sebagian order sengaja rugi, untuk memperlihatkan penanda margin negatif.
export function sampleTariffs(orders, vendors) {
  const out = {}
  for (const o of orders) {
    const d = legKm(HUBS.find((h) => h.id === o.hub).pos, orderPos(o))
    const ref = Math.min(...vendors.map((v) => Math.max(v.min, v.base + v.perKm * d + v.perKg * o.kg)))
    let h = 0; for (const ch of o.id) h = (h * 31 + ch.charCodeAt(0)) % 1000
    out[o.id] = Math.round((ref * (0.85 + (h / 1000) * 0.55)) / 1000) * 1000
  }
  return out
}

export const marginCsvColumns = (m) => (m && m.state !== 'unknown' ? [Math.round(m.tariff), Math.round(m.cost), Math.round(m.margin)] : ['', Math.round(m?.cost ?? 0), ''])
