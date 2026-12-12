// PostgreSQL lokal khusus pengembangan, tanpa Docker: cluster pribadi di folder .pgdata/ (diabaikan git), hanya
// mendengar di 127.0.0.1:54329, dengan dua database: lacakin (dev) dan lacakin_test (npm test).
//   node scripts/pg-local.mjs start | stop | status
// Butuh binary PostgreSQL (initdb, pg_ctl) di PATH, atau folder bin-nya di PG_BIN.
// Autentikasi "trust" untuk koneksi lokal: siapa pun di mesin ini bisa masuk. Hanya untuk data dev, jangan untuk data pelanggan.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, '.pgdata')
const PORT = process.env.PG_LOCAL_PORT || '54329'
const exe = (n) => (process.platform === 'win32' ? `${n}.exe` : n)

function binDir() {
  if (process.env.PG_BIN) return process.env.PG_BIN
  if (process.platform === 'win32') {
    const base = 'C:/Program Files/PostgreSQL'
    if (fs.existsSync(base)) {
      const v = fs.readdirSync(base).filter((d) => fs.existsSync(path.join(base, d, 'bin', exe('pg_ctl')))).sort((a, b) => Number(b) - Number(a))[0]
      if (v) return path.join(base, v, 'bin')
    }
  }
  return '' // dari PATH
}
const BIN = binDir()
const run = (n, args, opts = {}) => execFileSync(BIN ? path.join(BIN, exe(n)) : n, args, { stdio: 'pipe', encoding: 'utf8', ...opts })
const running = () => { try { run('pg_ctl', ['status', '-D', DATA]); return true } catch { return false } }
const url = (db) => `postgres://lacakin@127.0.0.1:${PORT}/${db}`

const cmd = process.argv[2] ?? 'start'
if (cmd === 'start') {
  if (!fs.existsSync(path.join(DATA, 'PG_VERSION'))) {
    console.log(`initdb ${path.relative(ROOT, DATA)}/`)
    run('initdb', ['-D', DATA, '-U', 'lacakin', '--auth=trust', '-E', 'UTF8', '--locale=C'])
  }
  if (!running()) {
    // stdio 'ignore': server mewarisi handle proses ini; dengan pipe, pemanggil menunggu selamanya (terutama di Windows)
    run('pg_ctl', ['start', '-D', DATA, '-w', '-l', path.join(DATA, 'server.log'), '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`], { stdio: 'ignore' })
    for (const db of ['lacakin', 'lacakin_test']) {
      try { run('createdb', ['-h', '127.0.0.1', '-p', PORT, '-U', 'lacakin', db]) } catch (e) { if (!/already exists/.test(String(e.stderr))) throw e }
    }
  }
  console.log(`PostgreSQL lokal jalan di 127.0.0.1:${PORT}\n  DATABASE_URL=${url('lacakin')}\n  TEST_DATABASE_URL=${url('lacakin_test')}`)
} else if (cmd === 'stop') {
  if (running()) run('pg_ctl', ['stop', '-D', DATA, '-m', 'fast', '-w'])
  console.log('PostgreSQL lokal berhenti')
} else if (cmd === 'status') {
  console.log(running() ? `jalan di 127.0.0.1:${PORT}` : 'tidak jalan')
} else {
  console.error('pakai: node scripts/pg-local.mjs start | stop | status'); process.exitCode = 1
}
