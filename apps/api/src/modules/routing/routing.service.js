// Matriks jarak jalan dari mesin rute yang kompatibel dengan OSRM (Table service). Alamat diatur di ROUTING_URL (apps/api/.env).
//   - Tanpa ROUTING_URL: 503 yang jelas; frontend memakai perkiraan garis lurus x 1,3 dan memberi label.
//   - PRIVASI: koordinat tujuan dikirim ke mesin rute. Pakai server demo publik hanya untuk data contoh; untuk data
//     pelanggan pakai OSRM sendiri (self-host, mis. Docker) agar koordinat pelanggan tidak keluar.
//   - Hanya JARAK yang dipakai. Durasi dari mesin rute adalah kondisi lancar dan terlalu optimistis untuk jam kerja
//     Jabodetabek, jadi waktu tempuh tetap dihitung dari kecepatan rata-rata di solver.
export const BLOCK = 50         // titik per blok; satu permintaan memuat paling banyak 2 blok (100 koordinat, batas umum OSRM)
export const MAX_POINTS = 200   // per panggilan
const TTL = 24 * 60 * 60 * 1000 // jarak jalan jarang berubah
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

// points: [[lat, lng], ...] (maks MAX_POINTS). Hasil: matriks km sejajar dengan points; km[i][j] null bila tidak terjangkau.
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
    src.forEach((i, a) => dst.forEach((j, b) => { if (i !== j) { km[i][j] = m[a][b]; cache.set(`${keys[i]}>${keys[j]}`, { t: now, km: m[a][b] }) } }))
  }
  const unreachable = km.reduce((s, row, i) => s + row.filter((v, j) => i !== j && v == null).length, 0)
  return { source: 'OSRM', host: st.host, ts: now, km, unreachable }
}
export const _clearCache = () => cache.clear()
