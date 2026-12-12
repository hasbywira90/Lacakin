// Jejak keputusan (tabel audit_log): hanya tambah. Database sendiri menolak UPDATE, DELETE, dan TRUNCATE (trigger).
import { httpError } from '../../lib/http.js'
import { str, typeOf } from '../../lib/validate.js'

export const AUDIT_LIMIT = 500 // entri terbaru yang dimuat konsol

const toEntry = (r) => ({ ...(r.extra ?? {}), id: Number(r.id), ts: new Date(r.at).getTime(), who: r.who, scenario: r.scenario ?? undefined, text: r.text, reason: r.reason ?? undefined })

// nama pelaku diambil dari sesi (user), bukan dari isi permintaan
export async function appendEntry(db, co, user, { text, scenario, reason, extra } = {}) {
  if (!str(text, 2000)) throw httpError(400, 'teks wajib (maks 2000 karakter)')
  if (scenario != null && !str(scenario, 80)) throw httpError(400, 'skenario tidak sah')
  if (reason != null && reason !== '' && !str(reason, 1000)) throw httpError(400, 'alasan maks 1000 karakter')
  if (extra != null && typeOf(extra) !== 'object') throw httpError(400, 'extra harus objek')
  const { rows } = await db.query(
    `INSERT INTO audit_log (company_id, user_id, who, scenario, text, reason, extra) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [co, user.id, user.name, scenario ?? null, text, reason || null, extra ? JSON.stringify(extra) : null])
  return toEntry(rows[0])
}

export async function recentEntries(db, co) {
  const { rows } = await db.query('SELECT * FROM audit_log WHERE company_id = $1 ORDER BY id DESC LIMIT $2', [co, AUDIT_LIMIT])
  return rows.map(toEntry)
}
