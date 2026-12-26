// Matriks jarak jalan dari mesin rute yang kompatibel dengan OSRM (Table service). Alamat diatur di ROUTING_URL (apps/api/.env).
//   - Tanpa ROUTING_URL: 503 yang jelas; frontend memakai perkiraan garis lurus x 1,3 dan memberi label.
//   - PRIVASI: koordinat tujuan dikirim ke mesin rute. Pakai server demo publik hanya untuk data contoh; untuk data
//     pelanggan pakai OSRM sendiri (self-host, mis. Docker) agar koordinat pelanggan tidak keluar.
//   - Hanya JARAK yang dipakai. Durasi dari mesin rute adalah kondisi lancar dan terlalu optimistis untuk jam kerja
//     Jabodetabek, jadi waktu tempuh tetap dihitung dari kecepatan rata-rata di solver.
export const BLOCK = 50         // titik per blok; satu permintaan memuat paling banyak 2 blok (100 koordinat, batas umum OSRM)
export const MAX_POINTS = 200   // per panggilan
const TTL = 24 * 60 * 60 * 1000 // jarak jalan jarang berubah
// OSRM menempelkan titik ke jalan terdekat di petanya, sejauh apa pun. Titik di luar area peta jadi tampak punya jarak jalan
// yang wajar padahal salah, jadi tempelan lebih jauh dari ini dianggap di luar peta (km null, bentuk rute null).
export const MAX_SNAP_M = 2000
const isFar = (w) => Number.isFinite(w?.distance) && w.distance > MAX_SNAP_M
const farCache = new Map()      // "lat,lng" -> t, titik di luar peta
const cache = new Map()         // "lat,lng>lat,lng" -> { t, km|null }

const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
const hostOf = (url) => { try { return new URL(url).host } catch { return null } }
const fail = (status, message) => Object.assign(new Error(message), { status })

export function routingStatus(env) {
  const url = env.ROUTING_URL
  return url ? { enabled: true, source: 'OSRM', host: hostOf(url), profile: env.ROUTING_PROFILE || 'driving' } : { enabled: false }
}

// respons Table service -> larik jarak (km) ukuran sources x destinations; null = tidak terjangkau
export function parseTable(json, nSrc, nDst) {
  if (json?.code !== 'Ok' || !Array.isArray(json.distances) || json.distances.length !== nSrc) return null
  const out = json.distances.map((row) => (Array.isArray(row) && row.length === nDst ? row.map((m) => (Number.isFinite(m) ? Math.round(m) / 1000 : null)) : null))
  return out.every(Boolean) ? out : null
}

// points: [[lat, lng], ...] (maks MAX_POINTS). Hasil: matriks km sejajar dengan points; km[i][j] null bila tidak terjangkau
// atau salah satu titiknya di luar peta. outside: indeks titik di luar peta.
export async function table(env, points, fetchFn = fetch) {
  const st = routingStatus(env)
  if (!st.enabled) throw fail(503, 'ROUTING_URL belum diisi di apps/api/.env; jarak memakai perkiraan garis lurus x 1,3')
  if (!Array.isArray(points)) throw fail(400, 'points harus berupa larik [[lat, lng], ...]')
  if (points.length > MAX_POINTS) throw fail(413, `terlalu banyak titik (maks ${MAX_POINTS} per panggilan)`)
  const pts = points.map((p) => (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [p[0], p[1]] : null))
  if (pts.some((p) => !p)) throw fail(400, 'setiap titik harus [lat, lng] yang sah')

  const n = pts.length, keys = pts.map(key), now = Date.now()
  const km = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : undefined)))
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue
    const hit = cache.get(`${keys[i]}>${keys[j]}`)
    if (hit && now - hit.t < TTL) km[i][j] = hit.km
  }
  const base = env.ROUTING_URL.replace(/\/$/, ''), profile = encodeURIComponent(st.profile)
  const blocks = []
  for (let s = 0; s < n; s += BLOCK) blocks.push([...Array(Math.min(BLOCK, n - s)).keys()].map((k) => s + k))
  for (const src of blocks) for (const dst of blocks) {
    if (!src.some((i) => dst.some((j) => km[i][j] === undefined))) continue // semua pasangan blok ini sudah ada di cache
    const same = src === dst, idx = same ? src : [...src, ...dst]
    const coords = idx.map((i) => `${pts[i][1]},${pts[i][0]}`).join(';') // OSRM memakai urutan lng,lat
    const q = same ? 'annotations=distance' : `sources=${src.map((_, k) => k).join(';')}&destinations=${dst.map((_, k) => src.length + k).join(';')}&annotations=distance`
    let res
    try { res = await fetchFn(`${base}/table/v1/${profile}/${coords}?${q}`, { signal: AbortSignal.timeout(20000) }) } catch (e) { throw fail(502, `Mesin rute tidak bisa dihubungi (${e.message})`) }
    if (res.status === 429) throw fail(429, 'Mesin rute menolak karena terlalu banyak permintaan; coba lagi nanti')
    const json = await res.json().catch(() => null)
    const m = res.ok ? parseTable(json, src.length, dst.length) : null
    if (!m) throw fail(502, `Mesin rute menjawab ${res.status}${json?.message ? `: ${json.message}` : ''}`)
    const far = new Set([...src.filter((_, a) => isFar(json.sources?.[a])), ...dst.filter((_, b) => isFar(json.destinations?.[b]))])
    for (const i of idx) far.has(i) ? farCache.set(keys[i], now) : farCache.delete(keys[i])
    src.forEach((i, a) => dst.forEach((j, b) => {
      if (i === j) return
      const v = far.has(i) || far.has(j) ? null : m[a][b]
      km[i][j] = v
      cache.set(`${keys[i]}>${keys[j]}`, { t: now, km: v })
    }))
  }
  const unreachable = km.reduce((s, row, i) => s + row.filter((v, j) => i !== j && v == null).length, 0)
  const outside = keys.flatMap((k, i) => (now - (farCache.get(k) ?? -Infinity) < TTL ? [i] : []))
  return { source: 'OSRM', host: st.host, ts: now, km, unreachable, outside }
}
export const _clearCache = () => { cache.clear(); farCache.clear(); geoCache?.clear() }

// ---- bentuk jalan per ruas (Route service), untuk menggambar rute dan menggerakkan kendaraan menyusuri jalan ----
export const MAX_LEGS = 200
const geoCache = new Map() // "a>b" -> { t, line: [[lat, lng], ...] | null }
const GEO_MAX = 5000

// respons Route service -> [[lat, lng], ...]; titik yang berjarak < ±10 m dari titik sebelumnya dibuang agar ringan
export function parseRouteLine(json) {
  if (json?.waypoints?.some?.(isFar)) return null // ujung ruas di luar peta
  const c = json?.code === 'Ok' ? json.routes?.[0]?.geometry?.coordinates : null
  if (!Array.isArray(c) || c.length < 2) return null
  const out = []
  for (const [lng, lat] of c) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    const p = [+lat.toFixed(5), +lng.toFixed(5)], q = out[out.length - 1]
    if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > 0.0001) out.push(p)
  }
  const last = [+c[c.length - 1][1].toFixed(5), +c[c.length - 1][0].toFixed(5)]
  if (out.length < 2 || out[out.length - 1][0] !== last[0] || out[out.length - 1][1] !== last[1]) out.push(last)
  return out
}

// legs: [[[lat, lng], [lat, lng]], ...]. Hasil lines sejajar dengan legs; null = tidak ada jalan (gambar garis lurus).
export async function geometry(env, legs, fetchFn = fetch) {
  const st = routingStatus(env)
  if (!st.enabled) throw fail(503, 'ROUTING_URL belum diisi di apps/api/.env; rute digambar garis lurus')
  if (!Array.isArray(legs)) throw fail(400, 'legs harus berupa larik [[[lat, lng], [lat, lng]], ...]')
  if (legs.length > MAX_LEGS) throw fail(413, `terlalu banyak ruas (maks ${MAX_LEGS} per panggilan)`)
  const ok = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180
  if (!legs.every((l) => Array.isArray(l) && l.length === 2 && ok(l[0]) && ok(l[1]))) throw fail(400, 'setiap ruas harus [[lat, lng], [lat, lng]]')
  const base = env.ROUTING_URL.replace(/\/$/, ''), profile = encodeURIComponent(st.profile), now = Date.now()
  const lines = new Array(legs.length).fill(null)
  let i = 0, failed = 0
  const one = async (n) => {
    const [a, b] = legs[n], k = `${key(a)}>${key(b)}`, hit = geoCache.get(k)
    if (hit && now - hit.t < TTL) { lines[n] = hit.line; return }
    if (key(a) === key(b)) { lines[n] = [a, b]; return }
    let line = null
    try {
      const res = await fetchFn(`${base}/route/v1/${profile}/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson&steps=false`, { signal: AbortSignal.timeout(15000) })
      if (res.status === 429) throw fail(429, 'Mesin rute menolak karena terlalu banyak permintaan; coba lagi nanti')
      line = res.ok ? parseRouteLine(await res.json().catch(() => null)) : null
    } catch (e) { if (e.status === 429) throw e; failed++; return } // gagal jaringan: jangan di-cache
    if (geoCache.size >= GEO_MAX) geoCache.delete(geoCache.keys().next().value)
    geoCache.set(k, { t: now, line })
    lines[n] = line
  }
  const worker = async () => { while (i < legs.length) await one(i++) }
  await Promise.all(Array.from({ length: Math.min(6, legs.length) }, worker))
  if (failed === legs.length && legs.length) throw fail(502, 'Mesin rute tidak bisa dihubungi')
  return { source: 'OSRM', host: st.host, ts: now, lines }
}
