// /api/audit: tambah satu entri jejak keputusan.
import { Router } from 'express'
import { companyOf, handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { appendEntry } from './audit.service.js'

export function auditRoutes(db) {
  const r = Router()
  r.post('/', small, handle((req) => appendEntry(db, companyOf(req), req.user, req.body ?? {})))
  return r
}
