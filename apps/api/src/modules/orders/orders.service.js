// Order harian per perusahaan (tabel order_upload). Setiap unggahan disimpan; yang terakhir per hari berlaku.
// Validasi isi CSV per baris tetap di browser (@lacakin/core/ingest); server memeriksa bentuk dan batas nilai.
import { httpError } from '../../lib/http.js'
import { isDay, num, str } from '../../lib/validate.js'

export const MAX_ORDERS = 2000

function checkOrder(o, i) {
  const bad = (f) => { throw httpError(400, `order ke-${i + 1}: ${f} tidak sah`) }
  if (!o || typeof o !== 'object') bad('isi')
  if (!str(o.id, 64)) bad('id')
  if (!str(o.hub, 64)) bad('hub')
  if (!str(o.client, 120)) bad('klien')
  if (!num(o.kg, 0.001, 15000)) bad('kg')
  if (!num(o.deadline, 9, 22)) bad('batas_jam')
  if (o.dest != null && typeof o.dest !== 'string') bad('tujuan')
  if (o.pos != null && !(Array.isArray(o.pos) && o.pos.length === 2 && num(o.pos[0], -90, 90) && num(o.pos[1], -180, 180))) bad('koordinat')
}

export async function saveUpload(db, co, userId, { day, name, simulated, orders } = {}) {
  if (!isDay(day)) throw httpError(400, 'day harus YYYY-MM-DD')
  if (!str(name, 200)) throw httpError(400, 'nama sumber wajib')
  if (typeof simulated !== 'boolean') throw httpError(400, 'simulated wajib true/false')
  if (!Array.isArray(orders) || orders.length > MAX_ORDERS) throw httpError(400, `orders harus larik (maks ${MAX_ORDERS})`)
  orders.forEach(checkOrder)
  if (new Set(orders.map((o) => o.id)).size !== orders.length) throw httpError(400, 'order_id duplikat')
  const { rows } = await db.query(
    `INSERT INTO order_upload (company_id, day, source_name, simulated, n_orders, orders, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [co, day, name, simulated, orders.length, JSON.stringify(orders), userId])
  return { id: Number(rows[0].id) }
}

// unggahan terakhir untuk satu hari, atau null
export async function latestUpload(db, co, day) {
  const { rows } = await db.query(
    `SELECT o.id, o.day::text AS day, o.source_name, o.simulated, o.orders, o.uploaded_at, u.name AS by
       FROM order_upload o LEFT JOIN app_user u ON u.id = o.uploaded_by
      WHERE o.company_id = $1 AND o.day = $2 ORDER BY o.id DESC LIMIT 1`, [co, day])
  const o = rows[0]
  return o ? { id: Number(o.id), day: o.day, name: o.source_name, simulated: o.simulated, orders: o.orders, uploadedAt: new Date(o.uploaded_at).getTime(), by: o.by } : null
}
