// Titik masuk backend Express. Jalankan dari akar repo: npm run dev (bersama frontend) atau npm start (produksi).
import path from 'node:path'
import { loadEnv, REPO_ROOT } from './env.js'
import { createApp } from './app.js'
import { createPool, migrate } from './db.js'
import { purgeSessions } from './auth.js'

const env = loadEnv()
const port = Number(env.PORT) || 8787
const host = env.HOST || '127.0.0.1' // bawaan hanya mesin ini; di server pasang di belakang reverse proxy HTTPS
const serveDir = process.argv.includes('--serve-frontend') ? path.join(REPO_ROOT, 'frontend', 'dist') : null

let db
try {
  db = createPool(env)
  await migrate(db, (m) => console.log(m))
} catch (e) {
  console.error(`Backend tidak bisa mulai: ${e.message}`)
  process.exit(1)
}

const server = createApp(env, { db, serveDir }).listen(port, host, () => {
  console.log(`Lacakin backend: http://${host}:${port}/api${serveDir ? ` (juga menyajikan ${path.relative(REPO_ROOT, serveDir)})` : ''}`)
})
const purge = setInterval(() => purgeSessions(db).catch((e) => console.error('hapus sesi:', e.message)), 60 * 60 * 1000)
purge.unref()

const stop = () => { clearInterval(purge); server.close(() => db.end().finally(() => process.exit(0))) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
