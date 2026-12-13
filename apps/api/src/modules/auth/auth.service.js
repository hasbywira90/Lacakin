// Login semua role (dispatcher, driver, cs): kata sandi scrypt, sesi di database (hanya hash token yang disimpan), batas percobaan login.
// Rute HTTP ada di auth.routes.js, pemeriksa sesi di auth.middleware.js.
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { httpError } from '../../lib/http.js'

const scrypt = promisify(crypto.scrypt)
const N = 16384, R = 8, P = 1, KEYLEN = 32
export const COOKIE = 'lacakin_sid'
export const IDLE_HOURS = 12       // sesi berakhir bila tidak dipakai 12 jam
export const MAX_DAYS = 7          // dan paling lama 7 hari sejak login
export const MIN_PASSWORD = 10

// ---- kata sandi ----
export async function hashPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw httpError(400, `kata sandi minimal ${MIN_PASSWORD} karakter`)
  const salt = crypto.randomBytes(16)
  const key = await scrypt(pw.normalize('NFKC'), salt, KEYLEN, { N, r: R, p: P })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}
export async function verifyPassword(pw, stored) {
  const [alg, n, r, p, salt, key] = String(stored ?? '').split('$')
  if (alg !== 'scrypt' || !salt || !key) return false
  const want = Buffer.from(key, 'base64')
  const got = await scrypt(String(pw ?? '').normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, { N: Number(n), r: Number(r), p: Number(p) })
  return crypto.timingSafeEqual(got, want)
}
// pembanding untuk nama pengguna yang tidak ada, agar waktu jawab tidak membocorkan keberadaan akun
const DUMMY = await hashPassword('lacakin-dummy-password')

// ---- cookie dan token ----
export const sha = (t) => crypto.createHash('sha256').update(t).digest('hex')
export function readCookie(req, name = COOKIE) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}
export const cookieAttrs = (env, req) => {
  const secure = env.COOKIE_SECURE === '1' || (env.COOKIE_SECURE !== '0' && req.secure)
  return `Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
}

// ---- batas percobaan login (di memori; cukup untuk satu proses) ----
const WINDOW_MS = 15 * 60 * 1000, MAX_PER_USER = 5, MAX_PER_IP = 30
const fails = new Map() // kunci -> [waktu gagal]
const recent = (k, now) => (fails.get(k) ?? []).filter((t) => now - t < WINDOW_MS)
function limited(ip, user, now = Date.now()) {
  return recent(`u:${ip}|${user}`, now).length >= MAX_PER_USER || recent(`i:${ip}`, now).length >= MAX_PER_IP
}
function noteFail(ip, user, now = Date.now()) {
  for (const k of [`u:${ip}|${user}`, `i:${ip}`]) fails.set(k, [...recent(k, now), now])
  if (fails.size > 10000) for (const [k, v] of fails) if (!v.some((t) => now - t < WINDOW_MS)) fails.delete(k)
}
export const _resetLimiter = () => fails.clear()

export const ROLES = ['dispatcher', 'driver', 'cs']
export const publicUser = (u) => ({ id: Number(u.id), username: u.username, name: u.name, role: u.role, vehicle: u.vehicle ?? null, company: { id: u.company_id, name: u.company_name } })

// ---- sesi ----
// periksa nama pengguna dan kata sandi; berhasil -> token sesi baru (hanya hash-nya yang masuk database)
export async function login(db, { username, password, ip }) {
  const user = String(username ?? '').trim().toLowerCase().slice(0, 64)
  const pw = String(password ?? '').slice(0, 256)
  if (limited(ip, user)) throw httpError(429, 'Terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.')
  const { rows } = await db.query(
    `SELECT u.*, c.name AS company_name FROM app_user u JOIN company c ON c.id = u.company_id WHERE u.username = $1`, [user])
  const u = rows[0]
  const okPw = await verifyPassword(pw, u?.password_hash ?? DUMMY)
  if (!u || !okPw || !u.active) { noteFail(ip, user); throw httpError(401, 'Nama pengguna atau kata sandi salah.') }
  const token = crypto.randomBytes(32).toString('base64url')
  await db.query(
    `INSERT INTO user_session (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3))`, [sha(token), u.id, IDLE_HOURS])
  await db.query('UPDATE app_user SET last_login_at = now() WHERE id = $1', [u.id])
  return { token, user: publicUser(u) }
}

export const logout = (db, token) => db.query('DELETE FROM user_session WHERE token_hash = $1', [sha(token)])

// token sah -> pengguna (dan masa sesi digeser); kedaluwarsa, dicabut, atau akun nonaktif -> null
export async function sessionUser(db, token) {
  const { rows } = await db.query(
    `UPDATE user_session s SET last_seen_at = now(),
            expires_at = LEAST(now() + make_interval(hours => $2), s.created_at + make_interval(days => $3))
       FROM app_user u JOIN company c ON c.id = u.company_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.id = s.user_id AND u.active
      RETURNING u.*, c.name AS company_name`, [sha(token), IDLE_HOURS, MAX_DAYS])
  return rows[0] ? { ...publicUser(rows[0]), companyId: rows[0].company_id } : null
}

// hapus sesi kedaluwarsa (dipanggil berkala oleh server.js)
export const purgeSessions = (db) => db.query('DELETE FROM user_session WHERE expires_at < now()')
