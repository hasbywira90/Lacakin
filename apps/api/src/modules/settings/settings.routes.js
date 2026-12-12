// /api/docs/:key: simpan atau hapus satu dokumen pengaturan perusahaan.
import { Router } from 'express'
import { companyOf, handle } from '../../lib/http.js'
import { json } from '../../middleware/body.js'
import { saveDoc } from './settings.service.js'

export function settingsRoutes(db) {
  const r = Router()
  r.put('/:key', json, handle((req) => saveDoc(db, companyOf(req), req.user.id, req.params.key, req.body?.value)))
  return r
}
