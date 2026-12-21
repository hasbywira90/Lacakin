// Validasi order dari CSV. Baris yang tidak layak DITANDAI dan dikeluarkan dari perhitungan, tidak diam-diam diperbaiki.
// Tujuan order bisa ditulis tiga cara (urutan prioritas):
//   1. tujuan_lat + tujuan_lng  : koordinat langsung
//   2. kode_lokasi              : kode di master lokasi pelanggan (koordinat ditentukan sekali, dipakai ulang)
//   3. tujuan                   : nama lokasi di master lokasi pelanggan (tanpa kode)
import { HUBS, ZONES, CLIENTS } from '../data/data.js'
import { K } from '../planning/solver.js'
import { parseTariff } from '../pricing/margin.js'
import { straightKm } from '../data/geo.js'

// hub dikenali dari kode, nama pendek, atau nama lengkapnya (tidak peka huruf besar-kecil)
const hubId = (s) => { const t = s.trim().toLowerCase(); return HUBS.find((h) => [h.id, h.short, h.name].some((x) => x?.toLowerCase() === t))?.id }
export const MAX_KM_FROM_HUB = 150 // koordinat lebih jauh dari ini dari hub mana pun dianggap salah (mis. lat dan lng tertukar)

// Baris contoh di template diawali kode "CONTOH-" (mis. order_id CONTOH-001). Baris itu dilewati saat dibaca agar
// template yang diunggah tanpa dihapus contohnya tidak ikut masuk sebagai data; jumlahnya dilaporkan (examples).
export const EXAMPLE_PREFIX = 'CONTOH-'
const isExample = (cells) => cells.some((c) => c.startsWith(EXAMPLE_PREFIX))

// pecah teks CSV menjadi baris sel (RFC 4180): tanda kutip ganda, koma/titik koma di dalam kutip, dan baris baru di
// dalam kutip. Setiap baris membawa nomor baris aslinya di berkas (baris kosong tetap dihitung).
function splitRecords(text, sep) {
  const out = []
  let row = [], cell = '', quoted = false, line = 1, start = 1
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
      else { if (ch === '\n') line++; cell += ch }
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = '' }
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n') { row.push(cell); out.push({ line: start, cells: row }); row = []; cell = ''; line++; start = line }
    else if (ch !== '\r') cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); out.push({ line: start, cells: row }) }
  return out
}

// pemisah: koma, atau titik koma (Excel berbahasa Indonesia menyimpan CSV dengan ";"); dipilih dari baris judul
export function detectSeparator(headerLine) {
  let comma = 0, semi = 0, q = false
  for (const ch of headerLine) { if (ch === '"') q = !q; else if (!q && ch === ',') comma++; else if (!q && ch === ';') semi++ }
  return semi > comma ? ';' : ','
}

// teks CSV -> { header, rows: [{ line, cells }], examples, sep }. BOM dan baris "sep=;" (Excel) dilewati.
export function parseCsv(text) {
  let t = String(text ?? '').replace(/^\uFEFF/, '')
  let forced = null
  const m = t.match(/^sep=(.)\r?\n/i)
  let offset = 0
  if (m) { forced = m[1]; t = t.slice(m[0].length); offset = 1 }
  const first = t.split('\n').find((l) => l.trim()) ?? ''
  const sep = forced ?? detectSeparator(first)
  const recs = splitRecords(t, sep).map((r) => ({ line: r.line + offset, cells: r.cells.map((c) => c.trim()) })).filter((r) => r.cells.some((c) => c !== ''))
  if (!recs.length) return { header: [], rows: [], examples: 0, sep }
  const header = recs[0].cells.map((x) => x.toLowerCase())
  let examples = 0
  const rows = []
  for (const r of recs.slice(1)) { if (isExample(r.cells)) examples++; else rows.push(r) }
  return { header, rows, examples, sep }
}

// angka dari spreadsheet berbahasa Indonesia: "1.200" (titik ribuan), "0,93" (koma desimal), "Rp 82.000", "1.250,5".
// Excel yang menyimpan CSV menulis angka seperti tampilannya, jadi titik ribuan harus dibaca sebagai ribuan, bukan
// desimal (kalau tidak, 1.200 kg menjadi 1,2 kg tanpa peringatan). Bukan untuk koordinat: 106.813 bukan ribuan.
// Kosong -> NaN.
export function parseNum(text) {
  let t = String(text ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/\s/g, '')
  if (t === '') return NaN
  if (t.includes('.') && t.includes(',')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  else t = t.replace(',', '.')
  return Number(t)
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
  if (!HUBS.length) return 'belum ada hub: unggah data hub lebih dulu'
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
  const kg = parseNum(get('kg')), dl = parseHour(get('batas_jam'))
  if (!id) bump('error', 'order_id kosong')
  const hub = hubId(hubName)
  if (!hub) bump('error', HUBS.length ? `asal_hub "${hubName}" tidak dikenal` : 'belum ada hub: unggah data hub lebih dulu')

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
    else if (!zone) bump('error', `tujuan "${destName}" tidak ada di master lokasi (isi kode_lokasi atau koordinat)`)
    else { dest = zone; pos = ZONES[zone] }
  }

  if (!Number.isFinite(kg) || kg <= 0 || kg > 15000) bump('error', 'kg harus 1–15000')
  if (dl == null || dl < 9 || dl > 22) bump('error', 'batas_jam harus 09:00–22:00')
  if (!client) bump('error', 'klien kosong')
  else if (!(client in CLIENTS)) bump('warn', `klien belum ada di data klien: penalti telat memakai nilai bawaan Rp ${new Intl.NumberFormat('id-ID').format(K.defaultPenalty)}/jam`)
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
