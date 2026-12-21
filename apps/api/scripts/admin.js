// CLI admin: migrasi, perusahaan, akun, dan data awal. Tidak ada pendaftaran mandiri di aplikasi.
// Akun driver dan CS juga bisa dibuat dispatcher dari konsol (halaman Pengemudi); akun dispatcher hanya lewat CLI ini.
//   npm run admin -- migrate
//   npm run admin -- company add <id> "<nama>"
//   npm run admin -- user add <perusahaan> <username> "<nama>" [dispatcher|driver|cs] [kendaraan]
//                                                                    kata sandi dibaca dari stdin atau dibuat acak
//   npm run admin -- user password <username>                       ganti kata sandi (stdin atau acak); semua sesi dicabut
//   npm run admin -- user disable|enable <username>                  menonaktifkan juga mencabut semua sesi
//   npm run admin -- user list
//   npm run admin -- seed-demo                                       perusahaan demo a dan b: dispatcher, CS, dan driver demo
// Kata sandi acak hanya ditampilkan sekali di terminal ini; simpan di pengelola kata sandi.
import crypto from 'node:crypto'
import { loadEnv } from '../src/config/env.js'
import { createPool, migrate } from '../src/db/index.js'
import { hashPassword, MIN_PASSWORD } from '../src/modules/auth/auth.service.js'

const [cmd, sub, ...rest] = process.argv.slice(2)
const env = loadEnv()
const db = createPool(env)
const die = (m) => { console.error(m); process.exitCode = 1 }

const readStdin = async () => {
  if (process.stdin.isTTY) return ''
  let s = ''
  for await (const ch of process.stdin) s += ch
  return s.split(/\r?\n/)[0]
}
const newPassword = async () => {
  const given = await readStdin()
  if (given) return { pw: given, shown: false }
  return { pw: crypto.randomBytes(15).toString('base64url'), shown: true } // 20 karakter acak
}

async function addCompany(id, name) {
  if (!/^[a-z0-9-]{1,32}$/.test(id ?? '') || !name) return die('pakai: company add <id huruf-kecil> "<nama>"')
  await db.query('INSERT INTO company (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name', [id, name])
  console.log(`perusahaan ${id}: ${name}`)
}
const ROLES = ['dispatcher', 'driver', 'cs']
async function addUser(co, username, name, pwOverride, role = 'dispatcher', vehicle = null) {
  if (!co || !username || !name) return die('pakai: user add <perusahaan> <username> "<nama>" [dispatcher|driver|cs] [kendaraan]')
  if (!ROLES.includes(role)) return die('role harus dispatcher, driver, atau cs')
  if (vehicle && role !== 'driver') return die('hanya driver yang punya kendaraan')
  const u = username.toLowerCase()
  if (!/^[a-z0-9._-]{3,40}$/.test(u)) return die('username: 3–40 karakter huruf kecil, angka, titik, minus, garis bawah')
  if (!(await db.query('SELECT 1 FROM company WHERE id = $1', [co])).rowCount) return die(`perusahaan ${co} belum ada (company add dulu)`)
  const { pw, shown } = pwOverride ? { pw: pwOverride, shown: true } : await newPassword()
  if (pw.length < MIN_PASSWORD) return die(`kata sandi minimal ${MIN_PASSWORD} karakter`)
  const r = await db.query(`INSERT INTO app_user (company_id, username, name, role, vehicle, password_hash) VALUES ($1, $2, $3, $4, $5, $6)
                            ON CONFLICT (username) DO NOTHING RETURNING id`, [co, u, name, role, vehicle || null, await hashPassword(pw)])
  if (!r.rowCount) return die(`username ${u} sudah dipakai`)
  console.log(`${role} ${u} (${name}${vehicle ? `, ${vehicle}` : ''}) di perusahaan ${co}${shown ? `\n  kata sandi: ${pw}` : ''}`)
}

try {
  await migrate(db, (m) => console.log(m))
  if (cmd === 'migrate') console.log('skema terbaru')
  else if (cmd === 'company' && sub === 'add') await addCompany(rest[0], rest[1])
  else if (cmd === 'user' && sub === 'add') await addUser(rest[0], rest[1], rest[2], null, rest[3] ?? 'dispatcher', rest[4] ?? null)
  else if (cmd === 'user' && sub === 'password') {
    const u = (rest[0] ?? '').toLowerCase()
    const { pw, shown } = await newPassword()
    if (pw.length < MIN_PASSWORD) die(`kata sandi minimal ${MIN_PASSWORD} karakter`)
    else {
      const r = await db.query('UPDATE app_user SET password_hash = $2 WHERE username = $1 RETURNING id', [u, await hashPassword(pw)])
      if (!r.rowCount) die(`username ${u} tidak ada`)
      else { await db.query('DELETE FROM user_session WHERE user_id = $1', [r.rows[0].id]); console.log(`kata sandi ${u} diganti; semua sesinya dicabut${shown ? `\n  kata sandi: ${pw}` : ''}`) }
    }
  } else if (cmd === 'user' && (sub === 'disable' || sub === 'enable')) {
    const u = (rest[0] ?? '').toLowerCase()
    const r = await db.query('UPDATE app_user SET active = $2 WHERE username = $1 RETURNING id', [u, sub === 'enable'])
    if (!r.rowCount) die(`username ${u} tidak ada`)
    else { if (sub === 'disable') await db.query('DELETE FROM user_session WHERE user_id = $1', [r.rows[0].id]); console.log(`${u} ${sub === 'enable' ? 'aktif' : 'nonaktif'}`) }
  } else if (cmd === 'user' && sub === 'list') {
    const { rows } = await db.query('SELECT company_id, username, name, role, vehicle, active, last_login_at FROM app_user ORDER BY company_id, role, username')
    for (const r of rows) console.log(`${r.company_id}\t${r.role}\t${r.username}\t${r.name}${r.vehicle ? ` (${r.vehicle})` : ''}\t${r.active ? 'aktif' : 'nonaktif'}\t${r.last_login_at?.toISOString() ?? '-'}`)
  } else if (cmd === 'seed-demo') {
    // perusahaan demo (fixture uji di packages/core/test/fixtures): hanya akun yang dibuat di sini. Data hub, armada, vendor,
    // dan order perusahaan masuk lewat unggahan di aplikasi (contoh berkasnya di docs/data-simulasi).
    const { COMPANIES } = await import(new URL('../../../packages/core/test/fixtures/load.mjs', import.meta.url))
    for (const [id, c] of Object.entries(COMPANIES)) {
      await addCompany(id, c.meta.name)
      // SEED_PASSWORD (opsional, hanya untuk mesin dev) dipakai untuk semua akun demo; tanpa itu tiap akun dapat kata sandi acak
      const accounts = [
        { username: id === 'a' ? 'dispatcher' : `dispatcher-${id}`, name: `Dispatcher ${c.meta.short ?? id.toUpperCase()}`, role: 'dispatcher' },
        ...(c.CS_ACCOUNT ? [{ username: c.CS_ACCOUNT.id, name: c.CS_ACCOUNT.name, role: 'cs' }] : []),
        ...(c.DRIVERS ?? []).map((d) => ({ username: d.id, name: d.name, role: 'driver', vehicle: d.vehicle })),
      ]
      for (const a of accounts) {
        if ((await db.query('SELECT 1 FROM app_user WHERE username = $1', [a.username])).rowCount) { console.log(`${a.username} sudah ada, dilewati`); continue }
        await addUser(id, a.username, a.name, env.SEED_PASSWORD || crypto.randomBytes(15).toString('base64url'), a.role, a.vehicle ?? null)
      }
    }
  } else {
    die('perintah: migrate | company add | user add|password|disable|enable|list | seed-demo (lihat komentar di apps/api/scripts/admin.js)')
  }
} catch (e) {
  die(`galat: ${e.message}`)
} finally {
  await db.end()
}
