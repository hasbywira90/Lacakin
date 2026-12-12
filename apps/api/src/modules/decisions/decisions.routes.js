// /api/decisions: simpan decision_record (digabung), hapus catatan simulasi.
import { Router } from 'express'
import { companyOf, handle, httpError } from '../../lib/http.js'
import { json } from '../../middleware/body.js'
import { deleteSimulated, saveRecords } from './decisions.service.js'

export function decisionsRoutes(db) {
  const r = Router()
  r.post('/', json, handle((req) => saveRecords(db, companyOf(req), req.body?.records)))
  r.delete('/', handle((req) => {
    if (req.query.simulated !== '1') throw httpError(400, 'Hanya catatan simulasi yang boleh dihapus (?simulated=1)')
    return deleteSimulated(db, companyOf(req))
  }))
  return r
}
