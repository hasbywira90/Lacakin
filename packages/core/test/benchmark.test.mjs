import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')
const BX = { fleet: F.VEHICLES, vendorList: F.VENDORS }

const { exactOptimum, solverZ, compareCase, sampleCase, benchmark, BIG } = await import('../src/planning/benchmark.js')
const { PRESETS, solve } = await import('../src/planning/solver.js')
const w = PRESETS.seimbang

// semua alokasi, dinilai dengan penilai solver (urutan tetangga terdekat)
function bruteForce(ctx) {
  const ids = [...ctx.vehicles.map((v) => v.id), ...ctx.vendors.map((v) => v.id)]
  let best = Infinity
  const rec = (i, a) => {
    if (i === ctx.orders.length) { best = Math.min(best, solverZ(ctx, w, a)); return }
    for (const r of ids) rec(i + 1, { ...a, [ctx.orders[i].id]: r })
  }
  rec(0, {})
  return best
}

test('optimal tidak pernah lebih buruk dari alokasi mana pun (juga dari solver), dan tercapai oleh alokasinya sendiri', () => {
  for (let i = 0; i < 3; i++) {
    const ctx = sampleCase(i, { ...BX, n: 4 })
    const opt = exactOptimum(ctx, w)
    assert.ok(opt.z <= bruteForce(ctx) + 1e-6)                  // urutan terbaik <= urutan tetangga terdekat, untuk semua alokasi
    assert.ok(opt.z <= solverZ(ctx, w, solve(ctx, w).assign) + 1e-6)
    assert.ok(solverZ(ctx, w, opt.assign) >= opt.z - 1e-6)       // alokasi optimal dengan urutan tetangga terdekat tidak lebih baik
    assert.equal(opt.evaluated, (ctx.vehicles.length + ctx.vendors.length) ** 4)
  }
})

test('satu order: optimal = sumber daya termurah', () => {
  const ctx = sampleCase(0, { ...BX, n: 1 })
  const opt = exactOptimum(ctx, w)
  const each = [...ctx.vehicles, ...ctx.vendors].map((r) => solverZ(ctx, w, { [ctx.orders[0].id]: r.id }))
  assert.ok(Math.abs(opt.z - Math.min(...each)) < 1e-6)
})

test('perbandingan: selisih = alokasi + urutan, tidak negatif; ringkasan konsisten', () => {
  const r = compareCase(sampleCase(1, { ...BX, n: 5 }), w)
  assert.ok(r.gap >= -1e-9 && r.assignGap >= -1e-9 && r.seqGap >= -1e-9)
  assert.ok(Math.abs(r.gap - (r.assignGap + r.seqGap)) < 1e-9)
  const b = benchmark({ ...BX, cases: 3, n: 5 })
  assert.equal(b.rows.length, 3); assert.equal(b.summary.cases, 3)
  assert.ok(b.summary.maxGap >= b.summary.medianGap)
  assert.ok(b.summary.optimalHits <= b.summary.compared)
  assert.throws(() => benchmark({ ...BX, n: 9 }), /maks 8/)
  assert.ok(BIG >= 1e9)
})

test('perbaikan alokasi: solver tidak lebih buruk dari rencana manual, dan dekat optimal di kasus kecil', async () => {
  const D = F
  const { manualPlan, weightedZ, evalPlan } = await import('../src/planning/solver.js')
  for (const seed of [undefined, 77, 1234]) {
    const ctx = { orders: D.genOrders(undefined, seed), vehicles: D.VEHICLES, vendors: D.VENDORS }
    const m = evalPlan(ctx, manualPlan(ctx).assign).totals
    for (const p of Object.values(PRESETS)) {
      const t = solve(ctx, p).totals
      assert.ok(weightedZ(p, t) + t.violations * BIG <= weightedZ(p, m) + m.violations * BIG + 1e-6)
    }
  }
  // sebelum langkah gabung dan tutup rute: rata-rata ±17% (Seimbang, 5 order); sekarang ±4%
  const s = benchmark({ ...BX, cases: 12, n: 5 }).summary
  assert.ok(s.meanGap < 0.08, `rata-rata selisih ${s.meanGap}`)
})
