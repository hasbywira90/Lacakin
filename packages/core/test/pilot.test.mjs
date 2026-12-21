import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { PILOT, cleanPilot, pilotDays, pilotEnd, pilotRecords, pilotSummary, decide, dayProgress, todayChecklist, pilotCsv } = await import('../src/pilot/pilot.js')
const { BT } = await import('../src/pilot/backtest.js')
const { parseActual, actualTemplate, compareShadow } = await import('../src/pilot/shadow.js')
const { mergeRecords, comparisonRecords } = await import('../src/pricing/savings.js')
const { genOrders, VEHICLES, VENDORS } = F
const { solve, manualPlan, PRESETS } = await import('../src/planning/solver.js')

const pilot = cleanPilot({ start: '2026-11-02', weeks: 4 }) // Senin

// catatan sintetis: n hari kerja x per order, biaya usulan = patokan x (1 - hemat)
function records({ days = 12, per = 20, saving = 0.06, withCost = 40, costBias = 0, lateRec = 0, sameEvery = 2, judge = null, sim = false } = {}) {
  const out = [], all = pilotDays(pilot)
  let k = 0
  for (const day of all.slice(0, days)) for (let i = 0; i < per; i++, k++) {
    const same = k % sameEvery === 0
    const base = 100000
    out.push({
      id: `${day}|O${i}`, day, orderId: `O${i}`, client: 'K', dest: 'D', recommendedResource: same ? 'GO-1' : 'V1', recommendedCostIdr: Math.round(base * (1 - saving)),
      baselineDecision: 'GO-1', baselineCostIdr: base, actualCostIdr: k < withCost ? Math.round(base * (1 - costBias)) : null,
      lateRecommended: k < lateRec, lateBaseline: false, frozen: true, simulated: sim, baselineSimulated: false,
      ...(judge && !same ? { feedback: judge(k) } : {}),
    })
  }
  return out
}
const today = '2026-12-31'

test('cleanPilot: tanggal wajib, lama 2–4 minggu, H4/H5 bawaan belum', () => {
  assert.equal(cleanPilot(null), null)
  assert.equal(cleanPilot({ start: 'kemarin' }), null)
  assert.deepEqual(cleanPilot({ start: '2026-11-02', weeks: 9 }), { start: '2026-11-02', weeks: 4, h4: { status: 'belum', note: '' }, h5: { status: 'belum', note: '' } })
  assert.equal(cleanPilot({ start: '2026-11-02', weeks: 2, h4: { status: 'lolos', note: 'x' } }).h4.status, 'lolos')
})

test('hari pilot: Senin–Sabtu saja, akhir periode tepat', () => {
  const days = pilotDays(pilot)
  assert.equal(days.length, 24)
  assert.ok(days.every((d) => new Date(d + 'T00:00').getDay() !== 0))
  assert.equal(pilotEnd(pilot), '2026-11-29')
})

test('hanya catatan nyata, dalam periode, dan sudah dibandingkan yang dihitung', () => {
  const rs = [
    ...records({ days: 1, per: 2 }),
    { ...records({ days: 1, per: 1 })[0], id: 'sim', simulated: true },
    { ...records({ days: 1, per: 1 })[0], id: 'luar', day: '2026-12-15' },
    { ...records({ days: 1, per: 1 })[0], id: 'tanpa', baselineCostIdr: null },
  ]
  assert.equal(pilotRecords(rs, pilot).length, 2)
  assert.equal(pilotRecords(rs, pilot, { includeSimulated: true }).length, 3)
})

test('H2: lolos >= 5% bila data cukup, model terkalibrasi, dan usulan tidak menambah telat', () => {
  const s = pilotSummary(records(), pilot, { today })
  assert.equal(s.n, 240); assert.equal(s.days.length, 12)
  assert.ok(Math.abs(s.h2.savingPct - 0.06) < 1e-9)
  assert.equal(s.h2.code, 'lolos')
  assert.equal(pilotSummary(records({ saving: 0.03 }), pilot, { today }).h2.code, 'abu-abu')
  assert.equal(pilotSummary(records({ saving: 0.01 }), pilot, { today }).h2.code, 'gagal')
})

test('H2: tidak sah bila usulan menambah telat; belum bisa dipercaya tanpa biaya aktual atau bila model meleset', () => {
  assert.equal(pilotSummary(records({ lateRec: 3 }), pilot, { today }).h2.code, 'melanggar')
  const noCost = pilotSummary(records({ withCost: BT.MIN_CALIB - 1 }), pilot, { today })
  assert.equal(noCost.h2.code, 'belum-kalibrasi'); assert.match(noCost.h2.reasons[0], /biaya aktual/)
  const off = pilotSummary(records({ costBias: 0.2 }), pilot, { today }) // tagihan 20% lebih murah dari model
  assert.equal(off.h2.code, 'belum-kalibrasi'); assert.ok(off.h2.calib.bias > BT.CALIB_MAX_BIAS)
  assert.equal(pilotSummary(records({ days: BT.MIN_DAYS - 1 }), pilot, { today }).h2.code, 'kurang-data')
})

test('H3: disetujui = sama persis atau dinilai masuk akal; order belum dinilai tidak dihitung', () => {
  // separuh sama (120); separuh berbeda: 1 dari 4 dinilai masuk akal, 3 tidak
  const s = pilotSummary(records({ judge: (k) => ({ reasonable: k % 8 === 1, reason: k % 8 === 1 ? 'info' : 'usulan' }) }), pilot, { today })
  assert.equal(s.h3.same, 120); assert.equal(s.h3.differing, 120); assert.equal(s.h3.pending, 0)
  assert.equal(s.h3.accepted, 120 + 30); assert.equal(s.h3.judged, 240)
  assert.equal(s.h3.code, 'lolos') // 62,5%
  assert.deepEqual(s.h3.reasons.map((r) => [r.id, r.n]), [['info', 30], ['usulan', 90]])
  const none = pilotSummary(records({ sameEvery: 1000 }), pilot, { today }) // hampir semua berbeda dan belum dinilai
  assert.equal(none.h3.judged, 1); assert.equal(none.h3.code, 'kurang-data'); assert.equal(none.h3.pending, 239)
  const bad = pilotSummary(records({ sameEvery: 1000, judge: () => ({ reasonable: false, reason: 'usulan' }) }), pilot, { today })
  assert.equal(bad.h3.code, 'gagal')
  assert.ok(bad.h3.judged >= PILOT.MIN_JUDGED)
})

test('aturan keputusan mengikuti tabel yang sudah ditetapkan', () => {
  assert.equal(decide({ h1: 'lolos', h2: 'lolos', h3: 'lolos', h4: 'lolos' }).id, 'lanjut')
  assert.equal(decide({ h1: 'lolos', h2: 'lolos', h3: 'lolos', h4: 'gagal' }).id, 'sumber-uang')
  assert.equal(decide({ h1: 'lolos', h2: 'lolos', h3: 'gagal', h4: 'belum' }).id, 'proses')
  assert.equal(decide({ h1: 'lolos', h2: 'gagal', h3: 'lolos', h4: 'lolos' }).id, 'produk')
  assert.equal(decide({ h1: 'lolos', h2: 'melanggar', h3: 'lolos', h4: 'lolos' }).id, 'produk')
  assert.equal(decide({ h1: 'gagal', h2: 'kurang-data', h3: 'kurang-data', h4: 'belum' }).id, 'produk')
  const wait = decide({ h1: 'lolos', h2: 'lolos', h3: 'lolos', h4: 'belum' })
  assert.equal(wait.id, 'belum'); assert.match(wait.when, /H4/)
})

test('H1 gagal bila periode selesai tanpa cukup hari data; selama berjalan statusnya berjalan', () => {
  const rs = records({ days: 3 })
  assert.equal(pilotSummary(rs, pilot, { today: '2026-11-10' }).h1.code, 'berjalan')
  const end = pilotSummary(rs, pilot, { today: '2026-12-01' })
  assert.equal(end.h1.code, 'gagal'); assert.equal(end.outcome.id, 'produk')
})

test('progres per hari: lengkap, sebagian, tanpa data, nanti', () => {
  const rs = records({ days: 3, per: 2, withCost: 3, judge: () => ({ reasonable: true, reason: 'info' }) })
  rs.push({ ...rs[5], id: '2026-11-04|X', orderId: 'X', feedback: undefined, recommendedResource: 'V9' }) // hari ke-3: satu order berbeda belum dinilai
  const p = dayProgress(rs, pilot, { today: '2026-11-06' })
  assert.deepEqual(p.slice(0, 6).map((d) => d.status), ['lengkap', 'sebagian', 'sebagian', 'kosong', 'hari-ini', 'nanti'])
})

test('langkah harian: order unggahan, usulan beku, keputusan nyata, biaya, alasan', () => {
  const day = '2026-11-02', rs = records({ days: 1, per: 2, withCost: 2, judge: () => ({ reasonable: false, reason: 'tarif' }) })
  const st = todayChecklist({ day, source: { kind: 'unggahan', name: 'order.csv', validation: { fatal: null } }, proposal: { day, scenario: 'Seimbang', at: Date.now() }, actual: { day, assign: { O0: 'GO-1', O1: 'GO-1' }, simulated: false }, records: rs })
  assert.deepEqual(st.map((x) => x.done), [true, true, true, true, true])
  const empty = todayChecklist({ day, source: { kind: 'contoh' }, proposal: { day: '2026-11-01' }, actual: { day, assign: {}, simulated: true }, records: [] })
  assert.deepEqual(empty.map((x) => x.done), [false, false, false, false, false])
  // keputusan nyata sudah tercatat, lalu contoh simulasi diisi: langkahnya tetap selesai
  assert.equal(todayChecklist({ day, source: null, proposal: null, actual: { day, assign: {}, simulated: true }, records: rs })[2].done, true)
})

test('CSV keputusan nyata: biaya_aktual opsional, salah format dilewati dengan peringatan', () => {
  const orders = genOrders(4, 11)
  assert.match(actualTemplate(orders), /^order_id,pelaksana,biaya_aktual\n/)
  const v = VENDORS[0]
  const csv = `order_id,pelaksana,biaya_aktual\n${orders[0].id},${VEHICLES[0].id},"Rp 450.000"\n${orders[1].id},${v.id},abc\n${orders[2].id},${v.id},`
  const r = parseActual(csv, { orders, vehicles: VEHICLES, vendors: VENDORS })
  assert.deepEqual(r.costs, { [orders[0].id]: 450000 })
  assert.equal(Object.keys(r.assign).length, 3)
  assert.equal(r.rows[1].level, 'warn'); assert.match(r.rows[1].issue, /biaya_aktual/)
  assert.deepEqual(parseActual(`order_id,pelaksana\n${orders[0].id},${v.id}`, { orders, vehicles: VEHICLES, vendors: VENDORS }).costs, {})
})

test('perbandingan: order tanpa usulan beku dilewati; catatan membawa biaya aktual, telat, dan tanda beku', () => {
  const orders = genOrders(12, 5), ctx = { orders, vehicles: VEHICLES, vendors: VENDORS }
  const plan = solve(ctx, PRESETS.biaya), manual = manualPlan(ctx)
  const frozen = { ...plan.assign }; delete frozen[orders[0].id] // order ditambahkan setelah usulan dibekukan
  const cmp = compareShadow({ orders, fleet: VEHICLES, vendors: VENDORS }, frozen, manual.assign)
  assert.equal(cmp.n, orders.length - 1)
  const recs = comparisonRecords(cmp, { day: '2026-11-02', scenario: 'Biaya', who: 'D', at: 1, approved: true, mode: 'shadow' }, false, { actualCosts: { [orders[1].id]: 123000 }, frozen: true })
  const r1 = recs.find((r) => r.orderId === orders[1].id)
  assert.equal(r1.actualCostIdr, 123000); assert.equal(r1.frozen, true); assert.equal(typeof r1.lateRecommended, 'boolean')
  assert.equal(recs.find((r) => r.orderId === orders[2].id).actualCostIdr, null)
})

test('penggabungan: penilaian dan biaya aktual bertahan untuk pasangan yang sama, penilaian dibuang bila keputusan berubah', () => {
  const old = { id: 'd|O', day: 'd', orderId: 'O', chosenAt: 1, recommendedResource: 'V1', baselineDecision: 'GO-1', baselineCostIdr: 100, actualCostIdr: 90, feedback: { reasonable: true, reason: 'info' } }
  const again = mergeRecords([old], [{ ...old, chosenAt: 2, actualCostIdr: null, feedback: undefined }])[0]
  assert.equal(again.actualCostIdr, 90)
  const reup = mergeRecords([old], [{ id: 'd|O', day: 'd', orderId: 'O', chosenAt: 3, recommendedResource: 'V1', baselineDecision: 'GO-1', baselineCostIdr: 100, actualCostIdr: null }])[0]
  assert.deepEqual(reup.feedback, { reasonable: true, reason: 'info' }); assert.equal(reup.actualCostIdr, 90)
  const changed = mergeRecords([old], [{ id: 'd|O', day: 'd', orderId: 'O', chosenAt: 4, recommendedResource: 'V1', baselineDecision: 'V2', baselineCostIdr: 120, actualCostIdr: null }])[0]
  assert.equal(changed.feedback, undefined); assert.equal(changed.actualCostIdr, null)
  // contoh simulasi untuk order yang sama tidak menghapus bukti nyata
  const sim = mergeRecords([old], [{ id: 'd|O', day: 'd', orderId: 'O', chosenAt: 5, recommendedResource: 'V1', baselineDecision: 'V3', baselineCostIdr: 1, baselineSimulated: true }])[0]
  assert.equal(sim.baselineDecision, 'GO-1'); assert.equal(sim.baselineCostIdr, 100); assert.deepEqual(sim.feedback, old.feedback); assert.equal(sim.baselineSimulated, undefined)
})

test('laporan CSV pilot memuat per order dan ringkasan putusan', () => {
  const s = pilotSummary(records({ judge: () => ({ reasonable: false, reason: 'relasi', note: 'jatah vendor' }) }), pilot, { today })
  const csv = pilotCsv(s)
  assert.match(csv, /masuk_akal,alasan,catatan/)
  assert.match(csv, /Kebiasaan atau hubungan dengan vendor\/driver,jatah vendor/)
  assert.match(csv, /aturan_keputusan,/)
})
