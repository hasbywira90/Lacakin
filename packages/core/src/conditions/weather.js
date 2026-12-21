// Cuaca & banjir dari sumber terbuka (tanpa API key, CORS terbuka). Semua dipanggil langsung dari browser.
//  - Hujan:      Open-Meteo (model prakiraan, CC BY 4.0)  https://open-meteo.com
//  - Banjir:     PetaBencana.id (laporan warga, ODbL)     https://petabencana.id
//  - Peringatan: BMKG nowcast RSS (domain publik)         https://www.bmkg.go.id/alerts/nowcast/id
// Catatan: hujan adalah keluaran MODEL per titik, bukan radar. Laporan banjir berasal dari warga dan bisa
// berisi laporan uji atau belum diverifikasi; tampilkan sebagai indikasi, bukan fakta.
import { COMPANY, HUBS, ZONES } from '../data/data.js'

// ambang intensitas per jam (acuan BMKG: ringan 1–5, sedang 5–10, lebat 10–20, sangat lebat >20 mm/jam)
export const RAIN_LEVELS = [
  { k: 'sangat-lebat', label: 'Hujan sangat lebat', min: 20, color: '#7F1D1D' },
  { k: 'lebat', label: 'Hujan lebat', min: 10, color: '#DC2626' },
  { k: 'sedang', label: 'Hujan sedang', min: 5, color: '#EA580C' },
  { k: 'ringan', label: 'Hujan ringan', min: 1, color: '#0072BC' },
]
export const rainLevel = (mmPerHour) => RAIN_LEVELS.find((l) => mmPerHour >= l.min) ?? null

// titik pengamatan: tiap hub dan tiap lokasi pelanggan dari data induk (Open-Meteo menerima banyak titik sekaligus;
// dibatasi 60 titik agar URL tetap pendek)
export const wxPoints = () => [
  ...HUBS.map((h) => ({ id: h.id, name: h.name, pos: h.pos })),
  ...Object.entries(ZONES).map(([name, pos]) => ({ id: name, name, pos })),
].slice(0, 60)

export async function fetchRain(signal) {
  const WX_POINTS = wxPoints()
  if (!WX_POINTS.length) return []
  const lat = WX_POINTS.map((p) => p.pos[0]).join(','), lon = WX_POINTS.map((p) => p.pos[1]).join(',')
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=precipitation,weather_code&hourly=precipitation&forecast_hours=3&timezone=Asia%2FJakarta`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const json = await res.json()
  const arr = Array.isArray(json) ? json : [json]
  return arr.map((d, i) => {
    // "current.precipitation" = jumlah 15 menit terakhir (interval 900 s) → ×4 untuk perkiraan mm/jam
    const now = (d.current?.precipitation ?? 0) * 4
    const hour = d.hourly?.precipitation?.[0] ?? 0 // total jam berjalan (mm), sudah dalam mm/jam
    const rate = Math.max(now, hour)
    return { ...WX_POINTS[i], now, hour, rate, level: rainLevel(rate), thunder: (d.current?.weather_code ?? 0) >= 95, time: d.current?.time }
  })
}

// laporan banjir 24 jam di provinsi tempat hub berada (PetaBencana hanya mencakup sebagian provinsi)
export async function fetchFloods(signal) {
  const codes = COMPANY.provinces.map((p) => p.peta).filter(Boolean)
  const feats = []
  for (const code of codes) {
    const res = await fetch(`https://data.petabencana.id/reports?admin=${code}&timeperiod=86400&geoformat=geojson`, { signal })
    if (!res.ok) throw new Error(`PetaBencana ${res.status}`)
    feats.push(...((await res.json()).result?.features ?? []))
  }
  return feats
    .filter((f) => f.properties?.disaster_type === 'flood' && f.geometry?.type === 'Point')
    .map((f) => ({
      id: f.properties.pkey, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      depth: f.properties.report_data?.flood_depth ?? null, ts: f.properties.created_at, text: f.properties.text, status: f.properties.status,
      area: f.properties.tags?.city ?? '',
    }))
}

// peringatan dini BMKG untuk provinsi tempat hub berada (judul memuat nama provinsi)
export async function fetchAlerts(signal) {
  const res = await fetch('/api/wx/alerts', { signal }) // lewat server: BMKG tidak selalu mengizinkan CORS dari browser
  if (!res.ok) throw new Error(`BMKG ${res.status}`)
  const xml = new DOMParser().parseFromString((await res.json()).xml, 'text/xml')
  return [...xml.querySelectorAll('item')]
    .map((it) => ({ title: it.querySelector('title')?.textContent ?? '', desc: (it.querySelector('description')?.textContent ?? '').replace(/\s+/g, ' ').trim(), pub: it.querySelector('pubDate')?.textContent ?? '' }))
    .filter((a) => COMPANY.provinces.some((p) => p.match.test(a.title)))
}

// ---- hook bersama: satu pengambilan data dipakai semua layar, diperbarui tiap 5 menit ----
const EMPTY = { rain: [], floods: [], alerts: [], errs: [], ts: null, loading: true }
let cache = EMPTY, inflight = null
const subs = new Set()
async function refresh() {
  if (inflight) return inflight
  inflight = (async () => {
    const jobs = [['Hujan (Open-Meteo)', fetchRain], ['Banjir (PetaBencana)', fetchFloods], ['Peringatan (BMKG)', fetchAlerts]]
    const res = await Promise.allSettled(jobs.map(([, f]) => f()))
    const val = (i, d) => (res[i].status === 'fulfilled' ? res[i].value : d)
    cache = { rain: val(0, []), floods: val(1, []), alerts: val(2, []), errs: res.map((r, i) => (r.status === 'rejected' ? jobs[i][0] : null)).filter(Boolean), ts: Date.now(), loading: false }
    subs.forEach((f) => f(cache))
  })().finally(() => { inflight = null })
  return inflight
}
// ---- langganan (dipakai hook useWeather di src/shared/hooks/useWeather.js) ----
export const getWeather = () => cache
// fn dipanggil tiap data baru; mengambil data bila basi dan memperbarui tiap 5 menit selama berlangganan. Mengembalikan fungsi berhenti.
export function subscribeWeather(fn) {
  subs.add(fn)
  if (!cache.ts || Date.now() - cache.ts > 5 * 60 * 1000) refresh(); else fn(cache)
  const i = setInterval(refresh, 5 * 60 * 1000)
  return () => { subs.delete(fn); clearInterval(i) }
}
