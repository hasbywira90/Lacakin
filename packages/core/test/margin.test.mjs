import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { defaultAssumptions, cleanAssumptions, orderMargins, marginSummary, parseTariff, ownRouteParts } = await import('../src/pricing/margin.js')
const { solve, manualPlan, PRESETS } = await import('../src/planning/solver.js')
const { genOrders, VEHICLES, VENDORS } = F

const ctx = { orders: genOrders(), vehicles: VEHICLES, vendors: VENDORS }
const plan = solve(ctx, PRESETS.seimbang)

test('asumsi bawaan: biaya margin sama dengan biaya solver untuk tiap order', () => {
  const m = orderMargins(plan, VEHICLES, {}, defaultAssumptions())
  for (const r of plan.rows) assert.ok(Math.abs(m[r.order.id].cost - r.cost) < 1e-6, r.order.id)
})
test('rumus margin: tarif - biaya, persen terhadap tarif', () => {
  const o = plan.rows[0].order, c = plan.rows[0].cost
  const m = orderMargins(plan, VEHICLES, { [o.id]: Math.round(c) + 100000 }, defaultAssumptions())[o.id]
  assert.equal(m.state, 'ok'); assert.ok(Math.abs(m.margin - (m.tariff - c)) < 1e-6); assert.ok(Math.abs(m.marginPct - m.margin / m.tariff) < 1e-9)
})
test('margin negatif ditandai bila tarif di bawah biaya', () => {
  const o = plan.rows[0].order
  const m = orderMargins(plan, VEHICLES, { [o.id]: 1000 }, defaultAssumptions())[o.id]
  assert.equal(m.state, 'negative'); assert.ok(m.margin < 0)
})
test('tarif klien kosong: tidak ditebak, margin null, tidak ikut jumlah', () => {
  const ms = orderMargins(plan, VEHICLES, { [plan.rows[0].order.id]: 5e6, [plan.rows[1].order.id]: '', [plan.rows[2].order.id]: 0 }, defaultAssumptions())
  assert.equal(ms[plan.rows[1].order.id].state, 'unknown'); assert.equal(ms[plan.rows[1].order.id].margin, null)
  assert.equal(ms[plan.rows[2].order.id].state, 'unknown')
  const s = marginSummary(ms); assert.equal(s.known, 1); assert.equal(s.unknown, plan.rows.length - 1); assert.equal(s.revenue, 5e6)
})
test('tanpa tarif sama sekali: jumlah margin nol dan persen tidak dihitung', () => {
  const s = marginSummary(orderMargins(plan, VEHICLES, {}, defaultAssumptions()))
  assert.equal(s.known, 0); assert.equal(s.margin, 0); assert.equal(s.marginPct, null)
})
test('order vendor: biaya = tarif vendor terpilih, tidak terpengaruh asumsi armada sendiri', () => {
  const row = plan.rows.find((r) => !r.own); assert.ok(row, 'perlu minimal satu order vendor di skenario seimbang')
  const a = defaultAssumptions(); a.fuelPrice *= 5
  assert.equal(orderMargins(plan, VEHICLES, {}, a)[row.order.id].cost, row.cost)
})
test('menaikkan harga solar menaikkan biaya order armada sendiri, order vendor tetap', () => {
  const a = defaultAssumptions(); a.fuelPrice *= 2
  const base = orderMargins(plan, VEHICLES, {}, defaultAssumptions()), up = orderMargins(plan, VEHICLES, {}, a)
  const own = plan.rows.find((r) => r.own)
  assert.ok(up[own.order.id].cost > base[own.order.id].cost)
})
test('km balik kosong termasuk dalam biaya km dan ditampilkan terpisah', () => {
  const r = plan.routes.find((x) => x.seq.length), v = VEHICLES.find((x) => x.id === r.id)
  const p = ownRouteParts(r, v, defaultAssumptions())
  assert.ok(r.emptyKm > 0); assert.ok(p.emptyKmCost > 0); assert.ok(p.emptyKmCost < p.fuel + p.toll)
  assert.ok(Math.abs(p.total - r.cost) < 1e-6)
})
test('asumsi rusak kembali ke bawaan, negatif ditolak', () => {
  const c = cleanAssumptions({ fuelPrice: -5, maintPerKm: 'abc', driverPerHour: 25000, fixedPerDay: { CDE: 400000 } })
  const d = defaultAssumptions()
  assert.equal(c.fuelPrice, d.fuelPrice); assert.equal(c.maintPerKm, d.maintPerKm); assert.equal(c.driverPerHour, 25000); assert.equal(c.fixedPerDay.CDE, 400000); assert.equal(c.fixedPerDay.Fuso, d.fixedPerDay.Fuso)
})
test('baca kolom tarif_klien: kosong = belum diisi, format Rp dan titik diterima, sampah ditandai', () => {
  assert.deepEqual(parseTariff(''), { value: null, issue: null })
  assert.equal(parseTariff('1.250.000').value, 1250000); assert.equal(parseTariff('Rp 900000').value, 900000)
  assert.equal(parseTariff('abc').value, null); assert.ok(parseTariff('abc').issue); assert.equal(parseTariff('-5').value, null)
})
test('semua order bertarif: semuanya terhitung marginnya', () => {
  const a = Object.fromEntries(ctx.orders.map((o) => [o.id, 500000]))
  const s = marginSummary(orderMargins(plan, VEHICLES, a, defaultAssumptions()))
  assert.equal(s.known, ctx.orders.length)
})
test('skenario biaya terendah tidak berubah oleh fitur margin', () => {
  const before = solve(ctx, PRESETS.biaya).totals.total
  orderMargins(plan, VEHICLES, {}, defaultAssumptions())
  assert.equal(solve(ctx, PRESETS.biaya).totals.total, before)
})

test('CSV order: kolom tarif_klien opsional, kosong tidak ditebak, tanpa kolom tetap diterima', async () => {
  const { validateCsv } = await import('../src/ingest/validate.js')
  const base = ['order_id,klien,asal_hub,tujuan,kg,batas_jam,tarif_klien', 'ORD-9001,Klien A (FMCG),Cakung,Menteng,850,15,', 'ORD-9002,Klien B (Elektronik),Cengkareng,BSD,1200,17,']
  const withCol = validateCsv(base.join('\n'))
  assert.equal(withCol.fatal, null); assert.ok(withCol.orders.length > 0); assert.ok(withCol.orders.every((o) => o.tariff === undefined))
  const lines = [...base]; lines[1] = lines[1].replace(/,$/, ',1.250.000')
  assert.equal(validateCsv(lines.join('\n')).orders[0].tariff, 1250000)
  const bad = [...base]; bad[1] = bad[1].replace(/,$/, ',abc')
  const vb = validateCsv(bad.join('\n')); assert.equal(vb.orders[0].tariff, undefined); assert.equal(vb.rows[0].level, 'warn')
  const noCol = base.map((l) => l.replace(/,[^,]*$/, '')); assert.equal(validateCsv(noCol.join('\n')).fatal, null)
})
