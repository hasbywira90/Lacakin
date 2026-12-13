// Kalibrasi dari data nyata (Tahap 4). Kode menghitung USULAN; manusia yang memutuskan menerapkannya.
//   - Biaya armada sendiri: biaya aktual (tagihan) vs biaya model untuk keputusan nyata yang memakai kendaraan sendiri.
//   - Tarif per vendor: sama, per vendor.
//   - Ambang peringatan tarif: sebaran kenaikan tarif nyata terhadap median riwayat vendor yang sama.
//   - Faktor kecepatan cuaca dan bobot skor vendor: belum bisa dikalibrasi dari data yang ada; dijelaskan apa yang kurang.
// Hanya catatan NYATA (bukan simulasi) yang dipakai. Tiap usulan membawa jumlah data dan sebarannya.
import { median } from '../pricing/tarifBook.js'

export const CAL = {
  MIN_OWN: 30,        // order armada sendiri dengan biaya aktual
  MIN_VENDOR: 10,     // order per vendor dengan biaya aktual
  MIN_CHANGES: 20,    // tarif nyata yang bisa dibandingkan dengan riwayatnya
  MIN_HISTORY: 3,     // riwayat sebelum satu tarif dinilai (sama dengan buku tarif)
  DEADBAND: 0.05,     // selisih model vs aktual di bawah ±5% tidak diusulkan diubah
  QUANTILE: 0.9,      // ambang tarif = kenaikan yang hanya dilampaui 10% tarif nyata
}

const isReal = (r) => !r.simulated && !r.baselineSimulated
const round = (x, step) => Math.round(x / step) * step

function group(rows) {
  const model = rows.reduce((s, r) => s + r.baselineCostIdr, 0), actual = rows.reduce((s, r) => s + r.actualCostIdr, 0)
  const ratio = model > 0 ? actual / model : null
  const wape = actual > 0 ? rows.reduce((s, r) => s + Math.abs(r.actualCostIdr - r.baselineCostIdr), 0) / actual : null
  return { n: rows.length, model, actual, ratio, wape }
}

// usulan biaya dari decision_record: { own, vendors: { [id]: ... } }
export function costCalibration(records, { vendors, assumptions }) {
  const usable = records.filter((r) => isReal(r) && r.baselineDecision && r.baselineCostIdr > 0 && Number.isFinite(r.actualCostIdr) && r.actualCostIdr > 0)
  const vendorIds = new Set(vendors.map((v) => v.id))
  const own = group(usable.filter((r) => !vendorIds.has(r.baselineDecision)))
  own.status = own.n < CAL.MIN_OWN ? 'kurang-data' : Math.abs(own.ratio - 1) <= CAL.DEADBAND ? 'sesuai' : 'usul'
  if (own.status === 'usul') {
    const k = own.ratio, a = assumptions
    // semua komponen biaya armada sendiri dikali faktor yang sama; harga solar sebaiknya diperiksa dulu terhadap harga nyata
    own.proposal = { fuelPrice: a.fuelPrice, maintPerKm: round(a.maintPerKm * k, 10), driverPerHour: round(a.driverPerHour * k, 500), fixedPerDay: Object.fromEntries(Object.entries(a.fixedPerDay).map(([t, v]) => [t, round(v * k, 5000)])) }
  }
  const byVendor = {}
  for (const v of vendors) {
    const g = group(usable.filter((r) => r.baselineDecision === v.id))
    g.status = g.n < CAL.MIN_VENDOR ? 'kurang-data' : Math.abs(g.ratio - 1) <= CAL.DEADBAND ? 'sesuai' : 'usul'
    if (g.status === 'usul') g.proposal = { base: round(v.base * g.ratio, 1000), perKm: round(v.perKm * g.ratio, 50), perKg: round(v.perKg * g.ratio, 1), min: round(v.min * g.ratio, 1000) }
    byVendor[v.id] = g
  }
  return { own, vendors: byVendor, used: usable.length }
}

// ambang peringatan tarif dari kenaikan tarif nyata terhadap median riwayat sebelumnya
export function thresholdCalibration(quotes, current) {
  const real = quotes.filter((q) => !q.simulated).sort((a, b) => a.quotedAt - b.quotedAt)
  const changes = []
  for (const q of real) {
    const hist = real.filter((x) => x.vendorId === q.vendorId && x.quotedAt < q.quotedAt).map((x) => x.priceIdr)
    if (hist.length >= CAL.MIN_HISTORY) { const m = median(hist); if (m > 0) changes.push((q.priceIdr - m) / m) }
  }
  const out = { n: changes.length, current }
  if (changes.length < CAL.MIN_CHANGES) return { ...out, status: 'kurang-data' }
  const s = [...changes].sort((a, b) => a - b)
  const q = s[Math.min(s.length - 1, Math.floor(CAL.QUANTILE * s.length))]
  const proposal = Math.max(0.03, Math.round(q * 100) / 100) // paling kecil 3%: di bawahnya hampir semua tarif ditandai
  const flaggedNow = changes.filter((c) => c > current).length / changes.length
  return { ...out, status: Math.abs(proposal - current) < 0.01 ? 'sesuai' : 'usul', proposal, flaggedNow, flaggedProposal: changes.filter((c) => c > proposal).length / changes.length }
}

// hal yang belum bisa dikalibrasi, dengan data yang kurang
export const NOT_YET = [
  { id: 'cuaca', label: 'Faktor kecepatan saat hujan atau banjir', why: 'Butuh waktu tempuh nyata per rute (dari pindaian driver) yang dipasangkan dengan kondisi cuaca hari itu. Pindaian sudah tersimpan di server sejak Tahap 4, tetapi kondisi cuaca per hari belum dicatat bersamanya.' },
  { id: 'bobot', label: 'Bobot skor keandalan vendor', why: 'Bobot yang benar adalah yang paling baik memprediksi keterlambatan berikutnya. Itu butuh banyak vendor dengan banyak pengiriman nyata (puluhan vendor, ratusan pengiriman); dengan beberapa vendor, hasil apa pun hanya kebetulan.' },
]
