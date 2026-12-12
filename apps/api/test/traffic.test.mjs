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
