// /api/vision: CCTV AI. Alamat stream (hls) tidak dikirim ke browser.
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { small } from '../../middleware/body.js'
import { chat, extractJson } from '../agent/agent.service.js'
import { CAMERAS, cached, scan } from './vision.service.js'

export function visionRoutes(env) {
  const r = Router()
  const askVision = async (content) => extractJson(await chat(env, [{ role: 'user', content }], { json: true, maxTokens: 800 }))
  r.get('/list', handle(() => ({ cams: CAMERAS.map(({ hls, ...c }) => c), results: cached() })))
  r.post('/scan', small, handle(async (req) => ({ results: await scan(Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null, askVision) })))
  return r
}
