// Validasi order dari CSV. Baris yang tidak layak DITANDAI dan dikeluarkan dari perhitungan, tidak diam-diam diperbaiki.
// Tujuan order bisa ditulis tiga cara (urutan prioritas):
//   1. tujuan_lat + tujuan_lng  : koordinat langsung
//   2. kode_lokasi              : kode di master lokasi pelanggan (koordinat ditentukan sekali, dipakai ulang)
//   3. tujuan                   : nama zona di kamus zona perusahaan (cara lama, paling kasar)
import { HUBS, ZONES, CLIENTS } from '../data/data.js'
import { parseTariff } from '../pricing/margin.js'
import { straightKm } from '../data/geo.js'

const hubByShort = Object.fromEntries(HUBS.map((h) => [h.short.toLowerCase(), h.id]))
export const MAX_KM_FROM_HUB = 150 // koordinat lebih jauh dari ini dari hub mana pun dianggap salah (mis. lat dan lng tertukar)

export function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim())
  if (!lines.length) return { header: [], rows: [] }
  const header = lines[0].split(',').map((x) => x.trim().toLowerCase())
  const rows = lines.slice(1).map((l, i) => ({ line: i + 2, cells: l.split(',').map((x) => x.trim()) }))
  return { header, rows }
}

// batas jam: "14", "14.5", "14,5", atau "14:30" -> jam desimal; null bila bukan waktu yang sah
export function parseHour(text) {
  const t = String(text ?? '').trim()
  const hm = t.match(/^(\d{1,2})[:.](\d{2})$/)
  if (hm) { const h = Number(hm[1]), m = Number(hm[2]); return m < 60 ? h + m / 60 : null }
  const n = Number(t.replace(',', '.'))
  return t !== '' && Number.isFinite(n) ? n : null
}

// periksa koordinat: angka sah dan masih di wilayah operasi (dekat salah satu hub)
export function checkCoord(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return 'koordinat bukan angka yang sah'
  const near = Math.min(...HUBS.map((h) => straightKm(h.pos, [lat, lng])))
  if (near > MAX_KM_FROM_HUB) return `koordinat ${Math.round(near)} km dari hub terdekat (di luar wilayah operasi; lat dan lng tertukar?)`
  return null
}

// kolom wajib: identitas, asal, muatan, batas jam, dan salah satu cara menulis tujuan
export const BASE_COLUMNS = ['order_id', 'klien', 'asal_hub', 'kg', 'batas_jam']
export function missingColumns(header) {
  const miss = BASE_COLUMNS.filter((c) => !header.includes(c))
  const hasDest = header.includes('tujuan') || header.includes('kode_lokasi') || (header.includes('tujuan_lat') && header.includes('tujuan_lng'))
  if (!hasDest) miss.push('tujuan (atau kode_lokasi, atau tujuan_lat + tujuan_lng)')
  return miss
}

// satu baris CSV -> { level, issues, order|null }. get(kolom) mengembalikan isi sel (string, boleh kosong).
// locations: { KODE: { code, name, pos } } dari master lokasi (kode tidak peka huruf besar-kecil)
export function checkOrderRow(get, locations = {}) {
  const issues = []
  let level = 'ok'
  const bump = (l, msg) => { issues.push(msg); if (l === 'error') level = 'error'; else if (level === 'ok') level = 'warn' }
  const id = get('order_id'), client = get('klien'), hubName = get('asal_hub'), destName = get('tujuan')
  const kg = Number(get('kg')), dl = parseHour(get('batas_jam'))
  if (!id) bump('error', 'order_id kosong')
  const hub = hubByShort[hubName.toLowerCase()]
  if (!hub) bump('error', `asal_hub "${hubName}" tidak dikenal`)

  // tujuan: koordinat > kode lokasi > zona
  let dest = null, pos = null, locCode = null
  const latT = get('tujuan_lat'), lngT = get('tujuan_lng'), code = get('kode_lokasi')
  if (latT || lngT) {
    const lat = Number(latT.replace(',', '.')), lng = Number(lngT.replace(',', '.'))
    const bad = !latT || !lngT ? 'tujuan_lat dan tujuan_lng harus diisi berdua' : checkCoord(lat, lng)
    if (bad) bump('error', bad)
    else { pos = [lat, lng]; dest = destName || `${lat.toFixed(4)}, ${lng.toFixed(4)}` }
  } else if (code) {
    const loc = locations[code.toUpperCase()]
    if (!loc) bump('error', `kode_lokasi "${code}" tidak ada di master lokasi`)
    else { pos = loc.pos; dest = loc.name; locCode = loc.code }
  } else {
    const zone = Object.keys(ZONES).find((z) => z.toLowerCase() === destName.toLowerCase())
    if (!destName) bump('error', 'tujuan kosong (isi tujuan, kode_lokasi, atau tujuan_lat + tujuan_lng)')
    else if (!zone) bump('error', `tujuan "${destName}" tidak ada di kamus zona`)
    else dest = zone
  }

  if (!Number.isFinite(kg) || kg <= 0 || kg > 15000) bump('error', 'kg harus 1–15000')
  if (dl == null || dl < 9 || dl > 22) bump('error', 'batas_jam harus 09:00–22:00')
  if (!client) bump('error', 'klien kosong')
  else if (!(client in CLIENTS)) bump('warn', 'klien baru: penalti SLA memakai nilai default Rp 300.000/jam')
  if (level !== 'error' && kg > 8000) bump('warn', 'muatan sangat besar, periksa kembali')
  const tf = parseTariff(get('tarif_klien'))
  if (tf.issue) bump('warn', tf.issue)
  const order = level === 'error' ? null : { id, client, hub, dest, kg, deadline: dl, ...(pos ? { pos } : {}), ...(locCode ? { loc: locCode } : {}), ...(tf.value ? { tariff: tf.value } : {}) }
  return { id, client, hubName, dest: dest ?? destName ?? code, kg: get('kg'), dl: get('batas_jam'), level, issues, order }
}

export function validateCsv(text, { locations = {} } = {}) {
  const { header, rows } = parseCsv(text)
  const missing = missingColumns(header)
  if (missing.length) return { fatal: `Kolom wajib tidak ada: ${missing.join(', ')}`, rows: [], orders: [] }
  const seen = new Set()
  const out = [], orders = []
  for (const r of rows) {
    const get = (c) => { const i = header.indexOf(c); return i < 0 ? '' : r.cells[i] ?? '' }
    const res = checkOrderRow(get, locations)
    if (res.id && seen.has(res.id)) { res.issues.unshift('order_id duplikat'); res.level = 'error'; res.order = null }
    seen.add(res.id)
    out.push({ line: r.line, ...res })
    if (res.order) orders.push(res.order)
  }
  return { fatal: null, rows: out, orders }
}
