// Proksi lalu lintas TomTom (tanpa jaringan: fetch palsu).
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFlow, flow, _clearCache } from '../src/modules/traffic/traffic.service.js'

test('parseFlow membaca respons TomTom dan menolak bentuk yang salah', () => {
  assert.deepEqual(parseFlow({ flowSegmentData: { currentSpeed: 18, freeFlowSpeed: 42, confidence: 0.95, roadClosure: false } }), { currentSpeed: 18, freeFlowSpeed: 42, confidence: 0.95, roadClosure: false })
  assert.equal(parseFlow({}), null); assert.equal(parseFlow({ flowSegmentData: { currentSpeed: 'x' } }), null)
})
test('server: tanpa kunci API ditolak jelas (503), tidak ada data karangan', async () => {
  await assert.rejects(() => flow({}, [[-6.2, 106.8]]), (e) => e.status === 503 && /TRAFFIC_API_KEY/.test(e.message))
})
test('server: hasil sejajar dengan titik, titik tanpa ruas jalan = null, dan di-cache', async () => {
  _clearCache()
  let calls = 0
  const fake = async (url) => { calls++; return /point=-6\.2,/.test(url) ? { ok: true, status: 200, json: async () => ({ flowSegmentData: { currentSpeed: 12, freeFlowSpeed: 40, confidence: 0.9 } }) } : { ok: false, status: 400 } }
  const r = await flow({ TRAFFIC_API_KEY: 'k' }, [[-6.2, 106.8], [-6.5, 106.9]], fake)
  assert.equal(r.points[0].currentSpeed, 12); assert.equal(r.points[1], null)
  await flow({ TRAFFIC_API_KEY: 'k' }, [[-6.2, 106.8]], fake)
  assert.equal(calls, 2)
})
test('server: kunci ditolak penyedia dan kuota habis memberi status yang tepat', async () => {
  _clearCache()
  await assert.rejects(() => flow({ TRAFFIC_API_KEY: 'k' }, [[1, 1]], async () => ({ ok: false, status: 403 })), (e) => e.status === 502)
  _clearCache()
  await assert.rejects(() => flow({ TRAFFIC_API_KEY: 'k' }, [[1, 1]], async () => ({ ok: false, status: 429 })), (e) => e.status === 429)
})

// ---- lapisan peta: tile dan insiden lewat server ----
const { flowTile, incidents, tileParams, parseIncidents } = await import('../src/modules/traffic/traffic.service.js')

test('tile: koordinat tile divalidasi sebelum memanggil penyedia', () => {
  assert.deepEqual(tileParams('12', '3263', '2118'), [12, 3263, 2118])
  for (const bad of [['4', '0', '0'], ['12', '4096', '0'], ['12', '-1', '0'], ['12', '1e3', '0'], ['12', '../x', '0']]) assert.throws(() => tileParams(...bad), (e) => e.status === 400)
})

test('tile: kunci dikirim ke penyedia, tidak ke browser; hasil di-cache', async () => {
  let calls = 0, seen = ''
  const fake = async (url) => { calls++; seen = url; return { ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([137, 80]).buffer } }
  const t = await flowTile({ TRAFFIC_API_KEY: 'kunci-uji' }, '11', '1630', '1060', fake)
  assert.equal(t.type, 'image/png'); assert.equal(t.body.length, 2)
  assert.match(seen, /\/flow\/relative0\/11\/1630\/1060\.png\?.*key=kunci-uji/)
  await flowTile({ TRAFFIC_API_KEY: 'kunci-uji' }, '11', '1630', '1060', fake)
  assert.equal(calls, 1)
  await assert.rejects(() => flowTile({}, '11', '1', '1', fake), (e) => e.status === 503)
})

test('insiden: bbox dibatasi dan hasil TomTom diringkas', async () => {
  await assert.rejects(() => incidents({ TRAFFIC_API_KEY: 'k' }, '106,-7,107,-6'), (e) => e.status === 400) // terlalu luas (1°)
  const json = { incidents: [
    { geometry: { type: 'LineString', coordinates: [[106.8, -6.2], [106.81, -6.21], [106.82, -6.22]] }, properties: { id: 'x1', iconCategory: 1, delay: 600, events: [{ description: 'Kecelakaan' }], from: 'Cawang', to: 'Semanggi', roadNumbers: ['Tol Dalam Kota'] } },
    { geometry: { type: 'Point', coordinates: [106.9, -6.3] }, properties: { id: 'x2', iconCategory: 9 } },
  ] }
  const items = parseIncidents(json)
  assert.deepEqual(items.map((i) => [i.kind, i.lng, i.lat]), [['kecelakaan', 106.81, -6.21], ['pekerjaan_jalan', 106.9, -6.3]])
  assert.equal(items[0].delayS, 600)
  const r = await incidents({ TRAFFIC_API_KEY: 'k' }, '106.7,-6.4,107.0,-6.1', async () => ({ ok: true, json: async () => json }))
  assert.equal(r.items.length, 2)
})
