// Kamera CCTV publik di sekitar hub (DEMO). Data bukan CCTV gudang: ini kamera jalan/tol umum terdekat.
// Sumber: registri CCTV publik BPJT (Badan Pengatur Jalan Tol, Kementerian PU) https://bpjt.pu.go.id/cctv/ ,
// diambil 2026-12-01; dan portal CCTV Publik DKI Jakarta https://jakcctv.jakarta.go.id/publik .
// Hormati ketentuan tiap operator: jangan memutar semua stream sekaligus dan jangan polling agresif.
import { CCTV_CATALOG } from './cctv-catalog.js'
export const CCTV_BY_HUB = {
  "cakung": [
    {
      "id": "1824",
      "name": "Gerbang Tol Cakung",
      "road": "6 Tol Dalam Kota (Kelapa Gading-Pulo Gebang)",
      "op": "JTD",
      "lat": -6.18647,
      "lng": 106.93735,
      "hls": "https://camera.jtd.co.id/camera/share/tios/2/81/index.m3u8"
    },
    {
      "id": "2619",
      "name": "On ramp Bekasi KM 28+150",
      "road": "6 Tol Dalam Kota (Kelapa Gading-Pulo Gebang)",
      "op": "JTD",
      "lat": -6.18332,
      "lng": 106.92863,
      "hls": "https://camera.jtd.co.id/camera/share/tios/2/20/index.m3u8"
    },
    {
      "id": "1821",
      "name": "Tol Dalam Kota KM 27+100",
      "road": "6 Tol Dalam Kota (Kelapa Gading-Pulo Gebang)",
      "op": "JTD",
      "lat": -6.18295,
      "lng": 106.92219,
      "hls": "https://camera.jtd.co.id/camera/share/tios/2/19/index.m3u8"
    },
    {
      "id": "1133-8-150",
      "name": "JORR E KM 54+000",
      "road": "JORR E (Bambu Apus-Rorotan)",
      "op": "Jasa Marga",
      "lat": -6.18679,
      "lng": 106.94304,
      "hls": "https://jmlive.jasamarga.com/hls/8/e07b418a-eae8-44c8-acb1-f1442dbb2fc0/index.m3u8"
    }
  ],
  "cengkareng": [
    {
      "id": "711",
      "name": "JORR W1 KM 0+500 (B)",
      "road": "JORR W1",
      "op": "JLB",
      "lat": -6.12085,
      "lng": 106.73195,
      "hls": "https://cctvjorrw1.com/KM/0+500B.m3u8"
    },
    {
      "id": "2625",
      "name": "JORR W1 KM 3+415 (A)",
      "road": "JORR W1",
      "op": "JLB",
      "lat": -6.14678,
      "lng": 106.72834,
      "hls": "https://cctvjorrw1.com/JLB/KM3+415A.m3u8"
    },
    {
      "id": "681",
      "name": "JORR W1 KM 3+415 (B)",
      "road": "JORR W1",
      "op": "JLB",
      "lat": -6.14678,
      "lng": 106.72834,
      "hls": "https://cctvjorrw1.com/JLB/KM3+415B.m3u8"
    },
    {
      "id": "334-3-54",
      "name": "Sedyatmo KM 24+000 (A)",
      "road": "Sedyatmo",
      "op": "Jasa Marga",
      "lat": -6.1227,
      "lng": 106.7461,
      "hls": "https://jmlive.jasamarga.com/hls/3/e4d90f44-26a3-4ebe-8c48-ab55f33dc30e/index.m3u8"
    }
  ],
  "cikarang": [
    {
      "id": "87-5-11",
      "name": "Jakarta–Cikampek KM 35+000",
      "road": "Jakarta-Cikampek",
      "op": "Jasa Marga",
      "lat": -6.32969,
      "lng": 107.16695,
      "hls": "https://jmlive.jasamarga.com/hls/5/8722dfa7-45fc-44de-956f-1df9658ebd0f/index.m3u8"
    },
    {
      "id": "85-5-11",
      "name": "Jakarta–Cikampek KM 33+000",
      "road": "Jakarta-Cikampek",
      "op": "Jasa Marga",
      "lat": -6.32123,
      "lng": 107.15084,
      "hls": "https://jmlive.jasamarga.com/hls/5/dd856eaf-6f91-4fe5-bab8-a9c0b1ec18b0/index.m3u8"
    },
    {
      "id": "1477-29-485",
      "name": "Layang MBZ KM 35+000 (L)",
      "road": "Jalan Layang MBZ",
      "op": "Jasa Marga",
      "lat": -6.32998,
      "lng": 107.16776,
      "hls": "https://jmlive.jasamarga.com/hls/29/a6e730bb-4d34-455b-bf02-e53cbb3b6eee/index.m3u8"
    }
  ]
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
