// /api/agent/:fn: LAKA (chat), draf permintaan tarif (draft), pembacaan balasan vendor (parse), catatan prediksi (predict).
import { Router } from 'express'
import { companyOf, handle, httpError } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { HANDLERS } from './agent.service.js'

export function agentRoutes(env) {
  const r = Router()
  r.post('/:fn', small, handle((req) => {
    const h = Object.hasOwn(HANDLERS, req.params.fn) ? HANDLERS[req.params.fn] : null
    if (!h) throw httpError(404, 'tidak ditemukan')
    return h(env, { ...(req.body ?? {}), company: companyOf(req) }) // perusahaan dari sesi, bukan dari isi permintaan
  }))
  return r
}
