// /api/route: jarak jalan dan bentuk jalan per ruas dari mesin rute kompatibel OSRM (ROUTING_URL di apps/api/.env).
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { routingStatus, table, geometry } from './routing.service.js'

export function routingRoutes(env) {
  const r = Router()
  r.get('/status', handle(() => routingStatus(env)))
  r.post('/table', small, handle((req) => table(env, req.body?.points)))
  return r
}

// bentuk jalan per ruas: juga untuk aplikasi driver (rute driver sendiri), jadi dipasang sebelum gerbang role dispatcher
export function routeGeometryRoutes(env) {
  const r = Router()
  r.post('/geometry', small, handle((req) => geometry(env, req.body?.legs)))
  return r
}
