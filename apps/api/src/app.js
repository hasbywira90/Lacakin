// Aplikasi Express Lacakin: merangkai middleware dan modul. Logika ada di modules/<fitur>/<fitur>.service.js,
// rute HTTP di modules/<fitur>/<fitur>.routes.js. Semua rute di bawah /api.
// Urutan penting: rute publik (health, auth) -> requireSession -> /api/live (semua role, disaring per role)
// -> requireRole('dispatcher') -> modul konsol dispatcher. Data selalu perusahaan sesi.
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { apiNotFound, errorHandler } from './middleware/errors.js'
import { noStore, sameOrigin, securityHeaders } from './middleware/security.js'
import { requireRole, requireSession } from './modules/auth/auth.middleware.js'
import { authRoutes } from './modules/auth/auth.routes.js'
import { healthRoutes } from './modules/health/health.routes.js'
import { stateRoutes } from './modules/state/state.routes.js'
import { settingsRoutes } from './modules/settings/settings.routes.js'
import { ordersRoutes } from './modules/orders/orders.routes.js'
import { auditRoutes } from './modules/audit/audit.routes.js'
import { decisionsRoutes } from './modules/decisions/decisions.routes.js'
import { agentRoutes } from './modules/agent/agent.routes.js'
import { knowledgeRoutes } from './modules/knowledge/knowledge.routes.js'
import { visionRoutes } from './modules/vision/vision.routes.js'
import { weatherRoutes } from './modules/weather/weather.routes.js'
import { trafficRoutes } from './modules/traffic/traffic.routes.js'
import { routingRoutes, routeGeometryRoutes } from './modules/routing/routing.routes.js'
import { liveRoutes } from './modules/live/live.routes.js'
import { teamRoutes } from './modules/team/team.routes.js'

// env: variabel lingkungan (kunci API dll.). opts.db: pg.Pool (wajib). opts.serveDir: folder hasil build web (opsional).
export function createApp(env, { db, serveDir = null } = {}) {
  if (!db) throw new Error('createApp butuh koneksi database (opts.db)')
  const app = express()
  app.disable('x-powered-by')
  if (env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY) // di belakang Caddy/nginx: IP dan https asli
  app.use(securityHeaders)
  app.use('/api', noStore, sameOrigin(env))

  // ---- publik ----
  app.use('/api/health', healthRoutes(db))
  app.use('/api/auth', authRoutes(db, env)) // login, logout; /me memeriksa sesinya sendiri

  // ---- semua /api di bawah ini butuh sesi ----
  app.use('/api', requireSession(db))
  app.use('/api/live', liveRoutes(db)) // dispatcher, driver, dan CS; isi disaring menurut role
  app.use('/api/route', routeGeometryRoutes(env)) // bentuk jalan: dispatcher dan driver

  // ---- konsol dispatcher: driver dan CS ditolak (403) ----
  app.use('/api', requireRole('dispatcher'))
  app.use('/api/team', teamRoutes(db))
  app.use('/api/state', stateRoutes(db))
  app.use('/api/docs', settingsRoutes(db))
  app.use('/api/orders', ordersRoutes(db))
  app.use('/api/audit', auditRoutes(db))
  app.use('/api/decisions', decisionsRoutes(db))
  app.use('/api/agent', agentRoutes(env))
  app.use('/api/kb', knowledgeRoutes())
  app.use('/api/vision', visionRoutes(env))
  app.use('/api/wx', weatherRoutes())
  app.use('/api/traffic', trafficRoutes(env))
  app.use('/api/route', routingRoutes(env))
  app.use('/api', apiNotFound)

  // ---- hasil build web (opsional, satu server di produksi) ----
  if (serveDir && fs.existsSync(path.join(serveDir, 'index.html'))) {
    app.use(express.static(serveDir))
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(serveDir, 'index.html')) : next()))
  }

  app.use(errorHandler)
  return app
}
