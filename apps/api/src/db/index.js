// Koneksi PostgreSQL, migrasi (db/migrations/NNN_*.sql), dan transaksi. DATABASE_URL wajib: API tidak punya mode tanpa database.
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { fileURLToPath } from 'node:url'

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations')

export function createPool(env) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di apps/api/.env (lihat apps/api/.env.example)')
  const ssl = env.DATABASE_SSL === '1' ? { rejectUnauthorized: env.DATABASE_SSL_INSECURE !== '1' } : undefined
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL, ssl, max: Number(env.DATABASE_POOL) || 10 })
  pool.on('error', (e) => console.error('PostgreSQL:', e.message)) // koneksi idle yang putus tidak boleh mematikan proses
  return pool
}

// jalankan berkas migrations/NNN_*.sql yang belum tercatat, masing-masing dalam satu transaksi
export async function migrate(pool, log = () => {}) {
  const c = await pool.connect()
  try {
    await c.query('SELECT pg_advisory_lock(727272)') // dua proses yang mulai bersamaan tidak menjalankan migrasi dua kali
    await c.query('CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const done = new Set((await c.query('SELECT name FROM schema_migration')).rows.map((r) => r.name))
    const files = fs.readdirSync(MIGRATIONS).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort()
    for (const f of files) {
      if (done.has(f)) continue
      await c.query('BEGIN')
      try {
        await c.query(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'))
        await c.query('INSERT INTO schema_migration (name) VALUES ($1)', [f])
        await c.query('COMMIT')
        log(`migrasi ${f}`)
      } catch (e) { await c.query('ROLLBACK'); throw new Error(`migrasi ${f} gagal: ${e.message}`) }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(727272)').catch(() => {})
    c.release()
  }
}

// transaksi pendek: fn(client) dijalankan di antara BEGIN dan COMMIT
export async function tx(pool, fn) {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e } finally { c.release() }
}
