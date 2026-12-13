// Uji API terhadap PostgreSQL sungguhan. Butuh TEST_DATABASE_URL (mis. dari `npm run db:start`); tanpa itu
// seluruh berkas dilewati. PERINGATAN: skema public di database uji DIHAPUS dan dibuat ulang setiap kali tes jalan.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadEnv } from '../src/config/env.js'

const URL_ = loadEnv().TEST_DATABASE_URL
const skip = URL_ ? false : 'TEST_DATABASE_URL belum diisi (jalankan npm run db:start, lalu isi di apps/api/.env atau lingkungan)'

let db, base, srv, createApp, hashPassword, resetLimiter
const PW = { a: 'kata-sandi-uji-a-123', b: 'kata-sandi-uji-b-123' }

test.before(async () => {
  if (skip) return
  ;({ createApp } = await import('../src/app.js'))
  const auth = await import('../src/modules/auth/auth.service.js'); hashPassword = auth.hashPassword; resetLimiter = auth._resetLimiter
  const { createPool, migrate } = await import('../src/db/index.js')
  db = createPool({ DATABASE_URL: URL_ })
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await migrate(db)
  await db.query(`INSERT INTO company (id, name) VALUES ('a', 'Perusahaan A'), ('b', 'Perusahaan B')`)
  for (const co of ['a', 'b']) {
    await db.query(`INSERT INTO app_user (company_id, username, name, role, password_hash) VALUES ($1, $2, $3, 'dispatcher', $4)`,
      [co, `disp-${co}`, `Dispatcher ${co.toUpperCase()}`, await hashPassword(PW[co])])
  }
  srv = createApp({}, { db }).listen(0, '127.0.0.1') // tanpa kunci API apa pun
  await new Promise((r) => srv.once('listening', r))
  base = `http://127.0.0.1:${srv.address().port}`
})
test.after(async () => { if (srv) await new Promise((r) => srv.close(r)); if (db) await db.end() })

const req = (path, { method = 'GET', body, raw, cookie, origin } = {}) => fetch(base + path, {
  method, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  headers: { ...(body !== undefined || raw ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) },
})
async function login(co) {
  const r = await req('/api/auth/login', { method: 'POST', body: { username: `disp-${co}`, password: PW[co] } })
  assert.equal(r.status, 200)
  return r.headers.get('set-cookie').split(';')[0]
}

test('tanpa sesi: hanya /api/health dan login yang terbuka', { skip }, async () => {
  assert.equal((await req('/api/health')).status, 200)
  for (const p of ['/api/state?day=2026-12-01', '/api/kb/list', '/api/vision/list', '/api/auth/me', '/api/route/status']) {
    const r = await req(p); assert.equal(r.status, 401, p); assert.match((await r.json()).error, /login/i)
  }
  assert.equal((await req('/api/agent/draft', { method: 'POST', body: {} })).status, 401)
})

test('login: kata sandi salah 401, benar memberi cookie httpOnly SameSite=Strict; batas percobaan 429', { skip }, async () => {
  resetLimiter()
  const bad = await req('/api/auth/login', { method: 'POST', body: { username: 'disp-a', password: 'salah-sekali-123' } })
  assert.equal(bad.status, 401)
  assert.equal((await req('/api/auth/login', { method: 'POST', body: { username: 'tidak-ada', password: 'apa-saja-123' } })).status, 401)
  const ok = await req('/api/auth/login', { method: 'POST', body: { username: 'DISP-A ', password: PW.a } })
  const sc = ok.headers.get('set-cookie')
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/)
  const me = await (await req('/api/auth/me', { cookie: sc.split(';')[0] })).json()
  assert.deepEqual(me.user.company, { id: 'a', name: 'Perusahaan A' })
  assert.equal(me.user.role, 'dispatcher')
  const { rows } = await db.query('SELECT token_hash FROM user_session')
  assert.ok(rows.every((r) => !sc.includes(r.token_hash)), 'database hanya menyimpan hash token')
  resetLimiter()
  for (let i = 0; i < 5; i++) await req('/api/auth/login', { method: 'POST', body: { username: 'disp-b', password: 'salah-salah-123' } })
  const locked = await req('/api/auth/login', { method: 'POST', body: { username: 'disp-b', password: PW.b } })
  assert.equal(locked.status, 429, 'setelah 5 kali gagal, kata sandi benar pun ditolak sementara')
  resetLimiter()
})

test('logout dan akun nonaktif mencabut sesi', { skip }, async () => {
  const c = await login('a')
  assert.equal((await req('/api/auth/logout', { method: 'POST', cookie: c })).status, 200)
  assert.equal((await req('/api/auth/me', { cookie: c })).status, 401)
  const c2 = await login('b')
  await db.query(`UPDATE app_user SET active = false WHERE username = 'disp-b'`)
  assert.equal((await req('/api/auth/me', { cookie: c2 })).status, 401)
  await db.query(`UPDATE app_user SET active = true WHERE username = 'disp-b'`)
})

test('permintaan pengubah data dari asal lain ditolak (CSRF)', { skip }, async () => {
  const c = await login('a')
  const evil = await req('/api/audit', { method: 'POST', cookie: c, origin: 'https://jahat.example', body: { text: 'x' } })
  assert.equal(evil.status, 403)
  const same = await req('/api/audit', { method: 'POST', cookie: c, origin: base, body: { text: 'dari asal yang sama' } })
  assert.equal(same.status, 200)
})

test('isolasi perusahaan: dokumen, order, jejak, dan decision_record tidak bocor', { skip }, async () => {
  const a = await login('a'), b = await login('b')
  const day = '2026-12-01'
  assert.equal((await req('/api/docs/costAssump', { method: 'PUT', cookie: a, body: { value: { fuelPrice: 9000 } } })).status, 200)
  assert.equal((await req('/api/orders', { method: 'POST', cookie: a, body: { day, name: 'a.csv', simulated: false, orders: [{ id: 'A1', hub: 'cakung', client: 'Klien A', dest: 'Menteng', kg: 500, deadline: 14 }] } })).status, 200)
  await req('/api/audit', { method: 'POST', cookie: a, body: { text: 'rahasia A' } })
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [{ id: `${day}|A1`, day, orderId: 'A1', chosenAt: 1, simulated: false }] } })
  const sb = await (await req(`/api/state?day=${day}`, { cookie: b })).json()
  assert.deepEqual(sb.docs, {}); assert.equal(sb.orders, null); assert.deepEqual(sb.decisions, [])
  assert.ok(!sb.audit.some((x) => x.text === 'rahasia A'))
  const sa = await (await req(`/api/state?day=${day}`, { cookie: a })).json()
  assert.equal(sa.docs.costAssump.fuelPrice, 9000)
  assert.equal(sa.orders.orders[0].id, 'A1')
  // dokumen LAKA juga dari perusahaan sesi; parameter ?co= dari browser diabaikan
  const kb = await (await req('/api/kb/list?co=a', { cookie: b })).json()
  assert.ok(kb.docs.every((d) => d.tag !== 'knowledge' || !/perusahaan-a/.test(d.name)))
})

test('jejak keputusan: pelaku dari sesi, dan database menolak ubah/hapus', { skip }, async () => {
  const a = await login('a')
  const e = await (await req('/api/audit', { method: 'POST', cookie: a, body: { text: 'Rencana disetujui', scenario: 'Biaya', reason: 'uji', extra: { who: 'Orang Lain' } } })).json()
  assert.equal(e.who, 'Dispatcher A') // nama dari sesi menimpa isian browser
  assert.equal(e.reason, 'uji')
  await assert.rejects(db.query('UPDATE audit_log SET text = $1 WHERE id = $2', ['ubah', e.id]), /hanya boleh ditambah/)
  await assert.rejects(db.query('DELETE FROM audit_log WHERE id = $1', [e.id]), /hanya boleh ditambah/)
  await assert.rejects(db.query('TRUNCATE audit_log'), /hanya boleh ditambah/)
  assert.equal((await req('/api/audit', { method: 'POST', cookie: a, body: { text: '' } })).status, 400)
})

test('decision_record: patokan lama dipertahankan saat digabung; hanya catatan simulasi yang bisa dihapus', { skip }, async () => {
  const a = await login('a'), day = '2026-12-02'
  const rec = (o) => ({ id: `${day}|${o.orderId}`, day, chosenAt: 5, simulated: false, baselineDecision: null, baselineCostIdr: null, ...o })
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'X1', baselineDecision: 'V-JAYA', baselineCostIdr: 900000 }), rec({ orderId: 'S1', simulated: true })] } })
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'X1', approved: true })] } })
  const s = await (await req(`/api/state?day=${day}`, { cookie: a })).json()
  const x1 = s.decisions.find((d) => d.orderId === 'X1' && d.day === day)
  assert.equal(x1.baselineCostIdr, 900000); assert.equal(x1.approved, true)
  assert.equal((await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [{ id: 'salah', day, orderId: 'Z' }] } })).status, 400)
  assert.equal((await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'Z', chosenAt: 'kemarin' })] } })).status, 400)
  assert.equal((await req('/api/decisions', { method: 'DELETE', cookie: a })).status, 400)
  const del = await (await req('/api/decisions?simulated=1', { method: 'DELETE', cookie: a })).json()
  assert.equal(del.deleted, 1)
  const after = await (await req(`/api/state?day=${day}`, { cookie: a })).json()
  assert.ok(after.decisions.some((d) => d.orderId === 'X1')); assert.ok(!after.decisions.some((d) => d.orderId === 'S1'))
  // pilot: penilaian dispatcher dan biaya aktual bertahan saat keputusan nyata yang sama diunggah ulang
  const fb = { reasonable: false, reason: 'tarif', note: 'vendor penuh', by: 'Dispatcher A', at: 9 }
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'P1', recommendedResource: 'V-JAYA', baselineDecision: 'GO-1', baselineCostIdr: 500000, actualCostIdr: 480000, feedback: fb })] } })
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'P1', chosenAt: 6, recommendedResource: 'V-JAYA', baselineDecision: 'GO-1', baselineCostIdr: 510000, actualCostIdr: null })] } })
  const p1 = (await (await req(`/api/state?day=${day}`, { cookie: a })).json()).decisions.find((d) => d.orderId === 'P1')
  assert.deepEqual(p1.feedback, fb); assert.equal(p1.actualCostIdr, 480000); assert.equal(p1.baselineCostIdr, 510000)
  // contoh simulasi untuk order yang sama tidak menimpa bukti nyata, dan tidak ikut terhapus saat data simulasi dibersihkan
  await req('/api/decisions', { method: 'POST', cookie: a, body: { records: [rec({ orderId: 'P1', chosenAt: 7, simulated: true, recommendedResource: 'V-JAYA', baselineDecision: 'V-LAIN', baselineCostIdr: 1 })] } })
  await req('/api/decisions?simulated=1', { method: 'DELETE', cookie: a })
  const p1b = (await (await req(`/api/state?day=${day}`, { cookie: a })).json()).decisions.find((d) => d.orderId === 'P1')
  assert.equal(p1b.baselineDecision, 'GO-1'); assert.equal(p1b.simulated, false); assert.deepEqual(p1b.feedback, fb)
})

test('dokumen dan order: kunci, jenis, dan isi divalidasi; unggahan lama disimpan', { skip }, async () => {
  const a = await login('a'), day = '2026-12-03'
  assert.equal((await req('/api/docs/rahasia', { method: 'PUT', cookie: a, body: { value: 1 } })).status, 404)
  assert.equal((await req('/api/docs/__proto__', { method: 'PUT', cookie: a, body: { value: 1 } })).status, 404)
  assert.equal((await req('/api/docs/shadow', { method: 'PUT', cookie: a, body: { value: 'ya' } })).status, 400)
  assert.equal((await req('/api/docs/shadow', { method: 'PUT', cookie: a, body: { value: true } })).status, 200)
  assert.equal((await req('/api/docs/shadow', { method: 'PUT', cookie: a, body: { value: null } })).status, 200)
  assert.ok(!('shadow' in (await (await req(`/api/state?day=${day}`, { cookie: a })).json()).docs))
  // pilot bayangan: periode dan usulan beku tersimpan per perusahaan, jenisnya diperiksa
  assert.equal((await req('/api/docs/pilot', { method: 'PUT', cookie: a, body: { value: '2026-12-01' } })).status, 400)
  assert.equal((await req('/api/docs/pilot', { method: 'PUT', cookie: a, body: { value: { start: '2026-12-01', weeks: 4 } } })).status, 200)
  assert.equal((await req('/api/docs/frozenPlan', { method: 'PUT', cookie: a, body: { value: { day, assign: { O1: 'GO-1' }, scenario: 'Seimbang', at: 1 } } })).status, 200)
  const docs = (await (await req(`/api/state?day=${day}`, { cookie: a })).json()).docs
  assert.deepEqual(docs.pilot, { start: '2026-12-01', weeks: 4 }); assert.equal(docs.frozenPlan.assign.O1, 'GO-1')
  const b = await login('b')
  assert.ok(!('pilot' in (await (await req(`/api/state?day=${day}`, { cookie: b })).json()).docs))
  const o = { id: 'O1', hub: 'cakung', client: 'K', dest: 'Menteng', kg: 100, deadline: 12 }
  assert.equal((await req('/api/orders', { method: 'POST', cookie: a, body: { day, name: 'x', simulated: false, orders: [{ ...o, kg: -1 }] } })).status, 400)
  assert.equal((await req('/api/orders', { method: 'POST', cookie: a, body: { day, name: 'x', simulated: false, orders: [o, o] } })).status, 400)
  assert.equal((await req('/api/orders', { method: 'POST', cookie: a, body: { day: '2026-13-40', name: 'x', simulated: false, orders: [o] } })).status, 400)
  await req('/api/orders', { method: 'POST', cookie: a, body: { day, name: 'pertama.csv', simulated: false, orders: [o] } })
  await req('/api/orders', { method: 'POST', cookie: a, body: { day, name: 'kedua.csv', simulated: true, orders: [o, { ...o, id: 'O2' }] } })
  const s = await (await req(`/api/state?day=${day}`, { cookie: a })).json()
  assert.equal(s.orders.name, 'kedua.csv'); assert.equal(s.orders.simulated, true); assert.equal(s.orders.by, 'Dispatcher A')
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM order_upload WHERE company_id = 'a' AND day = $1`, [day])).rows[0].n, 2)
})

test('dengan sesi, tanpa kunci API: agen, lalu lintas, dan jarak jalan 503; JSON rusak 400; terlalu besar 413', { skip }, async () => {
  const c = await login('a')
  for (const p of ['/api/tidak-ada', '/api/agent/tidak-ada', '/api/agent/__proto__', '/api/agent/constructor']) {
    const r = await req(p, { method: p === '/api/tidak-ada' ? 'GET' : 'POST', cookie: c, body: p === '/api/tidak-ada' ? undefined : {} })
    assert.equal(r.status, 404, p)
  }
  const a = await req('/api/agent/draft', { method: 'POST', cookie: c, body: { vendor: 'X', ageDays: 20, route: 'A-B' } })
  assert.equal(a.status, 503); assert.match((await a.json()).error, /LLM_API_KEY/)
  const t = await req('/api/traffic/flow', { method: 'POST', cookie: c, body: { points: [[-6.2, 106.8]] } })
  assert.equal(t.status, 503); assert.match((await t.json()).error, /TRAFFIC_API_KEY/)
  const r = await req('/api/route/table', { method: 'POST', cookie: c, body: { points: [[-6.2, 106.8], [-6.3, 106.9]] } })
  assert.equal(r.status, 503); assert.match((await r.json()).error, /ROUTING_URL/)
  assert.deepEqual(await (await req('/api/route/status', { cookie: c })).json(), { enabled: false })
  assert.equal((await req('/api/agent/draft', { method: 'POST', cookie: c, raw: '{rusak' })).status, 400)
  const huge = await req('/api/agent/chat', { method: 'POST', cookie: c, body: { messages: [{ role: 'user', text: 'x'.repeat(30000) }] } })
  assert.equal(huge.status, 413)
  const cams = await (await req('/api/vision/list', { cookie: c })).json()
  assert.ok(cams.cams.every((x) => !('hls' in x))) // URL stream tidak dibocorkan
})
