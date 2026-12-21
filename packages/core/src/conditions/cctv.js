// Kamera CCTV publik di sekitar hub. Data bukan CCTV gudang: ini kamera jalan/tol umum terdekat.
// Sumber: registri CCTV publik BPJT (Badan Pengatur Jalan Tol, Kementerian PU) https://bpjt.pu.go.id/cctv/ ,
// diambil 2026-12-01; dan portal CCTV Publik DKI Jakarta https://jakcctv.jakarta.go.id/publik .
// Hormati ketentuan tiap operator: jangan memutar semua stream sekaligus dan jangan polling agresif.
import { CCTV_CATALOG } from './cctv-catalog.js'
const distKm = (a, b) => { const dLat = ((b[0] - a[0]) * Math.PI) / 180, dLng = ((b[1] - a[1]) * Math.PI) / 180; const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)) }

// kamera publik terdekat dari satu titik (mis. hub yang diunggah), paling jauh maxKm, terurut menurut jarak.
// Katalog saat ini hanya Jabodetabek; hub di wilayah lain mendapat daftar kosong (tidak ada kamera yang dikarang).
export function camsNear(pos, maxKm = 12, limit = 8) {
  return CCTV_CATALOG.map((c) => ({ ...c, dist: distKm(pos, [c.lat, c.lng]) }))
    .filter((c) => c.dist <= maxKm).sort((a, b) => a.dist - b.dist).slice(0, limit)
}

// Cadangan: kamera resmi Pemprov DKI (pemutar tersemat dari portal). Letaknya di pusat kota, bukan dekat hub.
export const JAKARTA_FALLBACK = [
  { id: 'jak-thamrin-c01', name: 'Jl. MH. Thamrin C01', road: 'Jl. MH. Thamrin', op: 'Dishub DKI', embed: 'https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-01/embed.html' },
  { id: 'jak-gatsu-7', name: 'JPO Jl. Gatot Subroto 7', road: 'Jl. Gatot Subroto', op: 'Polda Metro Jaya', embed: 'https://dki-jkt.balitower.co.id:7028/502045_JKP_POLDA_JPO-JL.-GATOT-SUBROTO-7_CCTV-01/embed.html' },
  { id: 'jak-gerbang-pemuda', name: 'Jl. Gerbang Pemuda C02', road: 'Jl. Gerbang Pemuda', op: 'Polda Metro Jaya', embed: 'https://dki-jkt.balitower.co.id:7028/502155_JKP_POLDA_JL.-GERBANG-PEMUDA-C02_CCTV-01/embed.html' },
]

// ---- kamera di sepanjang rute ----
const KX = 111.32 * Math.cos((-6.2 * Math.PI) / 180), KY = 110.57
const xy = (p) => [p[1] * KX, p[0] * KY]

// Kamera dalam `maxKm` dari garis lurus rencana (hub → stop → hub), diurut menurut posisi sepanjang rute.
// Rute di sini garis lurus antar titik rencana, bukan jalan sebenarnya, jadi ini perkiraan kasar.
export function camsAlongRoute(path, maxKm = 2, limit = 14) {
  if (!path || path.length < 2) return []
  const segs = []
  let acc = 0
  for (let i = 0; i < path.length - 1; i++) {
    const a = xy(path[i]), b = xy(path[i + 1])
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    segs.push({ a, b, L, start: acc }); acc += L
  }
  const found = []
  for (const c of CCTV_CATALOG) {
    const p = xy([c.lat, c.lng])
    let best = null
    for (const s of segs) {
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1]
      const t = s.L ? Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / (s.L * s.L))) : 0
      const d = Math.hypot(p[0] - s.a[0] - t * dx, p[1] - s.a[1] - t * dy)
      if (!best || d < best.d) best = { d, along: s.start + t * s.L }
    }
    if (best.d <= maxKm) found.push({ ...c, kind: 'hls', off: best.d, along: best.along })
  }
  found.sort((a, b) => a.along - b.along)
  // satu kamera per lokasi (ruas arah A/B sering di titik sama), lalu sebar merata bila terlalu banyak
  const uniq = []
  for (const c of found) {
    const prev = uniq[uniq.length - 1]
    if (prev && Math.abs(prev.along - c.along) < 0.4) { if (c.off < prev.off) uniq[uniq.length - 1] = c } else uniq.push(c)
  }
  if (uniq.length <= limit) return uniq
  const step = (uniq.length - 1) / (limit - 1)
  return Array.from({ length: limit }, (_, i) => uniq[Math.round(i * step)])
}
