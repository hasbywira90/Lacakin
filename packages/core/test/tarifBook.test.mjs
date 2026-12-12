import test from 'node:test'
import assert from 'node:assert/strict'
import { refPrice, median, assess, latestFlags, seedQuotes, makeQuote, MIN_HISTORY, DEFAULT_THRESHOLD } from '../src/pricing/tarifBook.js'

const rates = { base: 100000, perKm: 2000, perKg: 50, min: 150000 }
const q = (vendorId, price, at = 1) => ({ id: `${vendorId}-${price}-${at}`, vendorId, priceIdr: price, quotedAt: at })

test('harga acuan = maks(minimum, dasar + per km x 30 + per kg x 1000)', () => {
  assert.equal(refPrice(rates), 100000 + 60000 + 50000)
  assert.equal(refPrice({ ...rates, min: 500000 }), 500000)
})
test('median ganjil, genap, dan kosong', () => {
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(median([]), null)
})
test('riwayat kurang dari 3 catatan: tidak ada peringatan', () => {
  const a = assess([q('v', 100), q('v', 100)], 'v', 999)
  assert.equal(a.status, 'nohistory'); assert.equal(a.n, 2)
})
test('ambang 15%: tepat di ambang wajar, di atasnya diperingatkan', () => {
  const h = [q('v', 100, 1), q('v', 100, 2), q('v', 100, 3)]
  assert.equal(assess(h, 'v', 115).status, 'ok')
  assert.equal(assess(h, 'v', 116).status, 'high')
  assert.equal(assess(h, 'v', 116, 0.2).status, 'ok')
  assert.equal(assess(h, 'v', 50).status, 'ok') // lebih murah bukan peringatan
})
test('riwayat vendor lain tidak ikut dihitung', () => {
  const h = [q('x', 100), q('x', 100), q('x', 100)]
  assert.equal(assess(h, 'v', 500).status, 'nohistory')
})
test('latestFlags menilai catatan terbaru terhadap catatan sebelumnya', () => {
  const f = latestFlags([q('v', 100, 1), q('v', 100, 2), q('v', 100, 3), q('v', 140, 4)], DEFAULT_THRESHOLD)
  assert.equal(f.v.status, 'high'); assert.equal(f.v.latest.priceIdr, 140)
})
test('makeQuote menyimpan sumber dan harga acuan', () => {
  const x = makeQuote({ vendorId: 'v', rates, source: 'agent_reply', quotedAt: 5 })
  assert.equal(x.priceIdr, 210000); assert.equal(x.source, 'agent_reply'); assert.equal(x.origin, null)
})
test('riwayat contoh: cukup catatan, dan vendor ke-2 memicu peringatan', () => {
  const vs = [0, 1, 2].map((i) => ({ id: `V${i}`, ...rates, rateAgeDays: 10 }))
  const qs = seedQuotes(vs, 1e12)
  for (const v of vs) assert.ok(qs.filter((x) => x.vendorId === v.id).length > MIN_HISTORY)
  const f = latestFlags(qs)
  assert.equal(f.V0.status, 'ok'); assert.equal(f.V1.status, 'high'); assert.equal(f.V2.status, 'ok')
})
test('penyimpanan terpisah per perusahaan', async () => {
  const mem = {}
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v } }
  globalThis.sessionStorage = { getItem: () => 'b', setItem() {} }
  globalThis.window = { dispatchEvent() {}, addEventListener() {} }
  const { persist } = await import('../src/store/store.js')
  persist.set('quotes', [1])
  assert.ok('lacakin.b.quotes' in mem); assert.ok(!('lacakin.a.quotes' in mem))
})
