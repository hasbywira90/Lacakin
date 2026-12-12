// /api/orders: unggah order satu hari (unggahan lama tetap tersimpan).
import { Router } from 'express'
import { companyOf, handle } from '../../lib/http.js'
import { json } from '../../middleware/body.js'
import { saveUpload } from './orders.service.js'

export function ordersRoutes(db) {
  const r = Router()
  r.post('/', json, handle((req) => saveUpload(db, companyOf(req), req.user.id, req.body ?? {})))
  return r
}
