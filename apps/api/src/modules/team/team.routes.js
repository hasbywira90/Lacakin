// /api/team: akun driver dan Customer Service perusahaan ini (khusus dispatcher, dijaga di app.js).
import { Router } from 'express'
import { small } from '../../middleware/body.js'
import { companyOf, handle } from '../../lib/http.js'
import { addMember, listTeam, resetPassword, updateMember } from './team.service.js'

export function teamRoutes(db) {
  const r = Router()
  r.get('/', handle(async (req) => ({ members: await listTeam(db, companyOf(req)) })))
  r.post('/', small, handle((req) => addMember(db, companyOf(req), req.user, req.body)))
  r.patch('/:username', small, handle((req) => updateMember(db, companyOf(req), req.user, req.params.username, req.body)))
  r.post('/:username/password', small, handle((req) => resetPassword(db, companyOf(req), req.user, req.params.username, req.body)))
  return r
}
