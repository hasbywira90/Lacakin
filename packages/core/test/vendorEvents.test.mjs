import test from 'node:test'
import assert from 'node:assert/strict'
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = store(); globalThis.localStorage = store(); globalThis.location = { search: '' }; globalThis.window = globalThis

const F = (await import('./fixtures/load.mjs')).useCompany('a')
const SAMPLE = await import('./fixtures/sample.js')

const { parseWhen, parseVendorEvents, mergeEvents, pickReal, eventsTemplate, eventCounts } = await import('../src/pricing/vendorEvents.js')
const { scoreAll, relFracMap, MIN_DELIVERIES } = await import('../src/pricing/vendorScore.js')
const vendors = [{ id: 'V-NUSA', name: 'Vendor Nusa Trans' }, { id: 'V-JAYA', name: 'Vendor Jaya Lintas' }]
const now = new Date(2026, 11, 10, 12, 0).getTime()

test('waktu: dua format tanggal, kosong = null, salah atau tanggal mustahil = NaN', () => {
  assert.equal(parseWhen('2026-12-01 14:30'), new Date(2026, 11, 1, 14, 30).getTime())
  assert.equal(parseWhen('01/12/2026 14.30'), new Date(2026, 11, 1, 14, 30).getTime())
  assert.equal(parseWhen(''), null)
  assert.ok(Number.isNaN(parseWhen('kemarin'))); assert.ok(Number.isNaN(parseWhen('2026-02-30 10:00'))); assert.ok(Number.isNaN(parseWhen('2026-12-01 25:00')))
})

test('CSV kejadian vendor: kode atau nama vendor, pengiriman dan tarif dipisah, baris salah ditolak dengan alasan', () => {
  const csv = [
    'vendor,order_id,janji_tiba,tiba,minta_tarif,balas_tarif',
    'V-NUSA,ORD-1,2026-12-01 14:00,2026-12-01 13:40,,',
    'Nusa Trans,ORD-2,2026-12-02 10:00,,2026-11-30 09:00,2026-11-30 09:20', // belum tiba + permintaan tarif
    '"Vendor Jaya Lintas",,,,2026-12-03 08:00,',
    'V-ENTAH,ORD-3,2026-12-01 10:00,2026-12-01 10:30,,',
    'V-NUSA,ORD-4,besok,,,',
    'V-NUSA,ORD-5,,2026-12-01 10:00,,',
    'V-NUSA,,,,2026-12-03 10:00,2026-12-03 09:00',
    'V-NUSA,ORD-6,2026-12-20 10:00,,,', // masa depan
  ].join('\n')
  const r = parseVendorEvents(csv, { vendors, now })
  assert.equal(r.fatal, null)
  assert.deepEqual(r.counts, { deliveries: 2, quotes: 2 })
  assert.ok(r.events.every((e) => e.simulated === false))
  assert.equal(r.events.find((e) => e.orderId === 'ORD-2' && e.promisedAt).deliveredAt, null)
  assert.deepEqual(r.rows.map((x) => x.level), ['ok', 'warn', 'ok', 'error', 'error', 'error', 'error', 'error'])
  assert.match(r.rows[3].issue, /tidak dikenal/); assert.match(r.rows[4].issue, /bukan waktu/); assert.match(r.rows[6].issue, /lebih awal/); assert.match(r.rows[7].issue, /masa depan/)
  // unggah ulang berkas yang sama tidak menggandakan
  assert.equal(mergeEvents(r.events, parseVendorEvents(csv, { vendors, now }).events).length, r.events.length)
  assert.match(parseVendorEvents('order_id\nX', { vendors, now }).fatal, /vendor/)
  assert.match(eventsTemplate(vendors), /^vendor,order_id,janji_tiba,tiba,minta_tarif,balas_tarif\nV-NUSA,/)
})

test('data nyata menggantikan contoh simulasi; solver hanya memakai skor dari data nyata', () => {
  const sim = SAMPLE.seedEvents(vendors, now)
  const simScores = scoreAll(vendors, sim, [])
  assert.equal(simScores['V-NUSA'].simulated, true); assert.ok(simScores['V-NUSA'].score != null)
  assert.deepEqual(relFracMap(simScores), {}) // skor simulasi tidak memengaruhi usulan

  const real = Array.from({ length: MIN_DELIVERIES }, (_, k) => ({ id: `r${k}`, vendorId: 'V-JAYA', orderId: `O${k}`, promisedAt: now - k * 1e7, deliveredAt: now - k * 1e7 + (k === 0 ? 3600000 : -60000), quoteRequestedAt: null, quoteRepliedAt: null, simulated: false }))
  const mixed = scoreAll(vendors, [...sim, ...real], [])
  assert.equal(mixed['V-JAYA'].simulated, false); assert.equal(mixed['V-JAYA'].deliveries, MIN_DELIVERIES); assert.equal(mixed['V-JAYA'].comp.ontime.value, 80)
  assert.equal(mixed['V-NUSA'].score, null) // riwayat contoh vendor lain diabaikan begitu ada data nyata
  assert.deepEqual(Object.keys(relFracMap(mixed)), ['V-JAYA'])
  assert.deepEqual(eventCounts([...sim, ...real]), { real: MIN_DELIVERIES, simulated: sim.length })
  assert.equal(pickReal([]).simulated, false)
  // tarif contoh (simulasi) tidak ikut menilai vendor yang skornya dari data nyata
  const simQuotes = [1, 2, 3].map((k) => ({ id: `q${k}`, vendorId: 'V-JAYA', priceIdr: 100 * k, quotedAt: k, simulated: true }))
  const withQ = scoreAll(vendors, real, simQuotes)
  assert.equal(withQ['V-JAYA'].comp.stability, null); assert.equal(withQ['V-JAYA'].simulated, false)
  assert.ok(scoreAll(vendors, sim, simQuotes)['V-JAYA'].comp.stability) // demo penuh simulasi tetap lengkap
})
