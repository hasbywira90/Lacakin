// /api/health: publik, untuk pemeriksa kesehatan Docker/proxy. Gagal bila database tidak terjangkau.
import { Router } from 'express'
import { handle } from '../../lib/http.js'

export function healthRoutes(db) {
  const r = Router()
  r.get('/', handle(async () => { await db.query('SELECT 1'); return { ok: true } }))
  return r
}
