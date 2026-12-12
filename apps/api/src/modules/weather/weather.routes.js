// /api/wx/alerts: peringatan dini BMKG.
import { Router } from 'express'
import { handle } from '../../lib/http.js'
import { fetchAlerts } from './weather.service.js'

export function weatherRoutes() {
  const r = Router()
  r.get('/alerts', handle(() => fetchAlerts()))
  return r
}
