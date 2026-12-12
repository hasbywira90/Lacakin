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
