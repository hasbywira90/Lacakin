// Data lapangan bersama dispatcher, driver, dan Customer Service: rencana terbit, posisi driver, pindaian,
// pesan, tiket, dan versi rencana yang sudah diterima driver. Semua per perusahaan dan disaring menurut role:
//   dispatcher -> semua data perusahaannya
//   driver     -> rute kendaraannya sendiri, posisi, pindaian, pesan, dan tiketnya sendiri
//   cs         -> tiket saja
// Pelaku (siapa driver, siapa penulis pesan) selalu diambil dari sesi, tidak pernah dari isi permintaan.
import { tx } from '../../db/index.js'
import { httpError } from '../../lib/http.js'
import { num, str, typeOf } from '../../lib/validate.js'
import { notify } from './live.bus.js'
import { listTeam } from '../team/team.service.js'

export const SLICES = ['plan', 'drivers', 'scans', 'chats', 'tickets', 'ack', 'team']
export const LIMITS = { scans: 300, chatPerDriver: 100, tickets: 200, routes: 200, pathPoints: 2000, stops: 300 }
const PHASES = ['idle', 'drive', 'service', 'return', 'done']
const PRIORITIES = ['rendah', 'sedang', 'tinggi']
const STATUSES = ['baru', 'diproses', 'selesai']
const ms = (t) => new Date(t).getTime()
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
const optStr = (v, max) => v == null || v === '' || str(v, max)
const ticketId = (n) => `TKT-${String(n).padStart(4, '0')}`

const need = (user, ...roles) => { if (!roles.includes(user.role)) throw httpError(403, 'Akun ini tidak boleh melakukan itu') }

// driver aktif di perusahaan yang sama, dicari dari username (id yang dipakai aplikasi)
async function driverByName(db, co, username) {
  if (!str(username, 64)) throw httpError(400, 'driver tidak sah')
  const { rows } = await db.query(`SELECT id, username, name, vehicle FROM app_user WHERE company_id = $1 AND username = $2 AND role = 'driver'`, [co, username])
  if (!rows[0]) throw httpError(404, 'driver tidak ditemukan')
  return rows[0]
}

// ---------------------------------------------------------------- rencana terbit
function checkPlan(p) {
  if (typeOf(p) !== 'object') throw httpError(400, 'rencana harus objek')
  if (!Array.isArray(p.routes) || p.routes.length > LIMITS.routes) throw httpError(400, `routes harus larik (maks ${LIMITS.routes})`)
  if (typeof p.approved !== 'boolean' || !intIn(p.rev, 0, 1e6) || !str(p.scenario, 80)) throw httpError(400, 'rencana: approved, rev, dan scenario wajib')
  for (const r of p.routes) {
    if (typeOf(r) !== 'object' || !str(r.id, 64) || !str(r.hub, 64)) throw httpError(400, 'rute tidak sah')
    if (!Array.isArray(r.path) || r.path.length > LIMITS.pathPoints || !r.path.every((x) => Array.isArray(x) && num(x[0], -90, 90) && num(x[1], -180, 180))) throw httpError(400, `rute ${r.id}: path tidak sah`)
    if (!Array.isArray(r.seq) || r.seq.length > LIMITS.stops || !r.seq.every((x) => typeOf(x) === 'object')) throw httpError(400, `rute ${r.id}: seq tidak sah`)
  }
  if (p.replan != null && (typeOf(p.replan) !== 'object' || !Array.isArray(p.replan.changes ?? []))) throw httpError(400, 'replan tidak sah')
}

// driver hanya menerima rute kendaraannya sendiri (alamat dan koordinat pelanggan lain tidak ikut terkirim)
export function planFor(plan, user) {
  if (!plan || user.role === 'cs') return null
  if (user.role === 'dispatcher') return plan
  const v = user.vehicle
  const rp = plan.replan
  return {
    ...plan,
    routes: v ? plan.routes.filter((r) => r.id === v) : [],
    replan: rp ? { ...rp, changes: (rp.changes ?? []).filter((c) => v && (c.from === v || c.to === v)), vehicles: (rp.vehicles ?? []).filter((x) => x === v) } : null,
  }
}

export async function getPlan(db, co, user) {
  const { rows } = await db.query('SELECT data FROM live_plan WHERE company_id = $1', [co])
  return planFor(rows[0]?.data ?? null, user)
}

export async function setPlan(db, co, user, plan) {
  need(user, 'dispatcher')
  checkPlan(plan)
  const data = { ts: Date.now(), approved: plan.approved, scenario: plan.scenario, rev: plan.rev, routes: plan.routes, replan: plan.replan ?? null }
  await db.query(`INSERT INTO live_plan (company_id, data) VALUES ($1, $2)
                  ON CONFLICT (company_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [co, JSON.stringify(data)])
  notify(co, { name: 'plan' })
  return { ok: true }
}

// ---------------------------------------------------------------- posisi driver
export async function listDrivers(db, co, user) {
  if (user.role === 'cs') return {}
  const own = user.role === 'driver'
  const { rows } = await db.query(
    `SELECT s.data, s.ts, u.username, u.name, u.vehicle FROM driver_status s JOIN app_user u ON u.id = s.driver_id
      WHERE s.company_id = $1 ${own ? 'AND s.driver_id = $2' : ''}`, own ? [co, user.id] : [co])
  return Object.fromEntries(rows.map((r) => [r.username, { ...r.data, driverId: r.username, name: r.name, vehicle: r.data.vehicle ?? r.vehicle, ts: ms(r.ts) }]))
}

export async function postStatus(db, co, user, b) {
  need(user, 'driver')
  if (typeOf(b) !== 'object' || !num(b.lat, -90, 90) || !num(b.lng, -180, 180)) throw httpError(400, 'lat dan lng wajib')
  if (!num(b.speed ?? 0, 0, 300) || !PHASES.includes(b.phase) || !intIn(b.stopIdx ?? 0, 0, LIMITS.stops) || !['sim', 'gps'].includes(b.source)) throw httpError(400, 'status driver tidak sah')
  if (b.accuracy != null && !num(b.accuracy, 0, 1e6)) throw httpError(400, 'accuracy tidak sah')
  const data = { lat: b.lat, lng: b.lng, speed: b.speed ?? 0, phase: b.phase, stopIdx: b.stopIdx ?? 0, source: b.source, accuracy: b.accuracy ?? null, vehicle: user.vehicle }
  await db.query(`INSERT INTO driver_status (company_id, driver_id, data) VALUES ($1, $2, $3)
                  ON CONFLICT (company_id, driver_id) DO UPDATE SET data = EXCLUDED.data, ts = now()`, [co, user.id, JSON.stringify(data)])
  notify(co, { name: 'drivers', driverId: user.username })
  return { ok: true }
}

export async function clearStatus(db, co, user) {
  need(user, 'driver')
  await db.query('DELETE FROM driver_status WHERE company_id = $1 AND driver_id = $2', [co, user.id])
  notify(co, { name: 'drivers', driverId: user.username })
  return { ok: true }
}

// ---------------------------------------------------------------- pindaian
export async function listScans(db, co, user) {
  if (user.role === 'cs') return []
  const own = user.role === 'driver'
  const { rows } = await db.query(
    `SELECT s.data, s.ts, u.username, u.name FROM driver_scan s JOIN app_user u ON u.id = s.driver_id
      WHERE s.company_id = $1 ${own ? 'AND s.driver_id = $3' : ''} ORDER BY s.id DESC LIMIT $2`, own ? [co, LIMITS.scans, user.id] : [co, LIMITS.scans])
  return rows.map((r) => ({ ...r.data, driverId: r.username, name: r.name, ts: ms(r.ts) }))
}

export async function postScan(db, co, user, b) {
  need(user, 'driver')
  if (typeOf(b) !== 'object' || !str(b.step, 160) || !intIn(b.stopIdx ?? 0, 0, LIMITS.stops)) throw httpError(400, 'pindaian: step wajib (maks 160 karakter)')
  const data = { step: b.step, stopIdx: b.stopIdx ?? 0, vehicle: user.vehicle }
  await db.query('INSERT INTO driver_scan (company_id, driver_id, data) VALUES ($1, $2, $3)', [co, user.id, JSON.stringify(data)])
  notify(co, { name: 'scans', driverId: user.username })
  return { ok: true }
}

// ---------------------------------------------------------------- pesan dispatcher <-> driver
export async function listChats(db, co, user) {
  if (user.role === 'cs') return {}
  const own = user.role === 'driver'
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT m.data, m.ts, d.username AS driver, row_number() OVER (PARTITION BY m.driver_id ORDER BY m.id DESC) AS k
         FROM chat_message m JOIN app_user d ON d.id = m.driver_id
        WHERE m.company_id = $1 ${own ? 'AND m.driver_id = $3' : ''}) x
      WHERE k <= $2 ORDER BY ts`, own ? [co, LIMITS.chatPerDriver, user.id] : [co, LIMITS.chatPerDriver])
  const out = {}
  for (const r of rows) (out[r.driver] ??= []).push({ ...r.data, ts: ms(r.ts) })
  return out
}

export async function postChat(db, co, user, driverUsername, b) {
  need(user, 'dispatcher', 'driver')
  if (typeOf(b) !== 'object' || !str(typeof b.text === 'string' ? b.text.trim() : '', 1000)) throw httpError(400, 'pesan wajib (maks 1000 karakter)')
  if (user.role === 'driver' && driverUsername !== user.username) throw httpError(403, 'Driver hanya bisa menulis di percakapannya sendiri')
  const d = user.role === 'driver' ? user : await driverByName(db, co, driverUsername)
  const data = { from: user.role, name: user.name, text: b.text.trim() }
  await db.query('INSERT INTO chat_message (company_id, driver_id, author_id, data) VALUES ($1, $2, $3, $4)', [co, d.id, user.id, JSON.stringify(data)])
  notify(co, { name: 'chats', driverId: d.username })
  return { ok: true }
}

// ---------------------------------------------------------------- tiket laporan driver
const toTicket = (r) => ({ ...r.data, id: ticketId(r.n), n: r.n, ts: ms(r.created_at), driverId: r.username, driverName: r.name })

export async function listTickets(db, co, user) {
  const own = user.role === 'driver'
  const { rows } = await db.query(
    `SELECT t.*, u.username, u.name FROM ticket t JOIN app_user u ON u.id = t.driver_id
      WHERE t.company_id = $1 ${own ? 'AND t.driver_id = $3' : ''} ORDER BY t.n DESC LIMIT $2`, own ? [co, LIMITS.tickets, user.id] : [co, LIMITS.tickets])
  return rows.map(toTicket)
}

export async function createTicket(db, co, user, b) {
  need(user, 'driver')
  if (typeOf(b) !== 'object' || !str(b.category, 60)) throw httpError(400, 'kategori laporan wajib')
  if (!optStr(b.description, 2000) || !PRIORITIES.includes(b.priority) || !(b.stopIdx == null || intIn(b.stopIdx, 0, LIMITS.stops)) || !optStr(b.dest, 160) || !optStr(b.orderId, 64)) throw httpError(400, 'laporan tidak sah')
  const data = { category: b.category, description: b.description ?? '', priority: b.priority, stopIdx: b.stopIdx ?? null, dest: b.dest || null, orderId: b.orderId || null, vehicle: user.vehicle, status: 'baru', messages: [] }
  const t = await tx(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ticket:${co}`]) // nomor urut tiket per perusahaan tanpa bentrok
    const { rows } = await c.query(
      `INSERT INTO ticket (company_id, n, driver_id, data)
       SELECT $1, coalesce(max(n), 0) + 1, $2, $3 FROM ticket WHERE company_id = $1 RETURNING *`, [co, user.id, JSON.stringify(data)])
    return toTicket({ ...rows[0], username: user.username, name: user.name })
  })
  notify(co, { name: 'tickets', driverId: user.username })
  return t
}

const parseId = (id) => { const m = /^TKT-(\d{1,9})$/.exec(String(id ?? '')); if (!m) throw httpError(400, 'nomor tiket tidak sah'); return Number(m[1]) }

// ubah tiket di dalam transaksi (baris dikunci); fn(data, owner) -> data baru
async function changeTicket(db, co, id, user, fn) {
  const n = parseId(id)
  const t = await tx(db, async (c) => {
    const { rows } = await c.query(
      `SELECT t.*, u.username, u.name FROM ticket t JOIN app_user u ON u.id = t.driver_id WHERE t.company_id = $1 AND t.n = $2 FOR UPDATE OF t`, [co, n])
    const row = rows[0]
    if (!row || (user.role === 'driver' && Number(row.driver_id) !== user.id)) throw httpError(404, 'tiket tidak ditemukan')
    const data = fn(row.data)
    await c.query('UPDATE ticket SET data = $3, updated_at = now() WHERE company_id = $1 AND n = $2', [co, n, JSON.stringify(data)])
    return toTicket({ ...row, data })
  })
  notify(co, { name: 'tickets', driverId: t.driverId })
  return t
}

export function updateTicket(db, co, user, id, b) {
  need(user, 'cs', 'dispatcher')
  if (typeOf(b) !== 'object' || (b.status != null && !STATUSES.includes(b.status)) || (b.priority != null && !PRIORITIES.includes(b.priority))) throw httpError(400, 'status atau prioritas tidak sah')
  return changeTicket(db, co, id, user, (d) => ({
    ...d,
    ...(b.priority ? { priority: b.priority } : {}),
    ...(b.status ? { status: b.status, closedTs: b.status === 'selesai' ? Date.now() : undefined } : {}),
  }))
}

// pesan pertama dari staf mengubah tiket baru menjadi diproses dan mencatat waktu respons pertama;
// pesan driver pada tiket yang sudah selesai membukanya lagi
export function addTicketMessage(db, co, user, id, b) {
  const text = typeof b?.text === 'string' ? b.text.trim() : ''
  if (!str(text, 2000)) throw httpError(400, 'pesan wajib (maks 2000 karakter)')
  const staff = user.role !== 'driver'
  return changeTicket(db, co, id, user, (d) => {
    const m = { ts: Date.now(), from: staff ? 'cs' : 'driver', name: user.name, text }
    const status = staff && d.status === 'baru' ? 'diproses' : d.status === 'selesai' && !staff ? 'diproses' : d.status
    return { ...d, messages: [...(d.messages ?? []), m].slice(-200), status, closedTs: status === 'selesai' ? d.closedTs : undefined, firstReplyTs: d.firstReplyTs ?? (staff ? m.ts : undefined) }
  })
}

// ---------------------------------------------------------------- versi rencana yang diterima driver
export async function getAck(db, user) {
  if (user.role !== 'driver') return 0
  const { rows } = await db.query('SELECT rev FROM plan_ack WHERE driver_id = $1', [user.id])
  return rows[0]?.rev ?? 0
}

export async function setAck(db, co, user, rev) {
  need(user, 'driver')
  if (!intIn(rev, 0, 1e6)) throw httpError(400, 'rev tidak sah')
  await db.query(`INSERT INTO plan_ack (driver_id, rev) VALUES ($1, $2) ON CONFLICT (driver_id) DO UPDATE SET rev = EXCLUDED.rev, updated_at = now()`, [user.id, rev])
  notify(co, { name: 'ack', driverId: user.username })
  return { ok: true }
}

// ---------------------------------------------------------------- semua (atau satu) bagian sekaligus
const readers = {
  plan: getPlan, drivers: listDrivers, scans: listScans, chats: listChats, tickets: listTickets,
  ack: (db, _co, user) => getAck(db, user),
  team: (db, co, user) => (user.role === 'dispatcher' ? listTeam(db, co) : []),
}

export async function liveState(db, co, user, only = null) {
  const names = only ? [only] : SLICES
  if (only && !SLICES.includes(only)) throw httpError(400, 'bagian tidak dikenal')
  const vals = await Promise.all(names.map((n) => readers[n](db, co, user)))
  return Object.fromEntries(names.map((n, i) => [n, vals[i]]))
}

// apakah perubahan ini relevan untuk pengguna (agar driver tidak menerima kabar tentang driver lain)
export function relevant(change, user) {
  if (user.role === 'dispatcher') return true
  if (user.role === 'cs') return change.name === 'tickets'
  if (change.name === 'plan') return true
  if (change.name === 'team') return false
  return change.driverId === user.username
}
