// Semua data awal konsol dispatcher untuk satu hari, dalam satu panggilan.
import { httpError } from '../../lib/http.js'
import { isDay } from '../../lib/validate.js'
import { recentEntries } from '../audit/audit.service.js'
import { listRecords } from '../decisions/decisions.service.js'
import { latestUpload } from '../orders/orders.service.js'
import { listDocs } from '../settings/settings.service.js'

export async function loadState(db, co, day) {
  if (!isDay(day)) throw httpError(400, 'day harus YYYY-MM-DD')
  const [docs, orders, audit, decisions] = await Promise.all([
    listDocs(db, co), latestUpload(db, co, day), recentEntries(db, co), listRecords(db, co),
  ])
  return { docs, orders, audit, decisions }
}
