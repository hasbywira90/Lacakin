// decision_record per order per hari: digabung di server dengan aturan yang sama dengan browser
// (mergeRecords dari @lacakin/core), sehingga baseline yang sudah tercatat tidak tertimpa.
import { mergeRecords } from '@lacakin/core/pricing/savings.js'
import { tx } from '../../db/index.js'
import { httpError } from '../../lib/http.js'
import { isDay, str } from '../../lib/validate.js'

export const MAX_RECORDS = 5000

function checkRecord(r) {
  if (!r || typeof r !== 'object' || !str(r.id, 200) || !isDay(r.day) || !str(r.orderId, 64) || r.id !== `${r.day}|${r.orderId}`) throw httpError(400, 'decision_record tidak sah')
  if (!Number.isSafeInteger(r.chosenAt) || r.chosenAt < 0) throw httpError(400, 'decision_record: chosenAt harus waktu (ms)') // dipakai untuk urutan
}

export async function saveRecords(db, co, incoming) {
  if (!Array.isArray(incoming) || incoming.length > MAX_RECORDS) throw httpError(400, `records harus larik (maks ${MAX_RECORDS})`)
  incoming.forEach(checkRecord)
  if (!incoming.length) return { saved: 0 }
  return tx(db, async (c) => {
    const ids = incoming.map((r) => r.id)
    const old = (await c.query('SELECT data FROM decision_record WHERE company_id = $1 AND id = ANY($2) FOR UPDATE', [co, ids])).rows.map((r) => r.data)
    const merged = mergeRecords(old, incoming).filter((r) => ids.includes(r.id))
    for (const r of merged) {
      await c.query(
        `INSERT INTO decision_record (company_id, id, day, order_id, simulated, data) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (company_id, id) DO UPDATE SET data = EXCLUDED.data, simulated = EXCLUDED.simulated, updated_at = now()`,
        [co, r.id, r.day, r.orderId, !!r.simulated, JSON.stringify(r)])
    }
    return { saved: merged.length }
  })
}

// hanya catatan simulasi yang boleh dihapus; catatan nyata adalah bukti pilot
export async function deleteSimulated(db, co) {
  const { rowCount } = await db.query('DELETE FROM decision_record WHERE company_id = $1 AND simulated', [co])
  return { deleted: rowCount }
}

// catatan terbaru (maks MAX_RECORDS), urut dari yang terlama
export async function listRecords(db, co) {
  const { rows } = await db.query(
    `SELECT data FROM decision_record WHERE company_id = $1 ORDER BY (data->>'chosenAt')::bigint DESC NULLS LAST LIMIT $2`, [co, MAX_RECORDS])
  return rows.map((r) => r.data).reverse()
}
