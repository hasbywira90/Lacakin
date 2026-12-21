import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { legKm, replay } = await import('../src/planning/solver.js')
const { HUBS } = await import('../src/data/data.js')
const { VEHICLES, VENDORS } = F
const { parseHistory, parseDay, backtestDay, summarizeBacktest, backtestCsv, historyTemplate, BT } = await import('../src/pilot/backtest.js')
const { roadKmFn, routePoints, pointKey } = await import('../src/planning/roads.js')

const env = { vehicles: VEHICLES, vendors: VENDORS }

// ---------- roads (core) ----------
test('roads: km(a, b) memakai matriks; pasangan di luar matriks memakai garis lurus x 1,3 dan dihitung', () => {
  const a = [-6.2, 106.8], b = [-6.3, 106.9], c = [-6.25, 106.7]
  const km = roadKmFn([a, b], [[0, 17.5], [18.2, 0]])
  assert.equal(km(a, b), 17.5)
  assert.equal(km([...b], a), 18.2) // dicocokkan lewat nilai, bukan objek yang sama
  assert.equal(km(a, c), legKm(a, c))
  assert.deepEqual(km.stats, { road: 2, estimated: 1 })
  const pts = routePoints([{ hub: 'cakung', dest: 'Menteng', pos: [-6.19, 106.83] }, { pos: [-6.19, 106.83] }])
  assert.equal(pts.length, HUBS.length + 1)
  assert.equal(pointKey([-6.123456, 106.1]), '-6.12346,106.10000')
})

// ---------- backtest (core) ----------
test('backtest: tanggal sah dan tidak sah', () => {
  assert.equal(parseDay('2026-11-02'), '2026-11-02')
  assert.equal(parseDay('2/11/2026'), '2026-11-02')
  assert.equal(parseDay('2026-02-30'), null)
  assert.equal(parseDay('besok'), null)
})

test('backtest: parseHistory memeriksa kolom, tanggal, pelaksana, biaya, dan duplikat per hari', () => {
  assert.match(parseHistory('order_id,klien\nA,B', env).fatal, /tanggal/)
  const tpl = parseHistory(historyTemplate(), { ...env, locations: { 'TOKO-001': { code: 'TOKO-001', name: 'Toko', pos: [-6.2, 106.85] } } })
  assert.equal(tpl.fatal, null)
  assert.equal(tpl.counts.ok, 3)
  assert.equal(tpl.days['2026-11-02'].length, 3)
  assert.equal(tpl.days['2026-11-02'][1].actualCost, 1850000)
  assert.equal(tpl.days['2026-11-02'][1].actual, 'V-JAYA')  // nama vendor dikenali
  assert.equal(tpl.days['2026-11-02'][2].actual, 'V-NUSA')

  const head = 'tanggal,order_id,klien,asal_hub,tujuan,kg,batas_jam,pelaksana,biaya_aktual'
  const r = parseHistory([head,
    '2026-11-02,X1,Klien A (FMCG),Cakung,Menteng,500,14:00,GO-CDD-01,',
    '2026-11-02,X1,Klien A (FMCG),Cakung,Menteng,500,14:00,GO-CDD-01,',  // duplikat di hari yang sama
    '2026-11-03,X1,Klien A (FMCG),Cakung,Menteng,500,14:00,GO-CDD-01,',  // id sama di hari lain: boleh
    '2026-13-01,X2,Klien A (FMCG),Cakung,Menteng,500,14:00,GO-CDD-01,',  // tanggal rusak
    '2026-11-03,X3,Klien A (FMCG),Cakung,Menteng,500,14:00,Truk Hantu,',  // pelaksana tak dikenal
    '2026-11-03,X4,Klien A (FMCG),Cakung,Menteng,500,14:00,,',           // tanpa pelaksana: peringatan, tidak dibandingkan
    '2026-11-03,X5,Klien A (FMCG),Cakung,Menteng,500,14:00,GO-CDD-01,abc', // biaya rusak: peringatan
  ].join('\n'), env)
  assert.deepEqual(r.counts, { rows: 7, ok: 4, error: 3, noExecutor: 1, withCost: 0 })
  assert.equal(Object.keys(r.days).sort().join(), '2026-11-02,2026-11-03')
  assert.equal(r.rows.find((x) => x.id === 'X5').level, 'warn')
})

test('backtest: usulan tidak pernah lebih buruk dari keputusan nyata menurut model; ringkasan dan putusan', () => {
  const csv = SAMPLE.sampleHistoryCsv({ ...env, genOrders: F.genOrders, days: 12, perDay: 20, now: Date.UTC(2026, 10, 30) })
  assert.match(csv.split('\n')[1], /^\d{4}-\d{2}-\d{2},/)
  const h = parseHistory(csv, env)
  assert.equal(h.fatal, null)
  assert.equal(h.counts.error, 0)
  assert.equal(Object.keys(h.days).length, 12)
  const days = Object.keys(h.days).sort().map((d) => backtestDay(d, h.days[d], env))
  for (const d of days) {
    assert.equal(d.act.cost, replay({ orders: h.days[d.day].map((x) => x.order), ...env }, Object.fromEntries(h.days[d.day].map((x) => [x.order.id, x.actual]))).totals.cost)
    assert.equal(d.rows.length, d.n)
  }
  const s = summarizeBacktest(days)
  assert.equal(s.n, 240)
  assert.ok(s.prop.cost <= s.act.cost + 1)
  assert.ok(s.calib.n > 0 && s.calib.bias != null)
  assert.ok(['lolos', 'abu-abu', 'gagal', 'melanggar', 'belum-kalibrasi'].includes(s.verdict.code))
  assert.ok(backtestCsv(days).split('\r\n').length === 241)
})

test('backtest: putusan mengikuti ambang (kurang data, kalibrasi, lolos/gagal, melanggar)', () => {
  const day = (n, actCost, propCost, extra = {}) => ({
    n, act: { cost: actCost, pen: 0, late: 0, violations: 0, nVendor: 0, emptyKm: 0, km: 0 },
    prop: { cost: propCost, pen: 0, late: 0, violations: 0, nVendor: 0, emptyKm: 0, km: 0, ...extra },
    rows: Array.from({ length: n }, () => ({ same: false, actualOwn: false, modelActual: actCost / n, modelProposed: propCost / n, actualCost: actCost / n })),
  })
  const many = (propCost, extra) => Array.from({ length: BT.MIN_DAYS }, () => day(20, 1000, propCost, extra))
  assert.equal(summarizeBacktest([day(5, 1000, 900)]).verdict.code, 'kurang-data')
  assert.equal(summarizeBacktest(many(900)).verdict.code, 'lolos')
  assert.equal(summarizeBacktest(many(970)).verdict.code, 'abu-abu')
  assert.equal(summarizeBacktest(many(990)).verdict.code, 'gagal')
  assert.equal(summarizeBacktest(many(900, { late: 3 })).verdict.code, 'melanggar')
  assert.equal(summarizeBacktest(many(900, { violations: 1 })).verdict.code, 'melanggar')
  // pelanggaran yang juga terjadi pada keputusan nyata (order mustahil) tidak membatalkan putusan
  assert.equal(summarizeBacktest(many(900, { violations: 1 }).map((d) => ({ ...d, act: { ...d.act, violations: 1 } }))).verdict.code, 'lolos')
  const off = many(900).map((d) => ({ ...d, rows: d.rows.map((r) => ({ ...r, actualCost: r.modelActual * 1.5 })) }))
  assert.equal(summarizeBacktest(off).verdict.code, 'belum-kalibrasi')
  const none = many(900).map((d) => ({ ...d, rows: d.rows.map((r) => ({ ...r, actualCost: null })) }))
  assert.equal(summarizeBacktest(none).verdict.code, 'belum-kalibrasi')
})
