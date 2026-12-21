import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { solve, replay, manualPlan, PRESETS, K, costOf, legKm } = await import('../src/planning/solver.js')
const { genOrders, VEHICLES, VENDORS } = F
const { ZONES, HUBS, orderPos, fmtJam } = await import('../src/data/data.js')
const { validateCsv, parseHour, checkCoord } = await import('../src/ingest/validate.js')
const { parseLocations } = await import('../src/ingest/locations.js')

const base = { orders: genOrders(), vehicles: VEHICLES, vendors: VENDORS }

test('biaya: tanpa ctx.cost sama dengan konstanta K; ctx.cost mengubah biaya armada sendiri', () => {
  const plan = solve(base, PRESETS.biaya)
  const same = replay({ ...base, cost: { fuelPrice: K.fuelPrice } }, plan.assign)
  assert.equal(same.totals.cost, plan.totals.cost)
  const dearer = replay({ ...base, cost: { fuelPrice: K.fuelPrice * 2 } }, plan.assign)
  const ownKm = plan.routes.reduce((s, r) => s + r.liters, 0)
  assert.ok(Math.abs(dearer.totals.cost - plan.totals.cost - ownKm * K.fuelPrice) < 1) // selisih = liter x kenaikan harga
})
test('biaya: nilai rusak di ctx.cost kembali ke bawaan', () => {
  const c = costOf({ fuelPrice: -5, maintPerKm: 'x', fixedPerDay: { CDE: NaN, CDD: 500000 } })
  assert.equal(c.fuelPrice, K.fuelPrice); assert.equal(c.maintPerKm, K.maintPerKm)
  assert.equal(c.fixedPerDay.CDE, K.fixedPerDay.CDE); assert.equal(c.fixedPerDay.CDD, 500000)
})
test('jarak: ctx.km dipakai solver bila ada (mis. matriks jarak jalan)', () => {
  const plan = solve(base, PRESETS.biaya)
  const doubled = replay({ ...base, km: (a, b) => legKm(a, b) * 2 }, plan.assign)
  const sum = (p) => p.routes.reduce((s, r) => s + r.km, 0) + p.vendorTrips.reduce((s, r) => s + r.km, 0)
  assert.ok(Math.abs(sum(doubled) - 2 * sum(plan)) < 1e-6)
})
test('rencana manual juga memakai ctx.km dan ctx.cost', () => {
  const m1 = manualPlan(base), m2 = manualPlan({ ...base, cost: { driverPerHour: K.driverPerHour * 3 } })
  assert.ok(m2.totals.cost > m1.totals.cost)
})

test('orderPos: koordinat order didahulukan, nama zona sebagai cadangan', () => {
  assert.deepEqual(orderPos({ dest: 'Menteng' }), ZONES.Menteng)
  assert.deepEqual(orderPos({ dest: 'Menteng', pos: [-6.3, 106.9] }), [-6.3, 106.9])
})
test('fmtJam dan parseHour: jam dan menit', () => {
  assert.equal(fmtJam(14), '14:00'); assert.equal(fmtJam(14.5), '14:30'); assert.equal(fmtJam(9.25), '09:15')
  assert.equal(parseHour('14:30'), 14.5); assert.equal(parseHour('14,5'), 14.5); assert.equal(parseHour('17'), 17)
  assert.equal(parseHour('14:75'), null); assert.equal(parseHour(''), null); assert.equal(parseHour('siang'), null)
})

const hub = HUBS[0]
test('validasi: tujuan berupa koordinat, kode lokasi, atau nama lokasi', () => {
  const locs = parseLocations('kode_lokasi,nama,lat,lng\nTOKO-1,Toko Uji,-6.25,106.85').items
  const csv = [
    'order_id,klien,asal_hub,tujuan,kode_lokasi,tujuan_lat,tujuan_lng,kg,batas_jam',
    `A1,Klien A (FMCG),${hub.short},,,-6.2,106.8,500,14:30`,
    `A2,Klien A (FMCG),${hub.short},,toko-1,,,500,15`,
    `A3,Klien A (FMCG),${hub.short},Menteng,,,,500,16`,
  ].join('\n')
  const v = validateCsv(csv, { locations: locs })
  assert.equal(v.fatal, null)
  assert.deepEqual(v.orders.map((o) => o.id), ['A1', 'A2', 'A3'])
  assert.deepEqual(v.orders[0].pos, [-6.2, 106.8]); assert.equal(v.orders[0].deadline, 14.5)
  assert.deepEqual(v.orders[1].pos, [-6.25, 106.85]); assert.equal(v.orders[1].dest, 'Toko Uji'); assert.equal(v.orders[1].loc, 'TOKO-1')
  assert.deepEqual(v.orders[2].pos, ZONES.Menteng); assert.equal(v.orders[2].dest, 'Menteng') // nama lokasi: koordinat ikut disimpan di order
})
test('validasi: koordinat salah, kode tidak dikenal, dan lat/lng tertukar ditolak dengan alasan', () => {
  const csv = [
    'order_id,klien,asal_hub,kode_lokasi,tujuan_lat,tujuan_lng,kg,batas_jam',
    `B1,Klien A (FMCG),${hub.short},,106.8,-6.2,500,14`,
    `B2,Klien A (FMCG),${hub.short},TIDAK-ADA,,,500,14`,
    `B3,Klien A (FMCG),${hub.short},,-6.2,,500,14`,
  ].join('\n')
  const v = validateCsv(csv)
  assert.equal(v.orders.length, 0)
  assert.match(v.rows[0].issues.join(), /koordinat/)
  assert.match(v.rows[1].issues.join(), /tidak ada di master lokasi/)
  assert.match(v.rows[2].issues.join(), /berdua/)
})
test('validasi: tanpa kolom tujuan sama sekali ditolak seluruhnya', () => {
  const v = validateCsv('order_id,klien,asal_hub,kg,batas_jam\nC1,Klien A (FMCG),Cakung,10,14')
  assert.match(v.fatal, /tujuan/)
})
test('validasi: format lama (hanya kolom zona) tetap diterima', () => {
  const v = validateCsv(`order_id,klien,asal_hub,tujuan,kg,batas_jam\nD1,Klien A (FMCG),${hub.short},Menteng,10,14`)
  assert.equal(v.orders.length, 1); assert.equal(v.orders[0].dest, 'Menteng')
})

test('master lokasi: duplikat, nama kosong, dan koordinat di luar wilayah ditolak', () => {
  const r = parseLocations('kode_lokasi,nama,lat,lng\nX1,Satu,-6.2,106.8\nx1,Dua,-6.2,106.8\nX2,,-6.2,106.8\nX3,Jauh,-8.6,115.2')
  assert.deepEqual(Object.keys(r.items), ['X1'])
  assert.deepEqual(r.rows.map((x) => x.level), ['ok', 'error', 'error', 'error'])
  assert.match(r.rows[3].issue, /di luar wilayah/)
  assert.ok(checkCoord(-6.2, 106.8) === null)
  assert.match(parseLocations('kode,nama\nA,B').fatal, /Kolom wajib/)
})
