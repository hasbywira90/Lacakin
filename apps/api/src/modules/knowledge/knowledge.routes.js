// /api/kb: dokumen perusahaan untuk LAKA (daftar, unggah, hapus). Hanya folder perusahaan sesi yang terbaca.
import { Router } from 'express'
import { companyOf, handle } from '../../lib/http.js'
import { big, small } from '../../middleware/body.js'
import { deleteDoc, listDocs, saveDoc } from './knowledge.service.js'

export function knowledgeRoutes() {
  const r = Router()
  r.get('/list', handle((req) => ({ docs: listDocs(companyOf(req)) })))
  r.post('/upload', big, handle((req) => ({ saved: saveDoc(req.body?.name, req.body?.text, companyOf(req)) })))
  r.post('/delete', small, handle((req) => { deleteDoc(req.body?.name, companyOf(req)); return { ok: true } }))
  return r
}
