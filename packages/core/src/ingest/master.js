// Data induk perusahaan yang diunggah dispatcher: hub (depo armada sendiri) dan klien (penalti telat per jam).
// Hasil parse dipasang ke modul data lewat setMaster(); tidak ada data perusahaan di kode.
import { parseCsv, parseNum } from './validate.js'

export const HUB_HEADER = 'kode,nama,nama_pendek,lat,lng'
export const CLIENT_HEADER = 'nama,penalti_per_jam'

// wilayah Indonesia (kasar): koordinat di luar kotak ini hampir pasti salah ketik atau lat/lng tertukar
const inIndonesia = (lat, lng) => lat >= -11.5 && lat <= 6.5 && lng >= 94.5 && lng <= 141.5

function table(text, need, optional, build) {
  const { header, rows } = parseCsv(text)
  const miss = need.filter((c) => !optional.includes(c) && !header.includes(c))
  if (miss.length) return { fatal: `Kolom wajib tidak ada: ${miss.join(', ')}`, rows: [], items: [] }
  const out = [], items = []
  for (const r of rows) {
    const g = (c) => (header.includes(c) ? (r.cells[header.indexOf(c)] ?? '').trim() : '')
    const issues = []; let level = 'ok'
    const err = (m) => { issues.push(m); level = 'error' }, warn = (m) => { issues.push(m); if (level === 'ok') level = 'warn' }
    const item = build(g, err, warn, items)
    out.push({ line: r.line, id: item.label, level, issues })
    if (level !== 'error') items.push(item.value)
  }
  return { fatal: rows.length ? null : 'File kosong', rows: out, items }
}

// CSV hub -> { fatal, rows, items: [{ id, name, short, pos }] }. kode dipakai di kolom hub armada dan asal_hub order
// (nama dan nama pendek juga dikenali).
export const parseHubs = (text) => table(text, HUB_HEADER.split(','), ['nama_pendek'], (g, err, warn, items) => {
  const id = g('kode').toLowerCase(), name = g('nama')
  const coord = (t) => (t === '' ? NaN : Number(t.replace(',', '.'))) // koordinat: titik/koma desimal, bukan ribuan (107.542 ≠ 107542)
  const lat = coord(g('lat')), lng = coord(g('lng'))
  if (!id) err('kode kosong'); else if (items.some((h) => h.id === id)) err('kode duplikat')
  if (!name) err('nama kosong')
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) err('lat dan lng harus angka desimal')
  else if (!inIndonesia(lat, lng)) err('koordinat di luar Indonesia (lat dan lng tertukar?)')
  const short = g('nama_pendek') || name.replace(/^(hub|depo|gudang)\s+/i, '')
  if (!g('nama_pendek') && name) warn(`nama_pendek kosong: dipakai "${short}"`)
  return { label: id, value: { id, name, short, pos: [lat, lng] } }
})

// CSV klien -> { fatal, rows, items: [{ name, penalty }] }. Nama klien harus ditulis sama persis di order.
export const parseClients = (text) => table(text, CLIENT_HEADER.split(','), [], (g, err, warn, items) => {
  const name = g('nama'), penalty = parseNum(g('penalti_per_jam').replace(/^rp\s*/i, ''))
  if (!name) err('nama kosong'); else if (items.some((c) => c.name.toLowerCase() === name.toLowerCase())) err('nama duplikat')
  if (!Number.isFinite(penalty) || penalty < 0 || penalty > 1e8) err('penalti_per_jam harus angka rupiah 0–100.000.000')
  else if (penalty === 0) warn('penalti 0: keterlambatan klien ini tidak dihitung biaya')
  return { label: name, value: { name, penalty } }
})

// larik klien -> kamus { nama: penalti } untuk setMaster
export const clientMap = (list) => Object.fromEntries((list ?? []).map((c) => [c.name, c.penalty]))
