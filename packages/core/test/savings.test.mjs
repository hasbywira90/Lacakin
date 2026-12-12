import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, buckets, mergeRecords, weekKey, monthKey, recordId } from '../src/pricing/savings.js'

const r = (day, orderId, rec, bas, approved = true) => ({ id: recordId(day, orderId), day, orderId, recommendedCostIdr: rec, baselineCostIdr: bas, approved, chosenAt: 1, recommendedScenario: 'Seimbang' })

test('penghematan hanya dari order yang punya patokan', () => {
  const s = summarize([r('2026-03-02', 'A', 80, 100), r('2026-03-02', 'B', 50, null), r('2026-03-02', 'C', 120, 100)])
  assert.equal(s.compared, 2); assert.equal(s.noBaseline, 1); assert.equal(s.saving, -0 + (100 - 80) + (100 - 120)); assert.equal(s.baselineTotal, 200)
})
test('tanpa patokan sama sekali: penghematan nol dan semua dihitung tanpa patokan', () => {
  const s = summarize([r('2026-03-02', 'A', 80, null)])
  assert.equal(s.compared, 0); assert.equal(s.saving, 0); assert.equal(s.noBaseline, 1); assert.equal(s.top.length, 0)
})
test('kosong: persentase disetujui tidak dihitung', () => {
  const s = summarize([]); assert.equal(s.approvedPct, null); assert.equal(s.total, 0)
})
test('persentase rekomendasi yang disetujui', () => {
  assert.equal(summarize([r('2026-03-02', 'A', 1, 2, true), r('2026-03-02', 'B', 1, 2, false), r('2026-03-02', 'C', 1, 2, true), r('2026-03-02', 'D', 1, 2, true)]).approvedPct, 0.75)
})
test('order dengan selisih terbesar diurutkan menurut nilai mutlak', () => {
  const s = summarize([r('2026-03-02', 'A', 90, 100), r('2026-03-02', 'B', 150, 100), r('2026-03-02', 'C', 70, 100)])
  assert.deepEqual(s.top.map((x) => x.orderId), ['B', 'C', 'A'])
})
test('kunci minggu (Senin) dan bulan', () => {
  assert.equal(weekKey('2026-03-04'), '2026-03-02'); assert.equal(weekKey('2026-03-08'), '2026-03-02'); assert.equal(weekKey('2026-03-09'), '2026-03-09')
  assert.equal(monthKey('2026-03-31'), '2026-03')
})
test('pengelompokan mingguan dan bulanan', () => {
  const rs = [r('2026-03-02', 'A', 1, 2), r('2026-03-09', 'B', 1, 2), r('2026-04-01', 'C', 1, 2)]
  assert.equal(buckets(rs, 'week').length, 3); assert.equal(buckets(rs, 'month').length, 2); assert.equal(buckets(rs, 'month')[0].key, '2026-04')
})
test('catatan baru tanpa patokan tidak menghapus patokan lama', () => {
  const old = [{ ...r('2026-03-02', 'A', 80, 100), baselineDecision: 'GO-1' }]
  const m = mergeRecords(old, [{ ...r('2026-03-02', 'A', 85, null), baselineDecision: null }])
  assert.equal(m.length, 1); assert.equal(m[0].baselineCostIdr, 100); assert.equal(m[0].baselineDecision, 'GO-1'); assert.equal(m[0].recommendedCostIdr, 85)
})
