// Pengaturan dan data induk perusahaan, satu dokumen JSON per kunci (tabel company_doc).
import { httpError } from '../../lib/http.js'
import { typeOf } from '../../lib/validate.js'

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
  hubs: 'array',              // hub dan depo yang diunggah: [{ id, name, short, pos }]
  clients: 'array',           // klien dan penalti telat per jam: [{ name, penalty }]
  opsAssump: 'object',        // asumsi operasional solver (kecepatan, waktu bongkar, jam berangkat, ...)
  guideSetupHidden: 'boolean', // panduan persiapan awal disembunyikan dispatcher
  fleet: 'array',             // armada yang diimpor
  vendors: 'array',           // vendor dan kartu tarif yang diimpor atau diperbarui
  pilot: 'object',            // pilot bayangan: { start, weeks, h4, h5 }
  frozenPlan: 'object',       // usulan yang dibekukan saat disetujui: { day, assign, scenario, at, by }
}

export async function listDocs(db, co) {
  const { rows } = await db.query('SELECT key, value FROM company_doc WHERE company_id = $1', [co])
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

export async function saveDoc(db, co, userId, key, value) {
  if (!Object.hasOwn(DOC_KEYS, key)) throw httpError(404, 'kunci tidak dikenal')
  if (value === null || value === undefined) {
    await db.query('DELETE FROM company_doc WHERE company_id = $1 AND key = $2', [co, key])
    return { ok: true, deleted: true }
  }
  if (typeOf(value) !== DOC_KEYS[key]) throw httpError(400, `${key} harus ${DOC_KEYS[key]}`)
  await db.query(
    `INSERT INTO company_doc (company_id, key, value, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
    [co, key, JSON.stringify(value), userId])
  return { ok: true }
}
