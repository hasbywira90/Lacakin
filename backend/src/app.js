// Aplikasi Express Lacakin. Semua rute di bawah /api; frontend (React + Vite) memanggilnya lewat proksi Vite saat
// pengembangan, atau dari asal yang sama bila backend menyajikan hasil build frontend (npm start).
// Semua /api kecuali /api/auth/login dan /api/health butuh sesi dispatcher; data selalu dibatasi pada perusahaan sesi.
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { HANDLERS, chat, extractJson } from './agent.js'
import { listDocs, saveDoc, deleteDoc } from './kb.js'
import { CAMERAS, scan, cached } from './vision.js'
import { flow as flowTraffic } from './traffic.js'
import { routingStatus, table as routeTable } from './routing.js'
import { authRoutes, sameOrigin } from './auth.js'
import { dataRoutes } from './data.js'

const httpError = (status, message) => Object.assign(new Error(message), { status })
const company = (req) => req.user.companyId // perusahaan dari sesi login, tidak pernah dari browser

// env: variabel lingkungan (kunci API dll.). opts.db: pg.Pool (wajib). opts.serveDir: folder hasil build frontend (opsional).
export function createApp(env, { db, serveDir = null } = {}) {
  if (!db) throw new Error('createApp butuh koneksi database (opts.db)')
  const app = express()
  app.disable('x-powered-by')
  if (env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY) // di belakang Caddy/nginx: IP dan https asli
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'same-origin')
    next()
  })
  const small = express.json({ limit: '20kb' }), big = express.json({ limit: '3mb' }), json = express.json({ limit: '2mb' })
  const ok = (fn) => async (req, res) => res.json(await fn(req)) // Express 5 meneruskan galat async ke penangan galat

  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next() })
  app.use('/api', sameOrigin(env))
  app.get('/api/health', ok(async () => { await db.query('SELECT 1'); return { ok: true } }))
  authRoutes(app, db, env, { json: small }) // setelah ini, semua /api butuh sesi
  dataRoutes(app, db, { json, small })

  // ---- agen LLM: LAKA, draf tarif, pembacaan balasan vendor, catatan prediksi ----
  app.post('/api/agent/:fn', small, ok((req) => {
    const h = Object.hasOwn(HANDLERS, req.params.fn) ? HANDLERS[req.params.fn] : null
    if (!h) throw httpError(404, 'tidak ditemukan')
    return h(env, { ...(req.body ?? {}), company: company(req) })
  }))

  // ---- dokumen perusahaan untuk LAKA ----
  app.get('/api/kb/list', ok((req) => ({ docs: listDocs(company(req)) })))
  app.post('/api/kb/upload', big, ok((req) => ({ saved: saveDoc(req.body?.name, req.body?.text, company(req)) })))
  app.post('/api/kb/delete', small, ok((req) => { deleteDoc(req.body?.name, company(req)); return { ok: true } }))

  // ---- CCTV AI ----
  const askVision = async (content) => extractJson(await chat(env, [{ role: 'user', content }], { json: true, maxTokens: 800 }))
  app.get('/api/vision/list', ok(() => ({ cams: CAMERAS.map(({ hls, ...c }) => c), results: cached() })))
  app.post('/api/vision/scan', small, ok(async (req) => ({ results: await scan(Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null, askVision) })))

  // ---- peringatan dini BMKG: diteruskan lewat server karena BMKG tidak selalu mengirim header CORS ----
  app.get('/api/wx/alerts', ok(async () => {
    const r = await fetch('https://www.bmkg.go.id/alerts/nowcast/id', { signal: AbortSignal.timeout(10000) })
    if (!r.ok) throw httpError(502, `BMKG ${r.status}`)
    return { xml: await r.text() }
  }))

  // ---- lalu lintas langsung (TomTom) ----
  app.post('/api/traffic/flow', small, ok((req) => flowTraffic(env, req.body?.points)))

  // ---- jarak jalan (mesin rute kompatibel OSRM; ROUTING_URL di backend/.env) ----
  app.get('/api/route/status', ok(() => routingStatus(env)))
  app.post('/api/route/table', small, ok((req) => routeTable(env, req.body?.points)))

  app.use('/api', (_req, res) => res.status(404).json({ error: 'tidak ditemukan' }))

  // ---- hasil build frontend (opsional, untuk satu server di produksi) ----
  if (serveDir && fs.existsSync(path.join(serveDir, 'index.html'))) {
    app.use(express.static(serveDir))
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(serveDir, 'index.html')) : next()))
  }

  // ---- galat: selalu JSON { error } dengan status yang jelas ----
  app.use((err, _req, res, _next) => { // eslint-disable-line no-unused-vars
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'terlalu besar' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'badan permintaan bukan JSON yang sah' })
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500
    res.status(status).json({ error: err.message || 'galat server' })
  })
  return app
}
