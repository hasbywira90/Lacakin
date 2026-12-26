// Jarak jalan untuk solver: matriks dari backend (/api/route/table, mesin rute kompatibel OSRM) diubah menjadi fungsi
// km(a, b) yang dipasang di ctx.km. Pasangan titik yang tidak ada di matriks (tidak terjangkau, atau titik baru) memakai
// perkiraan garis lurus x 1,3 dan DIHITUNG, supaya layar bisa menyebut berapa jarak yang masih perkiraan.
import { legKm } from './solver.js'
import { HUBS, orderPos } from '../data/data.js'

export const pointKey = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`

// titik unik yang dibutuhkan solver untuk sekumpulan order: hub asal + tujuan tiap order
export function routePoints(orders, hubs = HUBS) {
  const seen = new Map()
  const add = (p) => { if (p && !seen.has(pointKey(p))) seen.set(pointKey(p), p) }
  for (const h of hubs) add(h.pos)
  for (const o of orders) add(orderPos(o))
  return [...seen.values()]
}

// points + matriks km (sejajar points) -> fungsi km(a, b) dengan statistik { road, estimated }
export function roadKmFn(points, matrix) {
  const idx = new Map(points.map((p, i) => [pointKey(p), i]))
  const byRef = new WeakMap() // solver memanggil berulang dengan larik posisi yang sama: hindari membuat kunci teks tiap kali
  const at = (p) => { let i = byRef.get(p); if (i === undefined) { i = idx.get(pointKey(p)) ?? -1; byRef.set(p, i) } return i }
  const stats = { road: 0, estimated: 0 }
  const fn = (a, b) => {
    const i = at(a), j = at(b)
    const v = i >= 0 && j >= 0 ? matrix[i]?.[j] : null
    if (v == null) { stats.estimated++; return legKm(a, b) }
    stats.road++
    return v
  }
  fn.stats = stats
  return fn
}

// status mesin rute di backend: { enabled, source, host } atau { enabled: false }
export async function routingStatus(signal) {
  try {
    const r = await fetch('/api/route/status', { signal })
    return r.ok ? await r.json() : { enabled: false, error: `backend ${r.status}` }
  } catch (e) { return { enabled: false, error: e.message } }
}

// ambil matriks untuk points (dipecah per 200 titik bila perlu) -> { km: fungsi, source, host, unreachable, outside }
// outside: pointKey titik di luar peta mesin rute; jaraknya memakai perkiraan garis lurus
export async function fetchRoadKm(points, signal) {
  const MAX = 200
  if (points.length > MAX) throw new Error(`Terlalu banyak titik unik (${points.length}); maksimal ${MAX} per hari`)
  const r = await fetch('/api/route/table', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ points }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(j.error ?? `Mesin rute ${r.status}`), { status: r.status })
  return { km: roadKmFn(points, j.km), source: j.source, host: j.host, unreachable: j.unreachable ?? 0, outside: (j.outside ?? []).map((i) => pointKey(points[i])), ts: j.ts }
}
