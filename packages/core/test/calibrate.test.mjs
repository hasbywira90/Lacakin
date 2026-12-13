import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const { costCalibration, thresholdCalibration, CAL, NOT_YET } = await import('../src/pilot/calibrate.js')
const { defaultAssumptions } = await import('../src/pricing/margin.js')
const vendors = [{ id: 'V-A', name: 'Vendor A', base: 400000, perKm: 4000, perKg: 60, min: 600000 }]
const assumptions = defaultAssumptions()
const rec = (i, res, model, actual, extra = {}) => ({ id: `r${i}`, baselineDecision: res, baselineCostIdr: model, actualCostIdr: actual, simulated: false, baselineSimulated: false, ...extra })

test('biaya armada sendiri: data kurang -> tidak ada usulan; aktual 10% lebih mahal -> usulan naik 10%', () => {
  const few = Array.from({ length: CAL.MIN_OWN - 1 }, (_, i) => rec(i, 'GO-1', 1e6, 1.1e6))
  assert.equal(costCalibration(few, { vendors, assumptions }).own.status, 'kurang-data')
  const many = Array.from({ length: CAL.MIN_OWN }, (_, i) => rec(i, 'GO-1', 1e6, 1.1e6))
  const c = costCalibration(many, { vendors, assumptions })
  assert.equal(c.own.status, 'usul'); assert.ok(Math.abs(c.own.ratio - 1.1) < 1e-9); assert.ok(Math.abs(c.own.wape - 0.1 / 1.1) < 1e-9)
  assert.equal(c.own.proposal.fuelPrice, assumptions.fuelPrice) // harga solar tidak ikut diubah
  assert.ok(Math.abs(c.own.proposal.driverPerHour / assumptions.driverPerHour - 1.1) < 0.02)
  assert.equal(c.vendors['V-A'].status, 'kurang-data')
})

test('hanya data nyata; selisih kecil = sesuai; per vendor', () => {
  const sim = Array.from({ length: 40 }, (_, i) => rec(i, 'GO-1', 1e6, 2e6, { simulated: true }))
  const noActual = Array.from({ length: 40 }, (_, i) => rec(100 + i, 'GO-1', 1e6, null))
  assert.equal(costCalibration([...sim, ...noActual], { vendors, assumptions }).used, 0)
  const ok = Array.from({ length: CAL.MIN_OWN }, (_, i) => rec(i, 'GO-1', 1e6, 1.03e6))
  assert.equal(costCalibration(ok, { vendors, assumptions }).own.status, 'sesuai')
  const v = Array.from({ length: CAL.MIN_VENDOR }, (_, i) => rec(i, 'V-A', 1e6, 0.8e6))
  const c = costCalibration(v, { vendors, assumptions })
  assert.equal(c.vendors['V-A'].status, 'usul'); assert.equal(c.vendors['V-A'].proposal.base, 320000); assert.equal(c.own.n, 0)
})

test('ambang tarif: kurang data, lalu kuantil 90% dari kenaikan nyata', () => {
  const q = (i, price, sim = false) => ({ id: `q${i}`, vendorId: 'V-A', priceIdr: price, quotedAt: i * 1000, simulated: sim })
  assert.equal(thresholdCalibration([1, 2, 3, 4].map((i) => q(i, 100)), 0.15).status, 'kurang-data')
  // 3 riwayat 100, lalu 20 tarif nyata: 18 naik 2%, 2 naik 30%
  const list = [q(0, 100), q(1, 100), q(2, 100), ...Array.from({ length: 20 }, (_, i) => q(3 + i, i < 18 ? 102 : 130))]
  const t = thresholdCalibration([...list, ...Array.from({ length: 50 }, (_, i) => q(1000 + i, 999, true))], 0.15)
  assert.equal(t.n, 20); assert.equal(t.status, 'usul'); assert.ok(t.proposal >= 0.03 && t.proposal <= 0.3)
  assert.ok(t.flaggedProposal <= 1 - CAL.QUANTILE + 1e-9)
  assert.equal(NOT_YET.length, 2)
})
