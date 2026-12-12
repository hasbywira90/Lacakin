// Master lokasi pelanggan: daftar tujuan berulang (gudang klien, toko, DC) dengan koordinat yang ditentukan SEKALI,
// lalu dirujuk dari CSV order lewat kolom kode_lokasi. Pola ini meniru aplikasi antar-jemput: koordinat diambil saat
// lokasi dibuat (pin di peta atau data perusahaan), bukan ditebak dari teks alamat setiap kali order masuk.
// Lacakin TIDAK mengubah alamat menjadi koordinat (geocoding); koordinat harus disediakan perusahaan.
import { parseCsv, checkCoord } from './validate.js'

export const LOCATION_HEADER = 'kode_lokasi,nama,lat,lng'
export const locationsTemplate = () => [
  LOCATION_HEADER,
  'TOKO-001,Contoh Toko Kemang,-6.2615,106.8135',
  'DC-KLIEN-A,Contoh DC Klien A Cibitung,-6.2731,107.0920',
].join('\n')

// CSV -> { fatal, rows (status per baris), items: { KODE: { code, name, pos } } }. Kode tidak peka huruf besar-kecil.
export function parseLocations(text) {
  const { header, rows } = parseCsv(text)
  const need = LOCATION_HEADER.split(',')
  const miss = need.filter((c) => !header.includes(c))
  if (miss.length) return { fatal: `Kolom wajib tidak ada: ${miss.join(', ')}`, rows: [], items: {} }
  const ix = Object.fromEntries(need.map((c) => [c, header.indexOf(c)]))
  const items = {}, out = []
  for (const r of rows) {
    const g = (c) => r.cells[ix[c]] ?? ''
    const code = g('kode_lokasi').toUpperCase(), name = g('nama')
    const lat = Number(g('lat').replace(',', '.')), lng = Number(g('lng').replace(',', '.'))
    let issue = null
    if (!code) issue = 'kode_lokasi kosong'
    else if (items[code]) issue = 'kode_lokasi duplikat'
    else if (!name) issue = 'nama kosong'
    else issue = checkCoord(lat, lng)
    out.push({ line: r.line, code, name, level: issue ? 'error' : 'ok', issue })
    if (!issue) items[code] = { code, name, pos: [lat, lng] }
  }
  return { fatal: null, rows: out, items }
}
