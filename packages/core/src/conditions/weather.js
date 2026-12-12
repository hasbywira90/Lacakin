// Cuaca & banjir dari sumber terbuka (tanpa API key, CORS terbuka). Semua dipanggil langsung dari browser.
//  - Hujan:      Open-Meteo (model prakiraan, CC BY 4.0)  https://open-meteo.com
//  - Banjir:     PetaBencana.id (laporan warga, ODbL)     https://petabencana.id
//  - Peringatan: BMKG nowcast RSS (domain publik)         https://www.bmkg.go.id/alerts/nowcast/id
// Catatan: hujan adalah keluaran MODEL per titik, bukan radar. Laporan banjir berasal dari warga dan bisa
// berisi laporan uji atau belum diverifikasi; tampilkan sebagai indikasi, bukan fakta.
import { COMPANY, HUBS, ZONES, WX_DEMO } from '../data/data.js'

// ambang intensitas per jam (acuan BMKG: ringan 1–5, sedang 5–10, lebat 10–20, sangat lebat >20 mm/jam)
export const RAIN_LEVELS = [
  { k: 'sangat-lebat', label: 'Hujan sangat lebat', min: 20, color: '#7F1D1D' },
  { k: 'lebat', label: 'Hujan lebat', min: 10, color: '#DC2626' },
  { k: 'sedang', label: 'Hujan sedang', min: 5, color: '#EA580C' },
  { k: 'ringan', label: 'Hujan ringan', min: 1, color: '#0072BC' },
]
export const rainLevel = (mmPerHour) => RAIN_LEVELS.find((l) => mmPerHour >= l.min) ?? null

// titik pengamatan: tiap zona tujuan dan tiap hub
export const WX_POINTS = [
  ...HUBS.map((h) => ({ id: h.id, name: h.name, pos: h.pos })),
  ...Object.entries(ZONES).map(([name, pos]) => ({ id: name, name, pos })),
]

export async function fetchRain(signal) {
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

export async function fetchFloods(signal) {
  const res = await fetch(`https://data.petabencana.id/reports?admin=${COMPANY.petaAdmin}&timeperiod=86400&geoformat=geojson`, { signal })
  if (!res.ok) throw new Error(`PetaBencana ${res.status}`)
  const json = await res.json()
  return (json.result?.features ?? [])
    .filter((f) => f.properties?.disaster_type === 'flood' && f.geometry?.type === 'Point')
    .map((f) => ({
      id: f.properties.pkey, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      depth: f.properties.report_data?.flood_depth ?? null, ts: f.properties.created_at, text: f.properties.text, status: f.properties.status,
      area: f.properties.tags?.city ?? '',
    }))
}

// peringatan dini BMKG untuk provinsi perusahaan aktif (judul memuat nama provinsi)
export async function fetchAlerts(signal) {
  const res = await fetch('/api/wx/alerts', { signal }) // lewat server: BMKG tidak selalu mengizinkan CORS dari browser
  if (!res.ok) throw new Error(`BMKG ${res.status}`)
  const xml = new DOMParser().parseFromString((await res.json()).xml, 'text/xml')
  return [...xml.querySelectorAll('item')]
    .map((it) => ({ title: it.querySelector('title')?.textContent ?? '', desc: (it.querySelector('description')?.textContent ?? '').replace(/\s+/g, ' ').trim(), pub: it.querySelector('pubDate')?.textContent ?? '' }))
    .filter((a) => COMPANY.provinces.test(a.title))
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
// ---- mode demo (SIMULASI): titik hujan dan banjir contoh milik perusahaan aktif (COMPANY.wxDemo), agar lapisan cuaca
// tetap bisa dicoba saat cuaca nyata sedang cerah. Hanya menimpa tampilan; data nyata tidak diubah.
let demo = false
const dsubs = new Set()
export const setWxDemo = (v) => { demo = v; dsubs.forEach((f) => f(v)) }
export const isWxDemo = () => demo
if (import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('wxdemo') === '1') demo = true // hanya mode dev, untuk tangkap layar
export function applyWxDemo(v) {
  const dm = WX_DEMO
  if (!dm) return v
  const base = v.rain.length ? v.rain : WX_POINTS.map((p) => ({ ...p, now: 0, hour: 0, rate: 0, level: null, thunder: false })) // demo tetap jalan sebelum/tanpa data nyata
  const rain = base.map((r) => { const d = dm.rain[r.id]; return d ? { ...r, now: d[0], hour: d[0], rate: d[0], level: rainLevel(d[0]), thunder: !!d[1], simulated: true } : r })
  const floods = dm.floods.map((f, i) => ({ id: `demo-f${i}`, ts: Date.now() - 20 * 60000, status: 'demo', simulated: true, ...f }))
  return { ...v, rain, floods, demo: true, loading: false }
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
// fn dipanggil saat mode demo dinyalakan atau dimatikan
export function subscribeWxDemo(fn) {
  dsubs.add(fn); fn(demo)
  return () => { dsubs.delete(fn) }
}
