// Akun driver dan Customer Service, dikelola dispatcher dari konsol untuk perusahaannya sendiri.
// Dispatcher tidak bisa membuat, mengubah, atau menonaktifkan akun dispatcher lain (itu tetap lewat CLI admin),
// sehingga tidak ada jalan menaikkan hak akses dari konsol. Setiap perubahan tercatat di jejak keputusan.
import crypto from 'node:crypto'
import { tx } from '../../db/index.js'
import { httpError } from '../../lib/http.js'
import { str, typeOf } from '../../lib/validate.js'
import { MIN_PASSWORD, hashPassword } from '../auth/auth.service.js'
import { appendEntry } from '../audit/audit.service.js'
import { notify } from '../live/live.bus.js'

export const TEAM_ROLES = ['driver', 'cs']
const USERNAME = /^[a-z0-9._-]{3,40}$/
const VEHICLE = /^[A-Za-z0-9._-]{1,64}$/
const ROLE_TXT = { driver: 'driver', cs: 'Customer Service' }

// kata sandi acak yang mudah dibacakan: 3 kelompok x 4 karakter tanpa huruf/angka yang mirip (±62 bit)
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'
export function randomPassword() {
  const pick = () => Array.from({ length: 4 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('')
  return `${pick()}-${pick()}-${pick()}`
}

const toMember = (r) => ({ id: r.username, name: r.name, role: r.role, vehicle: r.vehicle ?? null, active: r.active, lastLoginAt: r.last_login_at ? new Date(r.last_login_at).getTime() : null })

export async function listTeam(db, co) {
  const { rows } = await db.query(`SELECT * FROM app_user WHERE company_id = $1 AND role = ANY($2) ORDER BY role, name`, [co, TEAM_ROLES])
  return rows.map(toMember)
}

function checkVehicle(role, v) {
  if (v == null || v === '') return null
  if (role !== 'driver') throw httpError(400, 'hanya akun driver yang punya kendaraan')
  if (typeof v !== 'string' || !VEHICLE.test(v)) throw httpError(400, 'kode kendaraan tidak sah')
  return v
}

// akun anggota tim di perusahaan ini (bukan dispatcher), dikunci untuk diubah
async function member(c, co, username) {
  if (!str(username, 64)) throw httpError(400, 'username tidak sah')
  const { rows } = await c.query(`SELECT * FROM app_user WHERE company_id = $1 AND username = $2 AND role = ANY($3) FOR UPDATE`, [co, username, TEAM_ROLES])
  if (!rows[0]) throw httpError(404, 'akun tidak ditemukan')
  return rows[0]
}

const log = (c, co, user, text) => appendEntry(c, co, user, { text, scenario: 'Akun tim' })

export async function addMember(db, co, user, b) {
  if (typeOf(b) !== 'object') throw httpError(400, 'data akun wajib')
  const username = String(b.username ?? '').trim().toLowerCase()
  const name = String(b.name ?? '').trim()
  if (!USERNAME.test(username)) throw httpError(400, 'username: 3–40 karakter huruf kecil, angka, titik, minus, garis bawah')
  if (!str(name, 80)) throw httpError(400, 'nama wajib (maks 80 karakter)')
  if (!TEAM_ROLES.includes(b.role)) throw httpError(400, 'role harus driver atau cs')
  const vehicle = checkVehicle(b.role, b.vehicle)
  const generated = b.password == null || b.password === ''
  const password = generated ? randomPassword() : b.password
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw httpError(400, `kata sandi minimal ${MIN_PASSWORD} karakter`)
  const hash = await hashPassword(password)
  const m = await tx(db, async (c) => {
    const { rows } = await c.query(
      `INSERT INTO app_user (company_id, username, name, role, vehicle, password_hash, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (username) DO NOTHING RETURNING *`, [co, username, name, b.role, vehicle, hash, user.id])
    if (!rows[0]) throw httpError(409, 'username sudah dipakai, pilih yang lain')
    await log(c, co, user, `Akun ${ROLE_TXT[b.role]} ${username} (${name}) dibuat${vehicle ? `, kendaraan ${vehicle}` : ''}`)
    return toMember(rows[0])
  })
  notify(co, { name: 'team' })
  return { member: m, password: generated ? password : undefined } // kata sandi acak hanya dikirim sekali, saat dibuat
}

export async function updateMember(db, co, user, username, b) {
  if (typeOf(b) !== 'object') throw httpError(400, 'perubahan wajib')
  const m = await tx(db, async (c) => {
    const cur = await member(c, co, username)
    const name = b.name == null ? cur.name : String(b.name).trim()
    if (!str(name, 80)) throw httpError(400, 'nama wajib (maks 80 karakter)')
    const vehicle = b.vehicle === undefined ? cur.vehicle : checkVehicle(cur.role, b.vehicle)
    if (b.active != null && typeof b.active !== 'boolean') throw httpError(400, 'active harus true atau false')
    const active = b.active ?? cur.active
    const { rows } = await c.query('UPDATE app_user SET name = $2, vehicle = $3, active = $4 WHERE id = $1 RETURNING *', [cur.id, name, vehicle, active])
    if (!active) await c.query('DELETE FROM user_session WHERE user_id = $1', [cur.id]) // nonaktif = semua sesinya dicabut
    const what = [
      name !== cur.name && `nama menjadi ${name}`,
      vehicle !== cur.vehicle && (vehicle ? `kendaraan menjadi ${vehicle}` : 'kendaraan dilepas'),
      active !== cur.active && (active ? 'diaktifkan' : 'dinonaktifkan'),
    ].filter(Boolean)
    if (what.length) await log(c, co, user, `Akun ${ROLE_TXT[cur.role]} ${cur.username}: ${what.join(', ')}`)
    return toMember(rows[0])
  })
  notify(co, { name: 'team' })
  notify(co, { name: 'plan' }) // kendaraan driver berubah -> rute yang ia terima ikut berubah
  return { member: m }
}

export async function resetPassword(db, co, user, username, b = {}) {
  const generated = b?.password == null || b.password === ''
  const password = generated ? randomPassword() : b.password
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw httpError(400, `kata sandi minimal ${MIN_PASSWORD} karakter`)
  const hash = await hashPassword(password)
  await tx(db, async (c) => {
    const cur = await member(c, co, username)
    await c.query('UPDATE app_user SET password_hash = $2 WHERE id = $1', [cur.id, hash])
    await c.query('DELETE FROM user_session WHERE user_id = $1', [cur.id]) // kata sandi lama dan semua sesinya tidak berlaku lagi
    await log(c, co, user, `Kata sandi akun ${ROLE_TXT[cur.role]} ${cur.username} diganti`)
  })
  return { password: generated ? password : undefined }
}
