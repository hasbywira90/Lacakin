// Lalu lintas langsung per titik (hub dan zona tujuan) dari API resmi lewat server (/api/traffic/flow). TIDAK ada scraping.
// Tanpa kunci API (TRAFFIC_API_KEY di .env server) status = 'off' dan tidak ada angka yang dikarang.
// Faktor kecepatan di bawah adalah ASUMSI tim, belum dikalibrasi dengan data pengiriman nyata:
//   - rasio = kecepatan sekarang / kecepatan lancar ruas itu. >= 0,75 lancar; 0,5-0,75 padat; 0,25-0,5 macet; < 0,25 macet parah.
//   - hanya macet, macet parah, dan jalan tertutup memengaruhi solver; "padat" hanya informasi (kecepatan dasar 28 km/jam sudah
//     mencerminkan lalu lintas Jabodetabek yang umumnya padat, jadi menerapkannya lagi akan menghitung ganda).
//   - faktor = kecepatan sekarang / kecepatan dasar solver, dibatasi 0,3-1. Jalan tertutup = 0,3.
import { K } from '../planning/solver.js'
import { wxPoints } from './weather.js'

export const MIN_CONFIDENCE = 0.6
export const REFRESH_MS = 15 * 60 * 1000 // 15 menit: menjaga pemakaian kuota gratis penyedia
export const LEVELS = {
  lancar: { label: 'Lancar', color: '#15803D' }, padat: { label: 'Padat', color: '#B45309' },
  macet: { label: 'Macet', color: '#DC2626' }, 'macet-parah': { label: 'Macet parah', color: '#7F1D1D' }, tertutup: { label: 'Jalan tertutup', color: '#7F1D1D' },
}

// satu titik mentah dari server -> { level, ratio, factor } atau null bila datanya tidak layak dipakai (keyakinan rendah)
export function classify(p) {
  if (!p) return null
  if (p.roadClosure) return { level: 'tertutup', ratio: 0, factor: 0.3 }
  if (!(p.freeFlowSpeed > 0) || p.currentSpeed < 0) return null
  if (p.confidence != null && p.confidence < MIN_CONFIDENCE) return null
  const ratio = p.currentSpeed / p.freeFlowSpeed
  const level = ratio >= 0.75 ? 'lancar' : ratio >= 0.5 ? 'padat' : ratio >= 0.25 ? 'macet' : 'macet-parah'
  const factor = level === 'lancar' || level === 'padat' ? 1 : Math.min(1, Math.max(0.3, p.currentSpeed / K.speedKmh))
  return { level, ratio, factor }
}

// gabungkan titik pantau dengan hasil server; titik tanpa data atau berkeyakinan rendah dibuang
export function buildItems(points, raw) {
  return points.map((p, i) => {
    const r = raw?.[i], c = classify(r)
    return c ? { ...p, currentSpeed: Math.round(r.currentSpeed), freeFlowSpeed: Math.round(r.freeFlowSpeed), confidence: r.confidence, ...c } : null
  }).filter(Boolean)
}

export async function fetchTraffic(signal) {
  const WX_POINTS = wxPoints().slice(0, 40) // batas server: 40 titik per permintaan
  if (!WX_POINTS.length) return { items: [], source: null, ts: Date.now() }
  const res = await fetch('/api/traffic/flow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ points: WX_POINTS.map((p) => p.pos) }) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json.error ?? `Lalu lintas ${res.status}`), { status: res.status })
  return { items: buildItems(WX_POINTS, json.points), source: json.source, ts: json.ts }
}

// ---- hook bersama: satu pengambilan dipakai semua layar. status: 'loading' | 'ok' | 'off' (kunci belum diisi) | 'error' ----
let cache = { items: [], status: 'loading', source: null, ts: null, error: null }
let inflight = null, timer = null
const subs = new Set()
async function refresh() {
  if (inflight) return inflight
  inflight = (async () => {
    try { const r = await fetchTraffic(); cache = { ...r, status: 'ok', error: null } }
    catch (e) { cache = { items: [], status: e.status === 503 || e.status === 404 ? 'off' : 'error', source: null, ts: Date.now(), error: e.status === 503 || e.status === 404 ? null : e.message } }
    subs.forEach((f) => f(cache))
  })().finally(() => { inflight = null })
  return inflight
}
export const getTraffic = () => cache
// langganan: fn dipanggil tiap data baru; mengambil data bila basi dan menyalakan pembaruan berkala. Mengembalikan fungsi berhenti.
export function subscribeTraffic(fn) {
  subs.add(fn)
  if (!cache.ts || Date.now() - cache.ts > REFRESH_MS) refresh(); else fn(cache)
  if (!timer) timer = setInterval(() => { if (cache.status !== 'off') refresh() }, REFRESH_MS) // tanpa kunci tidak perlu mencoba lagi
  return () => { subs.delete(fn) }
}
