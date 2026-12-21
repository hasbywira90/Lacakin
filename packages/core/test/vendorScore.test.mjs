import test from 'node:test'
import assert from 'node:assert/strict'
const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')
globalThis.sessionStorage = { getItem: () => null, setItem() {} }; globalThis.localStorage = globalThis.sessionStorage
globalThis.location = { search: '' }; globalThis.window = { dispatchEvent() {}, addEventListener() {} }
const { scoreVendor, relFracMap, DEFAULT_WEIGHTS, MIN_DELIVERIES } = await import('../src/pricing/vendorScore.js')
const D = F
const S = await import('../src/planning/solver.js')

const MIN = 60000
const del = (v, k, late) => ({ id: `d${v}${k}`, vendorId: v, promisedAt: 1000 + k, deliveredAt: late ? 1000 + k + 5 : 1000 + k - 5, quoteRequestedAt: null, quoteRepliedAt: null })
const req = (v, k, mins) => ({ id: `q${v}${k}`, vendorId: v, promisedAt: null, deliveredAt: null, quoteRequestedAt: 0, quoteRepliedAt: mins == null ? null : mins * MIN })
const price = (v, p) => ({ vendorId: v, priceIdr: p })

test('di bawah 5 pengiriman: skor tidak ditampilkan', () => {
  const ev = Array.from({ length: MIN_DELIVERIES - 1 }, (_, k) => del('v', k, false))
  const s = scoreVendor('v', ev, []); assert.equal(s.score, null); assert.equal(s.enough, false); assert.equal(s.deliveries, 4)
})
test('ketepatan waktu saja: 4 dari 5 tepat = 80', () => {
  const ev = [0, 1, 2, 3].map((k) => del('v', k, false)).concat(del('v', 9, true))
  const s = scoreVendor('v', ev, [], { ontime: 1, reply: 0, stability: 0 }); assert.equal(s.score, 80); assert.equal(s.comp.ontime.value, 80)
})
test('kecepatan balas: 30 menit = 100, 24 jam = 0, tidak dibalas = 0', () => {
  const ev = [req('v', 1, 30), req('v', 2, 1440), req('v', 3, null)].concat([0, 1, 2, 3, 4].map((k) => del('v', k, false)))
  assert.equal(Math.round(scoreVendor('v', ev, [], { ontime: 0, reply: 1, stability: 0 }).comp.reply.value), 33)
  assert.equal(scoreVendor('v', [req('v', 1, 10)], []).comp.reply.value, 100)
})
test('kestabilan tarif: harga tetap = 100, variasi besar rendah, kurang dari 3 catatan dilewati', () => {
  assert.equal(scoreVendor('v', [], [price('v', 100), price('v', 100), price('v', 100)]).comp.stability.value, 100)
  assert.ok(scoreVendor('v', [], [price('v', 50), price('v', 100), price('v', 150)]).comp.stability.value < 40)
  assert.equal(scoreVendor('v', [], [price('v', 100), price('v', 100)]).comp.stability, null)
})
test('bobot bisa diubah tanpa mengubah kode, dan dinormalkan', () => {
  const ev = [0, 1, 2, 3, 4].map((k) => del('v', k, k === 0)).concat([req('v', 1, 10)])
  const a = scoreVendor('v', ev, [], { ontime: 1, reply: 0, stability: 0 }).score
  const b = scoreVendor('v', ev, [], { ontime: 0, reply: 1, stability: 0 }).score
  const c = scoreVendor('v', ev, [], { ontime: 5, reply: 5, stability: 0 }).score
  assert.equal(a, 80); assert.equal(b, 100); assert.equal(c, 90)
})
test('komponen tanpa data dilewati dan bobot sisanya dinormalkan; komponen terlemah ditunjuk', () => {
  const ev = [0, 1, 2, 3, 4].map((k) => del('v', k, k < 2)) // 60% tepat, tanpa data balasan dan tarif
  const s = scoreVendor('v', ev, [], DEFAULT_WEIGHTS)
  assert.equal(s.score, 60); assert.equal(s.weakest, 'ontime'); assert.equal(s.weightsUsed.ontime, 1)
})
test('data vendor lain tidak ikut dihitung', () => {
  assert.equal(scoreVendor('v', [0, 1, 2, 3, 4].map((k) => del('x', k, false)), []).deliveries, 0)
})
test('riwayat contoh: vendor 1 tinggi, vendor 2 lebih rendah, vendor 3 data belum cukup', () => {
  const vs = D.VENDORS, ev = SAMPLE.seedEvents(vs, 1e12)
  const sc = vs.map((v) => scoreVendor(v.id, ev, []))
  assert.ok(sc[0].score > sc[1].score); assert.equal(sc[2].score, null)
  const f = relFracMap(Object.fromEntries(sc.map((s) => [s.vendorId, s])))
  assert.ok(f[vs[1].id] > f[vs[0].id]); assert.ok(!(vs[2].id in f))
})

const orders = D.genOrders()
const frac = { [D.VENDORS[0].id]: 0.3, [D.VENDORS[1].id]: 0.6, [D.VENDORS[2].id]: 0.1 }
test('skenario biaya terendah: hasil sama persis dengan atau tanpa penalti keandalan', () => {
  const base = { orders, vehicles: D.VEHICLES, vendors: D.VENDORS }
  const a = S.solve(base, S.PRESETS.biaya), b = S.solve({ ...base, relFrac: frac }, S.PRESETS.biaya)
  assert.deepEqual(a.assign, b.assign); assert.equal(Math.round(a.totals.total), Math.round(b.totals.total))
})
test('penalti keandalan = biaya vendor x pecahan, dan tidak masuk biaya total', () => {
  const ctx = { orders: orders.slice(0, 1), vehicles: D.VEHICLES, vendors: D.VENDORS, relFrac: frac }
  const v = D.VENDORS[1], p = S.replay(ctx, { [orders[0].id]: v.id }), q = S.replay({ ...ctx, relFrac: undefined }, { [orders[0].id]: v.id })
  assert.ok(Math.abs(p.totals.rel - p.vendorTrips[0].cost * 0.6) < 1e-6); assert.equal(q.totals.rel, 0); assert.equal(p.totals.total, q.totals.total)
})
test('skenario seimbang dan SLA ketat memakai bobot r, biaya terendah tidak', () => {
  assert.equal(S.PRESETS.biaya.r, 0); assert.ok(S.PRESETS.seimbang.r > 0); assert.ok(S.PRESETS.emisi.r > S.PRESETS.seimbang.r)
})
