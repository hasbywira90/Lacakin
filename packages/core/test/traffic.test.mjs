import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { classify, buildItems, MIN_CONFIDENCE } = await import('../src/conditions/traffic.js')
const { speedFactorFn, describeConditions } = await import('../src/planning/predict.js')
const WX_POINTS = (await import('../src/conditions/weather.js')).wxPoints()
const { K } = await import('../src/planning/solver.js')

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
