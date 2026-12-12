// Validasi order dari CSV. Baris yang tidak layak DITANDAI dan dikeluarkan dari perhitungan, tidak diam-diam diperbaiki.
import { HUBS, ZONES, CLIENTS, CSV_HEADER } from './data.js'
import { parseTariff } from './margin.js'

const hubByShort = Object.fromEntries(HUBS.map((h) => [h.short.toLowerCase(), h.id]))

export function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim())
  if (!lines.length) return { header: [], rows: [] }
  const header = lines[0].split(',').map((x) => x.trim().toLowerCase())
  const rows = lines.slice(1).map((l, i) => ({ line: i + 2, cells: l.split(',').map((x) => x.trim()) }))
  return { header, rows }
}

export function validateCsv(text) {
  const { header, rows } = parseCsv(text)
  const need = CSV_HEADER.split(',')
  const missing = need.filter((c) => !header.includes(c))
  if (missing.length) return { fatal: `Kolom wajib tidak ada: ${missing.join(', ')}`, rows: [], orders: [] }
  const idx = Object.fromEntries(need.map((c) => [c, header.indexOf(c)]))
  const tcol = header.indexOf('tarif_klien') // kolom opsional: tarif klien per order (Rp); kosong = belum diisi, tidak ditebak
  const seen = new Set()
  const out = [], orders = []
  for (const r of rows) {
    const g = (c) => r.cells[idx[c]] ?? ''
    const issues = []
    let level = 'ok'
    const bump = (l, msg) => { issues.push(msg); if (l === 'error') level = 'error'; else if (level === 'ok') level = 'warn' }
    const id = g('order_id'), client = g('klien'), hubName = g('asal_hub'), dest = g('tujuan')
    const kg = Number(g('kg')), dl = Number(g('batas_jam'))
    if (!id) bump('error', 'order_id kosong')
    else if (seen.has(id)) bump('error', 'order_id duplikat')
    seen.add(id)
    const hub = hubByShort[hubName.toLowerCase()]
    if (!hub) bump('error', `asal_hub "${hubName}" tidak dikenal`)
    const zone = Object.keys(ZONES).find((z) => z.toLowerCase() === dest.toLowerCase())
    if (!zone) bump('error', `tujuan "${dest}" tidak ada di kamus zona`)
    if (!Number.isFinite(kg) || kg <= 0 || kg > 15000) bump('error', 'kg harus 1–15000')
    if (!Number.isFinite(dl) || dl < 9 || dl > 22) bump('error', 'batas_jam harus 9–22')
    if (!client) bump('error', 'klien kosong')
    else if (!(client in CLIENTS)) bump('warn', 'klien baru: penalti SLA memakai nilai default Rp 300.000/jam')
    if (level !== 'error' && kg > 8000) bump('warn', 'muatan sangat besar, periksa kembali')
    const tf = tcol >= 0 ? parseTariff(r.cells[tcol]) : { value: null, issue: null }
    if (tf.issue) bump('warn', tf.issue)
    out.push({ line: r.line, id, client, hubName, dest, kg: g('kg'), dl: g('batas_jam'), level, issues })
    if (level !== 'error') orders.push({ id, client, hub, dest: zone, kg, deadline: dl, ...(tf.value ? { tariff: tf.value } : {}) })
  }
  return { fatal: null, rows: out, orders }
}
