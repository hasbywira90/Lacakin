// Data konsol dispatcher per perusahaan: pengaturan dan data induk (dokumen), order harian, decision_record, dan
// jejak keputusan. Perusahaan SELALU dari sesi (req.user.companyId), tidak pernah dari isi permintaan.
import { mergeRecords } from '@lacakin/core/savings.js'
import { tx } from './db.js'

const httpError = (status, message) => Object.assign(new Error(message), { status })
const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (d) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`))

// kunci dokumen yang boleh disimpan dan jenis nilainya; null berarti hapus (kembali ke bawaan)
export const DOC_KEYS = {
  shadow: 'boolean',          // mode bayangan menyala?
  actual: 'object',           // keputusan nyata yang diunggah { assign, name, ts, simulated }
  clientTariffs: 'object',    // tarif klien per order { map, simulated }
  costAssump: 'object',       // asumsi biaya (dipakai margin dan solver)
  scoreWeights: 'object',     // bobot skor keandalan vendor
  tariffThreshold: 'number',  // ambang peringatan kenaikan tarif
  quotes: 'array',            // buku tarif vendor
  vendorEvents: 'array',      // kejadian pengiriman dan balasan vendor
  locations: 'object',        // master lokasi pelanggan
  fleet: 'array',             // armada yang diimpor (kosong = contoh dari berkas perusahaan)
  vendors: 'array',           // vendor dan kartu tarif yang diimpor atau diperbarui
}
const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

const str = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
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
function checkRecord(r) {
  if (!r || typeof r !== 'object' || !str(r.id, 200) || !isDay(r.day) || !str(r.orderId, 64) || r.id !== `${r.day}|${r.orderId}`) throw httpError(400, 'decision_record tidak sah')
  if (!Number.isSafeInteger(r.chosenAt) || r.chosenAt < 0) throw httpError(400, 'decision_record: chosenAt harus waktu (ms)') // dipakai untuk urutan di /api/state
}

const auditOut = (r) => ({ ...(r.extra ?? {}), id: Number(r.id), ts: new Date(r.at).getTime(), who: r.who, scenario: r.scenario ?? undefined, text: r.text, reason: r.reason ?? undefined })

export function dataRoutes(app, db, { json, small }) {
  const ok = (fn) => async (req, res) => res.json(await fn(req, req.user.companyId))

  // semua data awal konsol untuk satu hari dalam satu panggilan
  app.get('/api/state', ok(async (req, co) => {
    const day = req.query.day
    if (!isDay(day)) throw httpError(400, 'day harus YYYY-MM-DD')
    const [docs, ord, audit, dec] = await Promise.all([
      db.query('SELECT key, value FROM company_doc WHERE company_id = $1', [co]),
      db.query(`SELECT o.id, o.day::text AS day, o.source_name, o.simulated, o.orders, o.uploaded_at, u.name AS by
                  FROM order_upload o LEFT JOIN app_user u ON u.id = o.uploaded_by
                 WHERE o.company_id = $1 AND o.day = $2 ORDER BY o.id DESC LIMIT 1`, [co, day]),
      db.query('SELECT * FROM audit_log WHERE company_id = $1 ORDER BY id DESC LIMIT 500', [co]),
      db.query(`SELECT data FROM decision_record WHERE company_id = $1 ORDER BY (data->>'chosenAt')::bigint DESC NULLS LAST LIMIT 5000`, [co]),
    ])
    const o = ord.rows[0]
    return {
      docs: Object.fromEntries(docs.rows.map((r) => [r.key, r.value])),
      orders: o ? { id: Number(o.id), day: o.day, name: o.source_name, simulated: o.simulated, orders: o.orders, uploadedAt: new Date(o.uploaded_at).getTime(), by: o.by } : null,
      audit: audit.rows.map(auditOut),
      decisions: dec.rows.map((r) => r.data).reverse(),
    }
  }))

  app.put('/api/docs/:key', json, ok(async (req, co) => {
    const key = req.params.key
    if (!Object.hasOwn(DOC_KEYS, key)) throw httpError(404, 'kunci tidak dikenal')
    const value = req.body?.value
    if (value === null || value === undefined) {
      await db.query('DELETE FROM company_doc WHERE company_id = $1 AND key = $2', [co, key])
      return { ok: true, deleted: true }
    }
    if (typeOf(value) !== DOC_KEYS[key]) throw httpError(400, `${key} harus ${DOC_KEYS[key]}`)
    await db.query(
      `INSERT INTO company_doc (company_id, key, value, updated_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (company_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [co, key, JSON.stringify(value), req.user.id])
    return { ok: true }
  }))

  // unggahan order satu hari; unggahan lama tetap tersimpan
  app.post('/api/orders', json, ok(async (req, co) => {
    const { day, name, simulated, orders } = req.body ?? {}
    if (!isDay(day)) throw httpError(400, 'day harus YYYY-MM-DD')
    if (!str(name, 200)) throw httpError(400, 'nama sumber wajib')
    if (typeof simulated !== 'boolean') throw httpError(400, 'simulated wajib true/false')
    if (!Array.isArray(orders) || orders.length > 2000) throw httpError(400, 'orders harus larik (maks 2000)')
    orders.forEach(checkOrder)
    if (new Set(orders.map((o) => o.id)).size !== orders.length) throw httpError(400, 'order_id duplikat')
    const { rows } = await db.query(
      `INSERT INTO order_upload (company_id, day, source_name, simulated, n_orders, orders, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [co, day, name, simulated, orders.length, JSON.stringify(orders), req.user.id])
    return { id: Number(rows[0].id) }
  }))

  // jejak keputusan: hanya tambah; nama pelaku diambil dari sesi
  app.post('/api/audit', small, ok(async (req, co) => {
    const { text, scenario, reason, extra } = req.body ?? {}
    if (!str(text, 2000)) throw httpError(400, 'teks wajib (maks 2000 karakter)')
    if (scenario != null && !str(scenario, 80)) throw httpError(400, 'skenario tidak sah')
    if (reason != null && reason !== '' && !str(reason, 1000)) throw httpError(400, 'alasan maks 1000 karakter')
    if (extra != null && typeOf(extra) !== 'object') throw httpError(400, 'extra harus objek')
    const { rows } = await db.query(
      `INSERT INTO audit_log (company_id, user_id, who, scenario, text, reason, extra) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [co, req.user.id, req.user.name, scenario ?? null, text, reason || null, extra ? JSON.stringify(extra) : null])
    return auditOut(rows[0])
  }))

  // decision_record: digabung di server dengan aturan yang sama dengan browser (core/savings.js mergeRecords)
  app.post('/api/decisions', json, ok(async (req, co) => {
    const incoming = req.body?.records
    if (!Array.isArray(incoming) || incoming.length > 5000) throw httpError(400, 'records harus larik (maks 5000)')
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
  }))

  // hanya catatan simulasi yang boleh dihapus; catatan nyata adalah bukti pilot
  app.delete('/api/decisions', ok(async (req, co) => {
    if (req.query.simulated !== '1') throw httpError(400, 'Hanya catatan simulasi yang boleh dihapus (?simulated=1)')
    const { rowCount } = await db.query('DELETE FROM decision_record WHERE company_id = $1 AND simulated', [co])
    return { deleted: rowCount }
  }))
}
