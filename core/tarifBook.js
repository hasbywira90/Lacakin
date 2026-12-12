// Buku tarif vendor: riwayat tarif per vendor, dan peringatan bila tarif baru jauh di atas kebiasaan vendor itu.
// Semua angka dihitung kode. Kartu tarif di prototipe berbentuk datar (dasar + per km + per kg + minimum), jadi tarif
// dibandingkan lewat HARGA ACUAN: biaya satu perjalanan standar (REF_KM, REF_KG) dengan kartu tarif itu. Rute dan jenis
// kendaraan disimpan sebagai kolom opsional (kosong) untuk kartu tarif per rute di masa depan.
export const REF_KM = 30
export const REF_KG = 1000
export const MIN_HISTORY = 3 // di bawah ini peringatan tidak ditampilkan
export const DEFAULT_THRESHOLD = 0.15
const DAY = 86400000

export const refPrice = (r) => Math.max(r.min, r.base + r.perKm * REF_KM + r.perKg * REF_KG)

export const median = (xs) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// source: 'agent_reply' | 'manual' | 'csv'
export function makeQuote({ vendorId, rates, source, now = Date.now(), quotedAt = now, requestId = null, note = '', simulated = false, validUntil = null, origin = null, destination = null, vehicleType = null }) {
  const r = { base: rates.base, perKm: rates.perKm, perKg: rates.perKg, min: rates.min }
  return { id: `Q-${quotedAt.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, vendorId, origin, destination, vehicleType, priceIdr: Math.round(refPrice(r)), rates: r, quotedAt, validUntil, source, requestId, note, simulated }
}

// nilai tarif baru terhadap median riwayat vendor yang sama (tanpa catatan excludeId)
export function assess(quotes, vendorId, price, threshold = DEFAULT_THRESHOLD, excludeId = null) {
  const hist = quotes.filter((q) => q.vendorId === vendorId && q.id !== excludeId).map((q) => q.priceIdr)
  if (hist.length < MIN_HISTORY) return { status: 'nohistory', n: hist.length, median: null, pct: null }
  const med = median(hist), pct = (price - med) / med
  return { status: pct > threshold ? 'high' : 'ok', n: hist.length, median: med, pct }
}

// penilaian catatan terbaru tiap vendor terhadap riwayat sebelumnya
export function latestFlags(quotes, threshold = DEFAULT_THRESHOLD) {
  const out = {}
  for (const vid of new Set(quotes.map((q) => q.vendorId))) {
    const mine = quotes.filter((q) => q.vendorId === vid).sort((a, b) => b.quotedAt - a.quotedAt)
    out[vid] = { ...assess(quotes, vid, mine[0].priceIdr, threshold, mine[0].id), latest: mine[0] }
  }
  return out
}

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

export const statusText = (a) => a.status === 'nohistory' ? 'riwayat belum cukup' : a.status === 'high' ? `${Math.round(a.pct * 100)}% di atas biasanya` : 'wajar menurut riwayat'
