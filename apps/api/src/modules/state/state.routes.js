// /api/state?day=YYYY-MM-DD: dokumen pengaturan, order hari itu, jejak keputusan, dan decision_record.
import { Router } from 'express'
import { companyOf, handle } from '../../lib/http.js'
import { loadState } from './state.service.js'

export function stateRoutes(db) {
  const r = Router()
  r.get('/', handle((req) => loadState(db, companyOf(req), req.query.day)))
  return r
}
