import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const { classify, buildItems, MIN_CONFIDENCE } = await import('../src/core/traffic.js')
const { parseFlow, flow, _clearCache } = await import('../server/traffic.js')
const { speedFactorFn, describeConditions } = await import('../src/core/predict.js')
const { WX_POINTS } = await import('../src/core/weather.js')
const { K } = await import('../src/core/solver.js')

test('rasio kecepatan menentukan tingkat: lancar, padat, macet, macet parah', () => {
  const lv = (cur) => classify({ currentSpeed: cur, freeFlowSpeed: 40, confidence: 0.9 }).level
  assert.equal(lv(35), 'lancar'); assert.equal(lv(24), 'padat'); assert.equal(lv(14), 'macet'); assert.equal(lv(6), 'macet-parah')
})
test('lancar dan padat tidak memengaruhi solver (hindari hitung ganda dengan kecepatan dasar)', () => {
  assert.equal(classify({ currentSpeed: 24, freeFlowSpeed: 40, confidence: 1 }).factor, 1)
})
test('macet: faktor = kecepatan sekarang / kecepatan dasar solver, dibatasi 0,3-1', () => {
  const c = classify({ currentSpeed: 14, freeFlowSpeed: 40, confidence: 1 })
  assert.ok(Math.abs(c.factor - 14 / K.speedKmh) < 1e-9)
  assert.equal(classify({ currentSpeed: 2, freeFlowSpeed: 40, confidence: 1 }).factor, 0.3)
})
test('jalan tertutup: faktor 0,3 walau kecepatan tampak normal', () => {
  const c = classify({ currentSpeed: 30, freeFlowSpeed: 40, confidence: 1, roadClosure: true })
  assert.equal(c.level, 'tertutup'); assert.equal(c.factor, 0.3)
})
test('keyakinan rendah atau data rusak: dibuang, bukan ditebak', () => {
  assert.equal(classify({ currentSpeed: 5, freeFlowSpeed: 40, confidence: MIN_CONFIDENCE - 0.01 }), null)
  assert.equal(classify({ currentSpeed: 5, freeFlowSpeed: 0, confidence: 1 }), null)
  assert.equal(classify(null), null)
  assert.deepEqual(buildItems([{ id: 'a' }, { id: 'b' }], [null, { currentSpeed: 10, freeFlowSpeed: 40, confidence: 0.2 }]), [])
})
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
test('prediksi: titik macet memperlambat kecepatan di sekitarnya, tanpa data lalu lintas hasil sama seperti sebelumnya', () => {
  const wx = { rain: [], floods: [], vision: [] }
  const p = WX_POINTS[0]
  assert.equal(speedFactorFn(wx)(p.pos), 1)
  const jam = { ...p, level: 'macet', factor: 0.5, currentSpeed: 14, freeFlowSpeed: 40 }
  assert.equal(speedFactorFn({ ...wx, traffic: [jam] })(p.pos), 0.5)
  assert.equal(speedFactorFn({ ...wx, traffic: [{ ...jam, factor: 1, level: 'padat' }] })(p.pos), 1)
  assert.ok(describeConditions({ ...wx, traffic: [jam] }).some((x) => /macet di/.test(x)))
  assert.equal(describeConditions({ ...wx, traffic: [] }).length, 0)
})
