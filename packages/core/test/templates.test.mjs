import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { parseCsv, validateCsv, detectSeparator } = await import('../src/ingest/validate.js')
const { parseFleet, parseVendors } = await import('../src/ingest/importFleet.js')
const { parseLocations } = await import('../src/ingest/locations.js')
const { parseActual } = await import('../src/pilot/shadow.js')
const { parseHistory } = await import('../src/pilot/backtest.js')
const { parseVendorEvents } = await import('../src/pricing/vendorEvents.js')
const { templateSpecs, templateCsv, NEED_LABEL } = await import('../src/ingest/templates.js')
const { VEHICLES, VENDORS, genOrders } = F

test('CSV: titik koma dari Excel, tanda kutip, BOM, dan nomor baris asli', () => {
  const t = '﻿order_id;klien;kg\r\n\r\nA-1;"Toko ""Maju""; Jaya";1200\r\nA-2;"baris\nbaru";5\r\n'
  const { header, rows, sep } = parseCsv(t)
  assert.equal(sep, ';')
  assert.deepEqual(header, ['order_id', 'klien', 'kg'])
  assert.deepEqual(rows[0], { line: 3, cells: ['A-1', 'Toko "Maju"; Jaya', '1200'] })
  assert.equal(rows[1].cells[1], 'baris\nbaru')
  assert.equal(rows[1].line, 4)
  assert.equal(detectSeparator('a,b;c,d'), ',')
})

test('CSV: baris "sep=;" dari Excel dihormati', () => {
  const { header, rows } = parseCsv('sep=;\nid;nama\nX;Y,Z')
  assert.deepEqual(header, ['id', 'nama'])
  assert.deepEqual(rows[0].cells, ['X', 'Y,Z'])
  assert.equal(rows[0].line, 3)
})

test('CSV: baris CONTOH- dilewati dan dihitung', () => {
  const { rows, examples } = parseCsv('order_id,kg\nCONTOH-001,5\nORD-1,7\n')
  assert.equal(examples, 1)
  assert.deepEqual(rows.map((r) => r.cells[0]), ['ORD-1'])
})

const ctx = { vehicles: VEHICLES, vendors: VENDORS, orders: genOrders(5) }
const specs = templateSpecs(ctx)

test('setiap template punya panduan lengkap untuk setiap kolom', () => {
  for (const s of Object.values(specs)) {
    assert.ok(s.title && s.file && s.where && s.intro, s.id)
    for (const c of s.columns) {
      assert.ok(NEED_LABEL[c.need], `${s.id}.${c.key} need`)
      assert.ok(c.fmt && c.desc, `${s.id}.${c.key} panduan`)
    }
    for (const r of s.rows) assert.equal(r.length, s.columns.length, `${s.id}: jumlah sel baris contoh`)
  }
})

test('template diunggah apa adanya: contoh dilewati, data saat ini diterima tanpa galat', () => {
  const csv = (k) => templateCsv(specs[k])
  // template berisi contoh saja: tidak ada yang masuk, semua terhitung sebagai contoh
  for (const k of ['order', 'lokasi', 'riwayat', 'kejadian']) {
    const p = parseCsv(csv(k))
    assert.equal(p.rows.length, 0, k); assert.equal(p.examples, specs[k].rows.length, k)
  }
  assert.equal(validateCsv(csv('order')).fatal, null)
  assert.equal(parseLocations(csv('lokasi')).fatal, null)
  assert.equal(parseHistory(csv('riwayat'), { vehicles: VEHICLES, vendors: VENDORS }).fatal, null)
  // armada dan vendor berisi data yang sedang dipakai: harus bisa diunggah ulang tanpa perubahan
  const f = parseFleet(csv('armada')), v = parseVendors(csv('vendor'))
  assert.equal(f.items.length, VEHICLES.length); assert.ok(f.rows.every((r) => r.level === 'ok'))
  assert.equal(v.items.length, VENDORS.length); assert.ok(v.rows.every((r) => r.level === 'ok'))
  const a = parseActual(csv('keputusan'), { orders: ctx.orders, vehicles: VEHICLES, vendors: VENDORS })
  assert.equal(a.rows.length, 5); assert.ok(a.rows.every((r) => r.level === 'warn'))
})

test('contoh order sah bila awalan CONTOH- dibuang (contoh mengajarkan format yang benar)', () => {
  const lokasi = templateCsv(specs.lokasi).replaceAll('CONTOH-', '')
  const loc = parseLocations(lokasi)
  assert.ok(loc.rows.every((r) => r.level === 'ok'), JSON.stringify(loc.rows))
  const order = templateCsv(specs.order).replaceAll('CONTOH-', '')
  const res = validateCsv(order, { locations: { 'TOKO-001': { code: 'TOKO-001', name: 'Toko', pos: [-6.2, 106.85] } } })
  assert.equal(res.orders.length, specs.order.rows.length, JSON.stringify(res.rows.map((r) => r.issues)))
  const ev = parseVendorEvents(templateCsv(specs.kejadian).replaceAll('CONTOH-', ''), { vendors: VENDORS, now: Date.now() })
  assert.equal(ev.counts.deliveries, 1); assert.equal(ev.counts.quotes, 1)
  const h = parseHistory(templateCsv(specs.riwayat).replaceAll('CONTOH-', ''), { vehicles: VEHICLES, vendors: VENDORS, locations: { 'TOKO-001': { code: 'TOKO-001', name: 'Toko', pos: [-6.2, 106.85] } } })
  assert.equal(h.counts.ok, 3, JSON.stringify(h.rows))
})

test('angka format Indonesia: titik ribuan, koma desimal, Rp', async () => {
  const { parseNum } = await import('../src/ingest/validate.js')
  assert.equal(parseNum('1.200'), 1200)
  assert.equal(parseNum('0,93'), 0.93)
  assert.equal(parseNum('Rp 82.000'), 82000)
  assert.equal(parseNum('1.250,5'), 1250.5)
  assert.equal(parseNum('2.5'), 2.5)
  assert.equal(parseNum('4500'), 4500)
  assert.ok(Number.isNaN(parseNum('')))
})

test('CSV yang disimpan ulang Excel berbahasa Indonesia tetap terbaca benar', () => {
  const order = validateCsv('order_id;klien;asal_hub;tujuan;kg;batas_jam;tarif_klien\nORD-1;Klien A (FMCG);Cakung;Menteng;1.200;14:00;Rp 1.250.000\n')
  assert.equal(order.orders[0].kg, 1200)
  assert.equal(order.orders[0].tariff, 1250000)
  const v = parseVendors('id;nama;tarif_dasar;per_km;per_kg;minimum;reliabilitas;maks_kg;slot;umur_tarif_hari\nV-X;Vendor X;Rp 82.000;Rp 2.500;Rp 50;Rp 140.000;0,93;6.000;8;6\n')
  assert.ok(v.rows.every((r) => r.level === 'ok'), JSON.stringify(v.rows))
  assert.deepEqual([v.items[0].base, v.items[0].reliability, v.items[0].maxKg], [82000, 0.93, 6000])
  const f = parseFleet('id;jenis;kapasitas_kg;hub;liter_per_km\nT-1;CDD;4.500;Cakung;0,2\n')
  assert.deepEqual([f.items[0].capKg, f.items[0].lPerKm], [4500, 0.2])
})
