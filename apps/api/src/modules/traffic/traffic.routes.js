// /api/traffic: kecepatan per titik, tile peta lalu lintas langsung, dan insiden (TomTom). Kunci API hanya di server.
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { flow, flowTile, incidents } from './traffic.service.js'

export function trafficRoutes(env) {
  const r = Router()
  r.post('/flow', small, handle((req) => flow(env, req.body?.points)))
  r.get('/incidents', handle((req) => incidents(env, req.query.bbox)))
  // tile PNG: bukan JSON, jadi tidak lewat handle(); galat dikirim sebagai status saja agar peta tetap jalan
  r.get('/tile/:z/:x/:y.png', async (req, res) => {
    try {
      const t = await flowTile(env, req.params.z, req.params.x, req.params.y)
      res.set({ 'Content-Type': t.type, 'Cache-Control': 'private, max-age=120' }).send(t.body)
    } catch (e) { res.status(e.status ?? 502).end() }
  })
  return r
}
