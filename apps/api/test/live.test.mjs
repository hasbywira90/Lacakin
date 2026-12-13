// Uji Tahap 4 terhadap PostgreSQL sungguhan: akun driver dan CS (dikelola dispatcher), penjaga role, dan data
// lapangan per role (/api/live) termasuk aliran SSE. Butuh TEST_DATABASE_URL; skema public DIHAPUS dan dibuat ulang.
// Berkas tes API dijalankan berurutan (--test-concurrency=1) karena memakai database uji yang sama.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadEnv } from '../src/config/env.js'

const URL_ = loadEnv().TEST_DATABASE_URL
const skip = URL_ ? false : 'TEST_DATABASE_URL belum diisi (jalankan npm run db:start, lalu isi di apps/api/.env atau lingkungan)'

let db, base, srv
const PW = 'kata-sandi-dispatcher-uji'
const cookies = {} // username -> cookie sesi
const passwords = {}

const req = (path, { method = 'GET', body, cookie } = {}) => fetch(base + path, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
})
const as = (u) => ({ get: (p) => req(p, { cookie: cookies[u] }), send: (method, p, body) => req(p, { method, body, cookie: cookies[u] }) })
const json = async (r) => { const j = await r.json(); return j }
async function login(username, password) {
  const r = await req('/api/auth/login', { method: 'POST', body: { username, password } })
  assert.equal(r.status, 200, `login ${username}`)
  cookies[username] = r.headers.get('set-cookie').split(';')[0]
}

test.before(async () => {
  if (skip) return
  const { createApp } = await import('../src/app.js')
  const { hashPassword } = await import('../src/modules/auth/auth.service.js')
  const { createPool, migrate } = await import('../src/db/index.js')
  db = createPool({ DATABASE_URL: URL_ })
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await migrate(db)
  await db.query(`INSERT INTO company (id, name) VALUES ('a', 'Perusahaan A'), ('b', 'Perusahaan B')`)
  for (const co of ['a', 'b']) await db.query(`INSERT INTO app_user (company_id, username, name, role, password_hash) VALUES ($1, $2, $3, 'dispatcher', $4)`, [co, `disp-${co}`, `Dispatcher ${co.toUpperCase()}`, await hashPassword(PW)])
  srv = createApp({}, { db }).listen(0, '127.0.0.1')
  await new Promise((r) => srv.once('listening', r))
  base = `http://127.0.0.1:${srv.address().port}`
  await login('disp-a', PW); await login('disp-b', PW)
})
test.after(async () => { if (srv) { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)) } if (db) await db.end() })

test('dispatcher membuat akun driver dan CS; kata sandi acak dikirim sekali; tidak bisa membuat dispatcher', { skip }, async () => {
  const d = as('disp-a')
  for (const [username, name, role, vehicle] of [['drv-1', 'Driver Satu', 'driver', 'V1'], ['drv-2', 'Driver Dua', 'driver', 'V2'], ['cs-a', 'CS A', 'cs', null]]) {
    const r = await d.send('POST', '/api/team', { username, name, role, vehicle })
    assert.equal(r.status, 200)
    const j = await json(r)
    assert.match(j.password, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/); assert.equal(j.member.vehicle, vehicle)
    passwords[username] = j.password
  }
  const r2 = await as('disp-b').send('POST', '/api/team', { username: 'drv-b', name: 'Driver B', role: 'driver', vehicle: 'VB', password: 'sandi-sendiri-123' })
  assert.equal((await json(r2)).password, undefined) // kata sandi diberikan sendiri: tidak dikembalikan
  passwords['drv-b'] = 'sandi-sendiri-123'
  await as('disp-b').send('POST', '/api/team', { username: 'cs-b', name: 'CS B', role: 'cs', password: 'sandi-cs-b-1234' }); passwords['cs-b'] = 'sandi-cs-b-1234'

  assert.equal((await d.send('POST', '/api/team', { username: 'drv-1', name: 'X', role: 'driver' })).status, 409)
  assert.equal((await d.send('POST', '/api/team', { username: 'bos', name: 'X', role: 'dispatcher' })).status, 400)
  assert.equal((await d.send('POST', '/api/team', { username: 'cs-x', name: 'X', role: 'cs', vehicle: 'V1' })).status, 400)
  assert.equal((await d.send('POST', '/api/team', { username: 'pendek', name: 'X', role: 'cs', password: 'abc' })).status, 400)
  assert.equal((await d.send('PATCH', '/api/team/disp-b', { active: false })).status, 404) // dispatcher perusahaan lain / dispatcher: bukan anggota tim
  assert.equal((await as('disp-b').send('PATCH', '/api/team/drv-1', { active: false })).status, 404) // anggota perusahaan lain

  const team = (await json(await d.get('/api/team'))).members
  assert.deepEqual(team.map((m) => m.id).sort(), ['cs-a', 'drv-1', 'drv-2'])
  const audit = (await db.query(`SELECT text FROM audit_log WHERE company_id = 'a' ORDER BY id`)).rows.map((r) => r.text)
  assert.ok(audit.some((t) => /Akun driver drv-1 \(Driver Satu\) dibuat, kendaraan V1/.test(t)))
  for (const u of ['drv-1', 'drv-2', 'cs-a', 'drv-b', 'cs-b']) await login(u, passwords[u])
  const me = await json(await as('drv-1').get('/api/auth/me'))
  assert.equal(me.user.role, 'driver'); assert.equal(me.user.vehicle, 'V1')
})

test('driver dan CS tidak bisa membuka data konsol dispatcher', { skip }, async () => {
  for (const u of ['drv-1', 'cs-a']) {
    const c = as(u)
    assert.equal((await c.get('/api/state?day=2026-12-01')).status, 403)
    assert.equal((await c.get('/api/team')).status, 403)
    assert.equal((await c.send('PUT', '/api/docs/shadow', { value: true })).status, 403)
    assert.equal((await c.send('POST', '/api/decisions', { records: [] })).status, 403)
    assert.equal((await c.send('POST', '/api/team', { username: 'naik', name: 'X', role: 'cs' })).status, 403)
    assert.equal((await c.get('/api/live')).status, 200)
  }
})

test('rencana terbit: driver hanya menerima rute kendaraannya sendiri, CS tidak menerima rencana', { skip }, async () => {
  const route = (id, lat) => ({ id, hub: 'h', path: [[lat, 106.8], [lat + 0.01, 106.81]], seq: [{ id: `O-${id}`, dest: `Tujuan ${id}` }] })
  const plan = { approved: true, scenario: 'Seimbang', rev: 2, routes: [route('V1', -6.1), route('V2', -6.2)],
    replan: { ts: 1, reasons: ['banjir'], changes: [{ id: 'O9', from: 'V2', to: 'V1' }, { id: 'O8', from: 'V2', to: 'V3' }], vehicles: ['V1', 'V2', 'V3'] } }
  assert.equal((await as('drv-1').send('PUT', '/api/live/plan', { plan })).status, 403)
  assert.equal((await as('disp-a').send('PUT', '/api/live/plan', { plan: { ...plan, routes: [{ id: 'V1', hub: 'h', path: [[200, 1]], seq: [] }] } })).status, 400)
  assert.equal((await as('disp-a').send('PUT', '/api/live/plan', { plan })).status, 200)
  const p1 = (await json(await as('drv-1').get('/api/live?only=plan'))).plan
  assert.deepEqual(p1.routes.map((r) => r.id), ['V1'])
  assert.deepEqual(p1.replan.changes.map((c) => c.id), ['O9']); assert.deepEqual(p1.replan.vehicles, ['V1'])
  assert.equal((await json(await as('cs-a').get('/api/live?only=plan'))).plan, null)
  assert.equal((await json(await as('disp-a').get('/api/live?only=plan'))).plan.routes.length, 2)
  assert.equal((await json(await as('disp-b').get('/api/live?only=plan'))).plan, null) // perusahaan lain
  // kendaraan driver dipindah -> rute yang ia terima ikut berpindah
  await as('disp-a').send('PATCH', '/api/team/drv-1', { vehicle: 'V2' })
  assert.deepEqual((await json(await as('drv-1').get('/api/live?only=plan'))).plan.routes.map((r) => r.id), ['V2'])
  await as('disp-a').send('PATCH', '/api/team/drv-1', { vehicle: 'V1' })
})

test('posisi, pindaian, dan pesan: driver hanya melihat miliknya; perusahaan lain tidak melihat apa pun', { skip }, async () => {
  const st = (lat) => ({ lat, lng: 106.8, speed: 30, phase: 'drive', stopIdx: 0, source: 'gps', accuracy: 12 })
  assert.equal((await as('drv-1').send('PUT', '/api/live/status', st(-6.1))).status, 200)
  assert.equal((await as('drv-2').send('PUT', '/api/live/status', st(-6.2))).status, 200)
  assert.equal((await as('drv-1').send('PUT', '/api/live/status', { ...st(-6.1), lat: 200 })).status, 400)
  assert.equal((await as('disp-a').send('PUT', '/api/live/status', st(-6.1))).status, 403)
  await as('drv-1').send('POST', '/api/live/scans', { step: 'Ambil muatan', stopIdx: 0 })
  await as('drv-2').send('POST', '/api/live/scans', { step: 'Berangkat', stopIdx: 0 })
  assert.equal((await as('drv-1').send('POST', '/api/live/scans', { stopIdx: 0 })).status, 400)

  const mine = await json(await as('drv-1').get('/api/live'))
  assert.deepEqual(Object.keys(mine.drivers), ['drv-1']); assert.equal(mine.drivers['drv-1'].vehicle, 'V1')
  assert.deepEqual(mine.scans.map((s) => s.step), ['Ambil muatan'])
  const all = await json(await as('disp-a').get('/api/live'))
  assert.deepEqual(Object.keys(all.drivers).sort(), ['drv-1', 'drv-2']); assert.equal(all.scans.length, 2)
  const other = await json(await as('disp-b').get('/api/live'))
  assert.deepEqual(other.drivers, {}); assert.deepEqual(other.scans, []); assert.deepEqual(other.tickets, [])
  assert.deepEqual((await json(await as('cs-a').get('/api/live'))).drivers, {})

  assert.equal((await as('disp-a').send('POST', '/api/live/chats/drv-1', { text: 'Dok siap' })).status, 200)
  assert.equal((await as('drv-1').send('POST', '/api/live/chats/drv-1', { text: 'Siap, menuju' })).status, 200)
  assert.equal((await as('drv-1').send('POST', '/api/live/chats/drv-2', { text: 'menyusup' })).status, 403)
  assert.equal((await as('disp-b').send('POST', '/api/live/chats/drv-1', { text: 'dari perusahaan lain' })).status, 404)
  assert.equal((await as('cs-a').send('POST', '/api/live/chats/drv-1', { text: 'cs' })).status, 403)
  const chats = (await json(await as('drv-1').get('/api/live?only=chats'))).chats
  assert.deepEqual(Object.keys(chats), ['drv-1'])
  assert.deepEqual(chats['drv-1'].map((m) => [m.from, m.name, m.text]), [['dispatcher', 'Dispatcher A', 'Dok siap'], ['driver', 'Driver Satu', 'Siap, menuju']])
  assert.deepEqual((await json(await as('drv-2').get('/api/live?only=chats'))).chats, {})

  assert.equal((await as('drv-1').send('DELETE', '/api/live/status')).status, 200)
  assert.deepEqual(Object.keys((await json(await as('disp-a').get('/api/live?only=drivers'))).drivers), ['drv-2'])
})

test('tiket: nomor per perusahaan, driver hanya tiketnya, CS membalas dan menutup, balasan driver membuka lagi', { skip }, async () => {
  const t1 = await json(await as('drv-1').send('POST', '/api/live/tickets', { category: 'Ban bocor', description: 'Ban kiri', priority: 'sedang', stopIdx: 0, dest: 'Menteng', orderId: 'O1' }))
  const t2 = await json(await as('drv-2').send('POST', '/api/live/tickets', { category: 'Macet parah', description: '', priority: 'rendah' }))
  const tb = await json(await as('drv-b').send('POST', '/api/live/tickets', { category: 'Lainnya', priority: 'rendah' }))
  assert.deepEqual([t1.id, t2.id, tb.id], ['TKT-0001', 'TKT-0002', 'TKT-0001'])
  assert.equal(t1.driverId, 'drv-1'); assert.equal(t1.vehicle, 'V1'); assert.equal(t1.status, 'baru')
  assert.equal((await as('drv-1').send('POST', '/api/live/tickets', { category: 'X', priority: 'darurat' })).status, 400)
  assert.equal((await as('cs-a').send('POST', '/api/live/tickets', { category: 'X', priority: 'rendah' })).status, 403)

  assert.deepEqual((await json(await as('drv-1').get('/api/live?only=tickets'))).tickets.map((t) => t.id), ['TKT-0001'])
  assert.deepEqual((await json(await as('cs-a').get('/api/live?only=tickets'))).tickets.map((t) => t.id), ['TKT-0002', 'TKT-0001'])
  assert.deepEqual((await json(await as('cs-b').get('/api/live?only=tickets'))).tickets.map((t) => t.driverId), ['drv-b'])

  const r1 = await json(await as('cs-a').send('POST', '/api/live/tickets/TKT-0001/messages', { text: 'Bengkel terdekat dikirim' }))
  assert.equal(r1.status, 'diproses'); assert.ok(r1.firstReplyTs); assert.equal(r1.messages[0].from, 'cs')
  assert.equal((await json(await as('cs-a').send('PATCH', '/api/live/tickets/TKT-0001', { status: 'selesai' }))).status, 'selesai')
  assert.equal((await as('drv-1').send('PATCH', '/api/live/tickets/TKT-0001', { status: 'baru' })).status, 403)
  const reopened = await json(await as('drv-1').send('POST', '/api/live/tickets/TKT-0001/messages', { text: 'Masih bocor' }))
  assert.equal(reopened.status, 'diproses'); assert.equal(reopened.closedTs, undefined)
  assert.equal((await as('drv-1').send('POST', '/api/live/tickets/TKT-0002/messages', { text: 'bukan tiket saya' })).status, 404)
  assert.equal((await as('cs-b').send('POST', '/api/live/tickets/TKT-0002/messages', { text: 'perusahaan lain' })).status, 404)
  assert.equal((await as('cs-a').send('PATCH', '/api/live/tickets/TKT-abc', { status: 'selesai' })).status, 400)
  assert.equal((await as('cs-a').send('PATCH', '/api/live/tickets/TKT-0999', { status: 'selesai' })).status, 404)
})

test('versi rencana yang diterima disimpan per driver', { skip }, async () => {
  assert.equal((await as('drv-1').send('PUT', '/api/live/ack', { rev: 2 })).status, 200)
  assert.equal((await json(await as('drv-1').get('/api/live?only=ack'))).ack, 2)
  assert.equal((await json(await as('drv-2').get('/api/live?only=ack'))).ack, 0)
  assert.equal((await as('disp-a').send('PUT', '/api/live/ack', { rev: 1 })).status, 403)
})

// buka aliran SSE dan baca kabarnya satu per satu (koneksi diputus setelah ms)
async function readStream(user, ms = 4000) {
  const ac = new AbortController()
  const res = await fetch(base + '/api/live/stream', { headers: { Cookie: cookies[user] }, signal: ac.signal })
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/event-stream/)
  const rd = res.body.getReader(), dec = new TextDecoder()
  const events = []
  let buf = ''
  const timer = setTimeout(() => ac.abort(), ms)
  const next = async () => {
    for (;;) {
      const i = buf.indexOf('\n\n')
      if (i >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2)
        const ev = /^event: (.+)$/m.exec(block)?.[1], data = /^data: (.+)$/m.exec(block)?.[1]
        if (ev) return { event: ev, data: data ? JSON.parse(data) : null }
        continue
      }
      const { value, done } = await rd.read()
      if (done) return null
      buf += dec.decode(value, { stream: true })
    }
  }
  return {
    async take(n = 1) { const out = []; while (out.length < n) { const e = await next(); if (!e) break; out.push(e); events.push(e) } return out },
    close() { clearTimeout(timer); ac.abort() },
  }
}

test('SSE: driver hanya dikabari perubahan miliknya; sesi dicabut menutup aliran', { skip }, async () => {
  const s = await readStream('drv-1')
  assert.equal((await s.take())[0].event, 'ready')
  await as('disp-a').send('POST', '/api/live/chats/drv-2', { text: 'untuk driver dua' }) // tidak relevan untuk drv-1
  await as('drv-1').send('POST', '/api/live/scans', { step: 'Berangkat', stopIdx: 0 })
  const [e] = await s.take()
  assert.deepEqual(e, { event: 'change', data: { name: 'scans' } }) // kabar pesan driver dua tidak sampai
  s.close()

  const cs = await readStream('cs-a')
  await cs.take()
  await as('drv-1').send('POST', '/api/live/chats/drv-1', { text: 'tidak untuk CS' })
  await as('drv-2').send('POST', '/api/live/tickets', { category: 'Lainnya', priority: 'rendah' })
  assert.deepEqual((await cs.take())[0], { event: 'change', data: { name: 'tickets' } })
  cs.close()

  // akun dinonaktifkan: permintaan berikutnya 401, aliran baru ditolak
  assert.equal((await as('disp-a').send('PATCH', '/api/team/drv-2', { active: false })).status, 200)
  assert.equal((await as('drv-2').get('/api/live')).status, 401)
  assert.equal((await fetch(base + '/api/live/stream', { headers: { Cookie: cookies['drv-2'] } })).status, 401)
  assert.equal((await req('/api/auth/login', { method: 'POST', body: { username: 'drv-2', password: passwords['drv-2'] } })).status, 401)
})

test('ganti kata sandi oleh dispatcher mencabut sesi lama; kata sandi baru dipakai login', { skip }, async () => {
  const old = cookies['drv-1']
  const r = await json(await as('disp-a').send('POST', '/api/team/drv-1/password', {}))
  assert.match(r.password, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
  assert.equal((await req('/api/live', { cookie: old })).status, 401)
  await login('drv-1', r.password)
  assert.equal((await as('cs-a').send('POST', '/api/team/drv-1/password', {})).status, 403)
})
