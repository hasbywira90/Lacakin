// /api/traffic/flow: kecepatan lalu lintas per titik (TomTom). Kunci API hanya di server.
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { flow } from './traffic.service.js'

export function trafficRoutes(env) {
  const r = Router()
  r.post('/flow', small, handle((req) => flow(env, req.body?.points)))
  return r
}
