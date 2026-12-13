// Kejadian vendor NYATA dari CSV (Tahap 4): pengiriman (janji vs tiba) dan permintaan tarif (minta vs balas).
// Kolom: vendor, order_id, janji_tiba, tiba, minta_tarif, balas_tarif. Satu baris berisi bagian pengiriman,
// bagian permintaan tarif, atau keduanya. Waktu dalam waktu setempat (WIB): "2026-12-01 14:30" atau "01/12/2026 14:30".
// Begitu ada kejadian nyata, skor keandalan hanya memakai data nyata; contoh simulasi diabaikan (pickReal).
import { parseCsv } from '../ingest/validate.js'

export const EVENT_COLUMNS = ['vendor', 'order_id', 'janji_tiba', 'tiba', 'minta_tarif', 'balas_tarif']
export const MAX_EVENTS = 20000

const unquote = (s) => String(s ?? '').trim().replace(/^"(.*)"$/, '$1').trim()
const pad = (n) => String(n).padStart(2, '0')
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` }

// "2026-12-01 14:30", "2026-12-01T14:30", "01/12/2026 14:30" (waktu setempat) -> ms; kosong -> null; salah -> NaN
export function parseWhen(text) {
  const t = unquote(text)
  if (!t) return null
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2})[:.](\d{2})$/)
  const mk = (y, mo, d, h, mi) => {
    const v = new Date(y, mo - 1, d, h, mi)
    return v.getFullYear() === y && v.getMonth() === mo - 1 && v.getDate() === d && h < 24 && mi < 60 ? v.getTime() : NaN
  }
  if (m) return mk(+m[1], +m[2], +m[3], +m[4], +m[5])
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2})[:.](\d{2})$/)
  if (m) return mk(+m[3], +m[2], +m[1], +m[4], +m[5])
  return NaN
}

export const eventsTemplate = (vendors) => {
  const v = vendors[0]?.id ?? 'V-ID', now = Date.now()
  return [EVENT_COLUMNS.join(','),
    `${v},ORD-0001,${stamp(now - 86400000)},${stamp(now - 86400000 + 20 * 60000)},,`,
    `${v},,,,${stamp(now - 2 * 86400000)},${stamp(now - 2 * 86400000 + 45 * 60000)}`].join('\n')
}

// cari vendor dari kode atau nama ("V-NUSA", "Vendor Nusa Trans", "Nusa Trans"), tanpa beda huruf besar/kecil
function vendorOf(text, vendors) {
  const t = unquote(text).toLowerCase()
  if (!t) return null
  return vendors.find((v) => v.id.toLowerCase() === t || v.name.toLowerCase() === t || v.name.toLowerCase().replace(/^vendor /, '') === t) ?? null
}

// { events, rows: [{line, level:'ok'|'warn'|'error', issue}], fatal|null, counts }
export function parseVendorEvents(text, { vendors, now = Date.now() }) {
  const { header, rows } = parseCsv(String(text ?? ''))
  const col = Object.fromEntries(EVENT_COLUMNS.map((c) => [c, header.indexOf(c)]))
  if (col.vendor < 0) return { events: [], rows: [], fatal: 'Kolom "vendor" wajib. Pakai templat: ' + EVENT_COLUMNS.join(','), counts: { deliveries: 0, quotes: 0 } }
  if (col.janji_tiba < 0 && col.minta_tarif < 0) return { events: [], rows: [], fatal: 'Butuh kolom janji_tiba (pengiriman) atau minta_tarif (permintaan tarif).', counts: { deliveries: 0, quotes: 0 } }
  const cell = (r, c) => (col[c] >= 0 ? r.cells[col[c]] : '')
  const out = [], report = []
  const SOON = now + 60 * 60000 // toleransi jam perangkat
  for (const r of rows) {
    const issues = []
    const vd = vendorOf(cell(r, 'vendor'), vendors)
    if (!vd) { report.push({ line: r.line, level: 'error', issue: `vendor "${unquote(cell(r, 'vendor'))}" tidak dikenal` }); continue }
    const orderId = unquote(cell(r, 'order_id')) || null
    const promisedAt = parseWhen(cell(r, 'janji_tiba')), deliveredAt = parseWhen(cell(r, 'tiba'))
    const requestedAt = parseWhen(cell(r, 'minta_tarif')), repliedAt = parseWhen(cell(r, 'balas_tarif'))
    for (const [name, v] of [['janji_tiba', promisedAt], ['tiba', deliveredAt], ['minta_tarif', requestedAt], ['balas_tarif', repliedAt]]) {
      if (Number.isNaN(v)) issues.push(`${name} "${unquote(cell(r, name))}" bukan waktu (pakai 2026-12-01 14:30)`)
      else if (v != null && v > SOON) issues.push(`${name} di masa depan`)
    }
    if (issues.length) { report.push({ line: r.line, level: 'error', issue: issues.join('; ') }); continue }
    const hasDel = promisedAt != null, hasReq = requestedAt != null
    if (!hasDel && !hasReq) { report.push({ line: r.line, level: 'error', issue: 'baris tanpa janji_tiba maupun minta_tarif' }); continue }
    if (!hasDel && deliveredAt != null) { report.push({ line: r.line, level: 'error', issue: 'tiba diisi tanpa janji_tiba' }); continue }
    if (!hasReq && repliedAt != null) { report.push({ line: r.line, level: 'error', issue: 'balas_tarif diisi tanpa minta_tarif' }); continue }
    if (hasReq && repliedAt != null && repliedAt < requestedAt) { report.push({ line: r.line, level: 'error', issue: 'balas_tarif lebih awal dari minta_tarif' }); continue }
    const warn = []
    if (hasDel && deliveredAt == null) warn.push('belum tiba: tidak dihitung dalam ketepatan waktu')
    if (hasDel && !orderId) warn.push('order_id kosong')
    // dipecah menjadi dua catatan agar unggah ulang berkas yang sama tidak menggandakan (id tetap)
    if (hasDel) out.push({ id: `R-${vd.id}-d-${orderId ?? ''}-${promisedAt}`, vendorId: vd.id, orderId, promisedAt, deliveredAt, quoteRequestedAt: null, quoteRepliedAt: null, simulated: false, source: 'csv' })
    if (hasReq) out.push({ id: `R-${vd.id}-q-${requestedAt}`, vendorId: vd.id, orderId, promisedAt: null, deliveredAt: null, quoteRequestedAt: requestedAt, quoteRepliedAt: repliedAt, simulated: false, source: 'csv' })
    report.push({ line: r.line, level: warn.length ? 'warn' : 'ok', issue: warn.join('; ') })
  }
  const counts = { deliveries: out.filter((e) => e.promisedAt != null).length, quotes: out.filter((e) => e.quoteRequestedAt != null).length }
  const errors = report.filter((x) => x.level === 'error').length
  return { events: out, rows: report, fatal: !out.length ? (errors ? `${errors} baris ditolak; tidak ada kejadian yang sah.` : 'Berkas kosong.') : null, counts }
}

// gabung: catatan dengan id sama diganti yang baru; paling banyak MAX_EVENTS terbaru
export function mergeEvents(existing, incoming) {
  const map = new Map(existing.map((e) => [e.id, e]))
  for (const e of incoming) map.set(e.id, e)
  const when = (e) => e.promisedAt ?? e.quoteRequestedAt ?? 0
  return [...map.values()].sort((a, b) => when(a) - when(b)).slice(-MAX_EVENTS)
}

// data nyata bila ada; kalau belum ada sama sekali, contoh simulasi dipakai (dan ditandai simulated)
export function pickReal(list) {
  const real = list.filter((x) => !x.simulated)
  return real.length ? { list: real, simulated: false } : { list, simulated: list.length > 0 }
}

export const eventCounts = (events) => ({
  real: events.filter((e) => !e.simulated).length,
  simulated: events.filter((e) => e.simulated).length,
})
