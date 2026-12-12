// Titik masuk backend Express. Jalankan dari akar repo: npm run dev (bersama frontend) atau npm start (produksi).
import path from 'node:path'
import { loadEnv, REPO_ROOT } from './env.js'
import { createApp } from './app.js'

const env = loadEnv()
const port = Number(env.PORT) || 8787
const host = env.HOST || '127.0.0.1' // bawaan hanya mesin ini: belum ada autentikasi
const serveDir = process.argv.includes('--serve-frontend') ? path.join(REPO_ROOT, 'frontend', 'dist') : null

createApp(env, { serveDir }).listen(port, host, () => {
  console.log(`Lacakin backend: http://${host}:${port}/api${serveDir ? ` (juga menyajikan ${path.relative(REPO_ROOT, serveDir)})` : ''}`)
})
