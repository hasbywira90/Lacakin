// Jarak jalan dari mesin rute OSRM (tanpa jaringan: fetch palsu).
import test from 'node:test'
import assert from 'node:assert/strict'
import { table, routingStatus, parseTable, _clearCache } from '../src/modules/routing/routing.service.js'

const osrm = (calls) => async (url) => {
  calls.push(url)
  const coords = url.split('/table/v1/driving/')[1].split('?')[0].split(';').map((s) => s.split(',').map(Number))
  const q = new URL(url).searchParams
  const src = q.get('sources') ? q.get('sources').split(';').map(Number) : coords.map((_, i) => i)
  const dst = q.get('destinations') ? q.get('destinations').split(';').map(Number) : coords.map((_, i) => i)
  // jarak palsu: 1000 m x (|i-j| + 1) berdasarkan bujur, cukup untuk memeriksa urutan dan blok
  const distances = src.map((i) => dst.map((j) => (i === j ? 0 : Math.round(Math.abs(coords[i][0] - coords[j][0]) * 1e5) + 1000)))
  return { ok: true, status: 200, json: async () => ({ code: 'Ok', distances }) }
}

test('routing: tanpa ROUTING_URL -> 503 dengan pesan jelas; status menyebut host', async () => {
  await assert.rejects(table({}, [[-6.2, 106.8], [-6.3, 106.9]]), (e) => e.status === 503 && /ROUTING_URL/.test(e.message))
  assert.deepEqual(routingStatus({}), { enabled: false })
  assert.equal(routingStatus({ ROUTING_URL: 'http://127.0.0.1:5000' }).host, '127.0.0.1:5000')
})

test('routing: urutan lng,lat, hasil km, cache, dan validasi titik', async () => {
  _clearCache()
  const calls = [], E = { ROUTING_URL: 'http://osrm.test/' }
  const pts = [[-6.2, 106.80], [-6.3, 106.85], [-6.1, 106.90]]
  const r = await table(E, pts, osrm(calls))
  assert.equal(calls.length, 1)
  assert.match(calls[0], /^http:\/\/osrm\.test\/table\/v1\/driving\/106\.8,-6\.2;106\.85,-6\.3;106\.9,-6\.1\?annotations=distance$/)
  assert.equal(r.km[0][0], 0)
  assert.equal(r.km[0][2], 11) // |106.8-106.9| x 1e5 + 1000 m = 11 km
  assert.equal(r.unreachable, 0)
  await table(E, pts, osrm(calls))
  assert.equal(calls.length, 1, 'panggilan kedua dari cache')
  await assert.rejects(table(E, [[-6.2, 'x']], osrm(calls)), (e) => e.status === 400)
  await assert.rejects(table(E, Array(201).fill([-6.2, 106.8]), osrm(calls)), (e) => e.status === 413)
})

test('routing: lebih dari satu blok dipecah dengan sources/destinations; jawaban rusak -> 502', async () => {
  _clearCache()
  const calls = [], E = { ROUTING_URL: 'http://osrm.test' }
  const pts = Array.from({ length: 70 }, (_, i) => [-6.2, 106.5 + i * 0.01])
  const r = await table(E, pts, osrm(calls))
  assert.equal(calls.length, 4) // 2 blok x 2 blok
  assert.ok(calls.some((u) => u.includes('sources=') && u.includes('destinations=')))
  assert.equal(r.km[0][69], Math.round(Math.abs(106.5 - (106.5 + 0.69)) * 1e5 + 1000) / 1000)
  _clearCache()
  const bad = async () => ({ ok: true, status: 200, json: async () => ({ code: 'Ok', distances: [[0]] }) })
  await assert.rejects(table(E, pts.slice(0, 3), bad), (e) => e.status === 502)
  assert.equal(parseTable({ code: 'Ok', distances: [[0, null], [1500, 0]] }, 2, 2)[0][1], null)
})

// ---- bentuk jalan per ruas ----
const R2 = await import('../src/modules/routing/routing.service.js')
test('geometry: bentuk jalan OSRM dibaca, di-cache, dan dikembalikan sejajar ruas', async () => {
  R2._clearCache?.()
  let calls = 0
  const fake = async (url) => {
    calls++
    assert.match(url, /\/route\/v1\/driving\/106\.8,-6\.2;106\.9,-6\.3\?overview=full&geometries=geojson/)
    return { ok: true, status: 200, json: async () => ({ code: 'Ok', routes: [{ geometry: { coordinates: [[106.8, -6.2], [106.80001, -6.20001], [106.85, -6.21], [106.9, -6.3]] } }] }) }
  }
  const env = { ROUTING_URL: 'http://osrm.test' }
  const r = await R2.geometry(env, [[[-6.2, 106.8], [-6.3, 106.9]]], fake)
  assert.deepEqual(r.lines[0], [[-6.2, 106.8], [-6.21, 106.85], [-6.3, 106.9]]) // titik yang terlalu rapat dibuang
  await R2.geometry(env, [[[-6.2, 106.8], [-6.3, 106.9]]], fake)
  assert.equal(calls, 1)
  await assert.rejects(() => R2.geometry({}, []), (e) => e.status === 503)
  await assert.rejects(() => R2.geometry(env, [[[-6.2, 106.8]]]), (e) => e.status === 400)
})
