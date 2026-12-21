// Lalu lintas langsung dari API resmi (TomTom Traffic Flow, Flow Segment Data). Kunci API hanya ada di server (.env), tidak
// pernah dikirim ke browser. Server menghasilkan angka mentah per titik; tidak ada angka yang dikarang bila kunci atau
// layanan tidak tersedia: hasilnya error yang jelas dan klien menampilkan "belum aktif".
const TTL = 10 * 60 * 1000 // cache server: menekan jumlah panggilan ke penyedia (kuota gratis terbatas)
const cache = new Map()

// bentuk respons TomTom: { flowSegmentData: { currentSpeed, freeFlowSpeed, currentTravelTime, freeFlowTravelTime, confidence, roadClosure } }
export function parseFlow(json) {
  const f = json?.flowSegmentData
  if (!f || !Number.isFinite(f.currentSpeed) || !Number.isFinite(f.freeFlowSpeed)) return null
  return { currentSpeed: f.currentSpeed, freeFlowSpeed: f.freeFlowSpeed, confidence: Number.isFinite(f.confidence) ? f.confidence : null, roadClosure: !!f.roadClosure }
}

async function one(key, [lat, lng], fetchFn) {
  const ck = `${lat.toFixed(3)},${lng.toFixed(3)}`
  const hit = cache.get(ck)
  if (hit && Date.now() - hit.t < TTL) return hit.v
  const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${lat},${lng}&unit=KMPH&key=${encodeURIComponent(key)}`
  const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) })
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('Kunci API lalu lintas ditolak penyedia'), { status: 502 })
  if (res.status === 429) throw Object.assign(new Error('Kuota API lalu lintas habis'), { status: 429 })
  const v = res.ok ? parseFlow(await res.json()) : null // 400 = tidak ada ruas jalan dekat titik itu: dilewati
  cache.set(ck, { t: Date.now(), v })
  return v
}

// points: [[lat, lng], ...] maksimal 40. Hasil sejajar dengan points; null = tidak ada data untuk titik itu.
export async function flow(env, points, fetchFn = fetch) {
  const key = env.TRAFFIC_API_KEY
  if (!key) throw Object.assign(new Error('TRAFFIC_API_KEY belum diisi di file .env'), { status: 503 })
  const pts = (Array.isArray(points) ? points : []).slice(0, 40).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  const out = new Array(pts.length).fill(null)
  let i = 0
  const worker = async () => { while (i < pts.length) { const n = i++; out[n] = await one(key, pts[n], fetchFn) } }
  await Promise.all(Array.from({ length: Math.min(4, pts.length) }, worker))
  return { source: 'TomTom Traffic Flow', ts: Date.now(), points: out }
}
export const _clearCache = () => cache.clear()

// ---- lapisan peta lalu lintas langsung (seperti warna jalan di Google Maps) ----
// Tile raster TomTom Traffic Flow (gaya relative0: hijau lancar → merah macet, relatif terhadap kecepatan bebas) dan
// daftar insiden (kecelakaan, penutupan, pekerjaan jalan). Browser hanya memanggil server ini; kunci tidak pernah keluar.
const TILE_TTL = 2 * 60 * 1000, TILE_MAX = 3000
const tiles = new Map() // "z/x/y" -> { t, body, type }
const keyOf = (env) => { const k = env.TRAFFIC_API_KEY; if (!k) throw Object.assign(new Error('TRAFFIC_API_KEY belum diisi di file .env'), { status: 503 }); return k }
const fail = (res) => {
  if (res.status === 401 || res.status === 403) return Object.assign(new Error('Kunci API lalu lintas ditolak penyedia'), { status: 502 })
  if (res.status === 429) return Object.assign(new Error('Kuota API lalu lintas habis'), { status: 429 })
  return Object.assign(new Error(`Penyedia lalu lintas menjawab ${res.status}`), { status: 502 })
}

// z/x/y bilangan bulat; zoom 5–18 (di luar itu tile tidak berguna untuk operasi kota)
export function tileParams(z, x, y) {
  const [Z, X, Y] = [z, x, y].map((v) => (/^\d+$/.test(String(v)) ? Number(v) : NaN))
  const n = 2 ** Z
  if (!(Z >= 5 && Z <= 18) || !(X >= 0 && X < n) || !(Y >= 0 && Y < n)) throw Object.assign(new Error('koordinat tile tidak sah'), { status: 400 })
  return [Z, X, Y]
}

export async function flowTile(env, z, x, y, fetchFn = fetch) {
  const [Z, X, Y] = tileParams(z, x, y)
  const k = `${Z}/${X}/${Y}`, hit = tiles.get(k)
  if (hit && Date.now() - hit.t < TILE_TTL) return hit
  const res = await fetchFn(`https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${Z}/${X}/${Y}.png?tileSize=256&key=${encodeURIComponent(keyOf(env))}`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw fail(res)
  const v = { t: Date.now(), body: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || 'image/png' }
  if (tiles.size >= TILE_MAX) tiles.delete(tiles.keys().next().value)
  tiles.set(k, v)
  return v
}

// TomTom iconCategory -> jenis kejadian yang dipakai aplikasi
const INCIDENT_KIND = { 1: 'kecelakaan', 6: 'macet', 7: 'lajur_ditutup', 8: 'jalan_ditutup', 9: 'pekerjaan_jalan', 11: 'banjir', 14: 'kendaraan_mogok', 2: 'kabut', 3: 'jalan_licin', 4: 'jalan_licin', 5: 'jalan_licin', 10: 'angin', 13: 'lainnya' }
const incCache = new Map()
export function parseIncidents(json) {
  return (json?.incidents ?? []).map((f) => {
    const p = f.properties ?? {}, g = f.geometry ?? {}
    const pt = g.type === 'Point' ? g.coordinates : Array.isArray(g.coordinates?.[0]) ? g.coordinates[Math.floor(g.coordinates.length / 2)] : null
    if (!pt) return null
    return {
      id: p.id ?? `${pt[0]},${pt[1]}`, kind: INCIDENT_KIND[p.iconCategory] ?? 'lainnya', lng: pt[0], lat: pt[1],
      line: g.type === 'LineString' ? g.coordinates : null, delayS: Number.isFinite(p.delay) ? p.delay : null, magnitude: p.magnitudeOfDelay ?? 0,
      text: (p.events ?? []).map((e) => e.description).filter(Boolean).join('; '), from: p.from ?? '', to: p.to ?? '', road: (p.roadNumbers ?? []).join(', '),
    }
  }).filter(Boolean)
}

// bbox: [minLng, minLat, maxLng, maxLat], paling luas 0,9° per sisi (batas penyedia 10.000 km²; 0,9° ≈ 100 km di Jawa)
export async function incidents(env, bbox, fetchFn = fetch) {
  const b = (Array.isArray(bbox) ? bbox : String(bbox ?? '').split(',')).map(Number)
  if (b.length !== 4 || b.some((v) => !Number.isFinite(v)) || b[2] <= b[0] || b[3] <= b[1] || b[2] - b[0] > 0.9 || b[3] - b[1] > 0.9) throw Object.assign(new Error('bbox tidak sah (minLng,minLat,maxLng,maxLat; paling luas 0,9°)'), { status: 400 })
  const ck = b.map((v) => v.toFixed(2)).join(','), hit = incCache.get(ck)
  if (hit && Date.now() - hit.t < TILE_TTL) return hit.v
  const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},from,to,delay,roadNumbers}}}'
  const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${b.join(',')}&fields=${encodeURIComponent(fields)}&language=id-ID&timeValidityFilter=present&key=${encodeURIComponent(keyOf(env))}`
  const res = await fetchFn(url, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw fail(res)
  const v = { source: 'TomTom Traffic Incidents', ts: Date.now(), items: parseIncidents(await res.json()) }
  incCache.set(ck, { t: Date.now(), v })
  return v
}
