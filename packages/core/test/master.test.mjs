// Data induk lewat unggahan: hub, klien, asumsi operasional, dan aplikasi yang mulai kosong.
import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }

// lewat namespace: destructuring menyalin nilai saat impor, padahal setMaster mengganti isinya
const D = await import('../src/data/data.js')
const { setMaster, DEFAULT_CENTER } = D
const { parseHubs, parseClients, clientMap } = await import('../src/ingest/master.js')
const { validateCsv } = await import('../src/ingest/validate.js')
const { K, OPS_DEFAULTS, cleanOps, setOperational, solve, PRESETS } = await import('../src/planning/solver.js')

const HUB_CSV = 'kode,nama,nama_pendek,lat,lng\nCMH,Hub Cimahi,Cimahi,-6.8722,107.542\nGDB,Hub Gedebage,,"-6,9418","107,6983"'

test('aplikasi tanpa data induk: tidak ada hub, klien, atau lokasi bawaan', () => {
  setMaster({ hubs: [], clients: {}, locations: {} })
  assert.equal(D.HUBS.length, 0); assert.deepEqual(D.ZONES, {}); assert.deepEqual(D.CLIENTS, {})
  assert.deepEqual(D.COMPANY.center, DEFAULT_CENTER)
  const v = validateCsv('order_id,klien,asal_hub,tujuan,tujuan_lat,tujuan_lng,kg,batas_jam\nO1,PT A,Cimahi,Toko,-6.9,107.6,100,14:00')
  assert.equal(v.orders.length, 0, 'order tidak bisa diterima sebelum ada hub')
  const r = solve({ orders: [], vehicles: [], vendors: [] }, PRESETS.seimbang)
  assert.equal(r.routes.length, 0); assert.equal(Object.keys(r.assign).length, 0)
})

test('parseHubs: koordinat bertitik desimal tidak dibaca sebagai ribuan', () => {
  const r = parseHubs(HUB_CSV)
  assert.equal(r.fatal, null)
  assert.deepEqual(r.items.map((h) => h.id), ['cmh', 'gdb'])
  assert.deepEqual(r.items[0].pos, [-6.8722, 107.542]) // regresi: 107.542 sempat terbaca 107542
  assert.deepEqual(r.items[1].pos, [-6.9418, 107.6983]) // koma desimal juga diterima
  assert.equal(r.items[1].short, 'Gedebage') // nama pendek kosong: dari nama tanpa "Hub"
  assert.equal(r.rows[1].level, 'warn')
})

test('parseHubs menolak kode ganda dan koordinat di luar Indonesia', () => {
  const r = parseHubs('kode,nama,nama_pendek,lat,lng\nA,Hub A,A,-6.2,106.8\nA,Hub B,B,-6.3,106.9\nC,Hub C,C,106.8,-6.2')
  assert.equal(r.items.length, 1)
  assert.match(r.rows[1].issues.join(), /duplikat/)
  assert.match(r.rows[2].issues.join(), /di luar Indonesia/)
})

test('hub unggahan dikenali di order lewat kode, nama pendek, atau nama', () => {
  const hubs = parseHubs(HUB_CSV).items
  setMaster({ hubs, clients: clientMap(parseClients('nama,penalti_per_jam\nPT Maju,"Rp 250.000"').items), locations: {} })
  assert.equal(D.CLIENTS['PT Maju'], 250000)
  assert.equal(D.COMPANY.provinces[0]?.name, 'Jawa Barat')
  const v = validateCsv('order_id,klien,asal_hub,tujuan,tujuan_lat,tujuan_lng,kg,batas_jam\nO1,PT Maju,CMH,Toko A,-6.9,107.6,100,14:00\nO2,PT Maju,gedebage,Toko B,-6.95,107.65,100,15:00\nO3,PT Lain,Hub Cimahi,Toko C,-6.88,107.55,100,16:00')
  assert.deepEqual(v.orders.map((o) => o.hub), ['cmh', 'gdb', 'cmh'])
  assert.equal(v.rows[2].level, 'warn', 'klien tanpa data memakai penalti bawaan dan ditandai')
})

test('asumsi operasional: nilai di luar batas dibatasi, kosong kembali ke bawaan', () => {
  const c = cleanOps({ speedKmh: 500, serviceH: 0.5, junk: 1 })
  assert.ok(c.speedKmh < 500)
  assert.equal(c.serviceH, 0.5)
  assert.equal('junk' in c, false)
  setOperational({ speedKmh: 30 }); assert.equal(K.speedKmh, 30)
  setOperational(null); assert.equal(K.speedKmh, OPS_DEFAULTS.speedKmh)
})

test('order dan kendaraan dengan hub atau tujuan di luar data induk disisihkan, solver tetap jalan', async () => {
  const { plannable } = await import('../src/planning/solver.js')
  setMaster({ hubs: parseHubs(HUB_CSV).items, locations: {} })
  const orders = [
    { id: 'A', hub: 'cmh', client: 'X', pos: [-6.9, 107.6], kg: 100, deadline: 14 },
    { id: 'B', hub: 'cengkareng', client: 'X', pos: [-6.1, 106.7], kg: 100, deadline: 14 }, // hub lama
    { id: 'C', hub: 'gdb', client: 'X', dest: 'Tempat lama', kg: 100, deadline: 14 }, // tujuan tanpa koordinat
  ]
  const vehicles = [{ id: 'V1', type: 'CDE', capKg: 2000, hub: 'cmh', lPerKm: 0.14 }, { id: 'V2', type: 'CDE', capKg: 2000, hub: 'cikarang', lPerKm: 0.14 }]
  const f = plannable({ orders, vehicles })
  assert.deepEqual(f.orders.map((o) => o.id), ['A'])
  assert.deepEqual(f.skipped, { orders: ['B', 'C'], vehicles: ['V2'] })
  const r = solve({ orders: f.orders, vehicles: f.vehicles, vendors: [] }, PRESETS.seimbang)
  assert.ok('A' in r.assign) // hanya order yang lolos ikut dihitung
  assert.equal('B' in r.assign, false)
})

test('kendaraan simulasi menyusuri bentuk jalan bila tersedia', async () => {
  const { buildTrack, trackAt } = await import('../src/planning/tracking.js')
  const hub = [-6.9, 107.5], dest = [-6.9, 107.6]
  const route = { kind: 'own', id: 'V1', seq: [{ id: 'A', dest: 'Toko', kg: 10, deadline: 17 }], path: [hub, dest, hub] }
  const bend = [-6.95, 107.55] // jalan berbelok lewat selatan
  const lineOf = (a, b) => (a === hub ? [hub, bend, dest] : null) // pulang tanpa bentuk jalan: garis lurus
  const tr = buildTrack(route, {}, 'V1', lineOf)
  assert.equal(tr.onRoad, true)
  assert.deepEqual(tr.path.slice(0, 3), [hub, bend, dest])
  const go = tr.actual.segs[0], mid = trackAt(tr, (go.t0 + go.t1) / 2)
  assert.ok(Math.abs(mid.pos[0] - bend[0]) < 0.001 && Math.abs(mid.pos[1] - bend[1]) < 0.001, 'di tengah waktu, kendaraan ada di belokan jalan')
  assert.ok(mid.trail.some((p) => p === hub))
  const straight = buildTrack(route, {}, 'V1')
  assert.ok(Math.abs(trackAt(straight, (go.t0 + go.t1) / 2).pos[0] - -6.9) < 1e-9, 'tanpa bentuk jalan: tetap garis lurus')
})
