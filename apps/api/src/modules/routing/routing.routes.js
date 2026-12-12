// /api/route: jarak jalan dari mesin rute kompatibel OSRM (ROUTING_URL di apps/api/.env).
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { routingStatus, table } from './routing.service.js'

export function routingRoutes(env) {
  const r = Router()
  r.get('/status', handle(() => routingStatus(env)))
  r.post('/table', small, handle((req) => table(env, req.body?.points)))
  return r
}
