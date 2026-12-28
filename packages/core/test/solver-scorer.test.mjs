// Penilai cepat solver (makeScorer) harus memberi skor yang sama persis dengan evalPlan, juga saat hasil rute dipakai ulang.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useCompany } from './fixtures/load.mjs'
import { evalPlan, legKm, makeScorer, PRESETS, weightedZ } from '../src/planning/index.js'

const acak = (seed) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)

for (const id of ['a', 'b']) test(`makeScorer sama dengan evalPlan (perusahaan ${id})`, () => {
  const c = useCompany(id), dasar = { orders: c.genOrders(20, 7), vehicles: c.VEHICLES, vendors: c.VENDORS }
  const kondisi = [
    dasar,
    { ...dasar, vendors: c.VENDORS.map((v) => ({ ...v, slots: 1 })), relFrac: { [c.VENDORS[0].id]: 0.3 } }, // slot vendor terlampaui, penalti keandalan
    { ...dasar, km: (a, b) => legKm(a, b) * 1.17, speedAt: (p) => (p[0] < c.HUBS[0].pos[0] ? 0.5 : 1), cost: { fuelPrice: 9000 } }, // jarak jalan, hujan, biaya sendiri
  ]
  const res = [...c.VEHICLES, ...c.VENDORS].map((r) => r.id)
  for (const ctx of kondisi) for (const w of Object.values(PRESETS)) {
    const R = acak(11), rate = makeScorer(ctx, w), assign = {}
    let langgar = 0
    for (let i = 0; i < 300; i++) { // ubah satu order per langkah, seperti pencarian solver; sebagian order belum dialokasikan
      assign[ctx.orders[Math.floor(R() * ctx.orders.length)].id] = res[Math.floor(R() * res.length)]
      const t = evalPlan(ctx, assign).totals
      assert.equal(rate(assign), weightedZ(w, t) + t.violations * 1e9)
      if (t.violations) langgar++
    }
    assert.ok(langgar > 0) // kasus pelanggaran batasan ikut teruji
  }
})
