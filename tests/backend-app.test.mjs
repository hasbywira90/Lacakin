import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../backend/src/app.js'

// server sungguhan di port acak, tanpa kunci API apa pun
async function withServer(env, fn) {
  const srv = createApp(env).listen(0, '127.0.0.1')
  await new Promise((r) => srv.once('listening', r))
  const base = `http://127.0.0.1:${srv.address().port}`
  try { await fn(base) } finally { await new Promise((r) => srv.close(r)) }
}
const post = (url, body, raw) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(body) })

test('rute tidak dikenal: 404 JSON, termasuk nama handler bawaan objek', async () => {
  await withServer({}, async (b) => {
    for (const [m, p] of [['GET', '/api/tidak-ada'], ['POST', '/api/agent/tidak-ada'], ['POST', '/api/agent/__proto__'], ['POST', '/api/agent/constructor']]) {
      const r = await fetch(b + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: m === 'POST' ? '{}' : undefined })
      assert.equal(r.status, 404, p); assert.deepEqual(await r.json(), { error: 'tidak ditemukan' })
    }
  })
})
test('tanpa kunci API: agen, lalu lintas, dan jarak jalan menjawab 503 dengan pesan jelas, tanpa angka karangan', async () => {
  await withServer({}, async (b) => {
    const a = await post(`${b}/api/agent/draft`, { vendor: 'X', ageDays: 20, route: 'A-B' })
    assert.equal(a.status, 503); assert.match((await a.json()).error, /LLM_API_KEY/)
    const t = await post(`${b}/api/traffic/flow`, { points: [[-6.2, 106.8]] })
    assert.equal(t.status, 503); assert.match((await t.json()).error, /TRAFFIC_API_KEY/)
    const r = await post(`${b}/api/route/table`, { points: [[-6.2, 106.8], [-6.3, 106.9]] })
    assert.equal(r.status, 503); assert.match((await r.json()).error, /ROUTING_URL/)
    assert.deepEqual(await (await fetch(`${b}/api/route/status`)).json(), { enabled: false })
  })
})
test('badan permintaan rusak atau terlalu besar ditolak (400 / 413)', async () => {
  await withServer({}, async (b) => {
    const bad = await post(`${b}/api/agent/draft`, null, '{rusak')
    assert.equal(bad.status, 400)
    const huge = await post(`${b}/api/agent/chat`, { messages: [{ role: 'user', text: 'x'.repeat(30000) }] })
    assert.equal(huge.status, 413); assert.deepEqual(await huge.json(), { error: 'terlalu besar' })
  })
})
test('daftar dokumen LAKA dan daftar kamera bisa dibaca tanpa kunci', async () => {
  await withServer({}, async (b) => {
    const kb = await fetch(`${b}/api/kb/list?co=a`)
    assert.equal(kb.status, 200); assert.ok(Array.isArray((await kb.json()).docs))
    const cams = await (await fetch(`${b}/api/vision/list`)).json()
    assert.ok(Array.isArray(cams.cams)); assert.ok(cams.cams.every((c) => !('hls' in c))) // URL stream tidak dibocorkan
  })
})
