// Template Excel dan pembacaan berkas tabel (.xlsx atau .csv) untuk semua unggahan data.
// exceljs dimuat hanya saat dibutuhkan (unduh template atau unggah .xlsx), jadi tidak memperberat muatan awal halaman.
// Isi template (kolom, panduan, contoh) berasal dari @lacakin/core/ingest (templateSpecs); di sini hanya tampilannya.
import { NEED_LABEL, templateCsv, parseCsv, EXAMPLE_PREFIX } from '@lacakin/core/ingest'
import { downloadText } from './util.js'

const loadExcel = async () => { const m = await import('exceljs'); return m.default ?? m }

export const TABLE_ACCEPT = '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// warna mengikuti token tampilan aplikasi
const INK = 'FF101828', MUTED = 'FF5D6B82', LINE = 'FFD0D5DD', PRIMARY = 'FF0B67B2'
const HEAD = { wajib: [PRIMARY, 'FFFFFFFF'], pilih: ['FFB9D5EE', 'FF0A5596'], opsional: ['FFE4E7EC', 'FF344054'] }
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const thin = { style: 'thin', color: { argb: LINE } }
const box = { top: thin, left: thin, bottom: thin, right: thin }
const FONT = 'Calibri'
// format angka sel menurut jenis kolom; teks dipaksa '@' agar Excel tidak mengubah 14:30 atau kode 0012
const NUMFMT = { text: '@', time: '@', date: '@', datetime: '@', int: '#,##0', num: '0.00', coord: '0.000000', rupiah: '"Rp" #,##0' }
const MAX_ROW = 1000 // validasi dan format dipasang sampai baris ini

const colLetter = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }

export async function buildWorkbook(spec) {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Lacakin'; wb.created = new Date()

  // ---- sheet Data: baris 1 = judul kolom persis seperti yang dibaca importir ----
  const ws = wb.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }], properties: { defaultRowHeight: 18 } })
  ws.columns = spec.columns.map((c) => ({ key: c.key, width: Math.max(c.width, c.key.length + 3), style: { numFmt: NUMFMT[c.type] ?? '@', font: { name: FONT, size: 11 } } }))
  const head = ws.getRow(1)
  spec.columns.forEach((c, i) => {
    const cell = head.getCell(i + 1)
    const [bg, fg] = HEAD[c.need]
    cell.value = c.key
    cell.font = { name: FONT, size: 11, bold: true, color: { argb: fg } }
    cell.fill = fill(bg); cell.border = box
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
    cell.numFmt = '@'
    cell.note = { texts: [{ font: { bold: true, size: 10 }, text: `${c.key} · ${NEED_LABEL[c.need]}\n` }, { font: { size: 10 }, text: `${c.fmt}\n${c.desc}` }], margins: { insetmode: 'auto' } }
  })
  head.height = 22
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: spec.columns.length } }

  spec.rows.forEach((r, i) => {
    const row = ws.getRow(i + 2)
    const example = r.some((v) => String(v ?? '').startsWith(EXAMPLE_PREFIX))
    r.forEach((v, j) => {
      const cell = row.getCell(j + 1)
      cell.value = v === '' || v == null ? null : v
      cell.border = box
      if (example) { cell.font = { name: FONT, size: 11, italic: true, color: { argb: MUTED } }; cell.fill = fill('FFF5F6F8') }
    })
  })

  // urutan tab: Data, Panduan, Daftar (Panduan diisi di bawah)
  const g = wb.addWorksheet('Panduan', { views: [{ showGridLines: false }] })

  // ---- sheet Daftar: sumber pilihan dropdown, juga rujukan bagi pengisi ----
  const listCols = spec.columns.filter((c) => c.list?.values?.length)
  const ref = {}
  if (listCols.length) {
    const ls = wb.addWorksheet('Daftar')
    listCols.forEach((c, i) => {
      const L = colLetter(i)
      ls.getColumn(i + 1).width = Math.max(18, ...c.list.values.map((v) => String(v).length + 2))
      const h = ls.getCell(`${L}1`)
      h.value = `${c.list.title} (${c.key})`; h.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = fill(PRIMARY)
      c.list.values.forEach((v, k) => { ls.getCell(`${L}${k + 2}`).value = v })
      ref[c.key] = `Daftar!$${L}$2:$${L}$${c.list.values.length + 1}`
    })
    ls.views = [{ state: 'frozen', ySplit: 1 }]
  }

  // dropdown: kolom ketat (hub, jenis) menolak nilai lain; kolom lain hanya menyarankan
  spec.columns.forEach((c, i) => {
    const L = colLetter(i)
    const dv = ref[c.key]
      ? { type: 'list', allowBlank: true, formulae: [ref[c.key]], showErrorMessage: true, errorStyle: c.list.strict ? 'stop' : 'information',
          errorTitle: c.key, error: c.list.strict ? `Pilih dari daftar ${c.list.title.toLowerCase()}.` : `Tidak ada di daftar ${c.list.title.toLowerCase()}. Tetap dipakai?`,
          showInputMessage: true, promptTitle: c.key, prompt: `${c.fmt}. ${c.desc}`.slice(0, 250) }
      : { type: 'any', allowBlank: true, showInputMessage: true, promptTitle: c.key, prompt: `${c.fmt}. ${c.desc}`.slice(0, 250) }
    ws.dataValidations.add(`${L}2:${L}${MAX_ROW}`, dv)
  })

  // ---- sheet Panduan ----
  g.columns = [{ width: 18 }, { width: 13 }, { width: 26 }, { width: 22 }, { width: 70 }]
  let n = 1
  const line = (text, font = {}, h) => { const c = g.getCell(`A${n}`); c.value = text; c.font = { name: FONT, size: 11, color: { argb: INK }, ...font }; c.alignment = { wrapText: true, vertical: 'top' }; g.mergeCells(`A${n}:E${n}`); if (h) g.getRow(n).height = h; n++ }
  line(`Template ${spec.title.toLowerCase()} · Lacakin`, { size: 16, bold: true }, 26)
  line(`Unggah di: ${spec.where}`, { color: { argb: MUTED } })
  n++
  line(spec.intro, {}, Math.max(18, Math.ceil(spec.intro.length / 135) * 16))
  n++
  line('Cara mengisi', { bold: true, size: 12 })
  const steps = [
    '1. Isi di sheet "Data" mulai baris 2. Jangan ubah judul kolom di baris 1; urutan kolom boleh berbeda dan kolom tambahan diabaikan.',
    `2. Baris abu-abu bertulisan miring adalah contoh (kodenya diawali ${EXAMPLE_PREFIX}). Hapus atau timpa; kalau terlewat, baris itu dilewati otomatis saat diunggah.`,
    '3. Arahkan kursor ke judul kolom untuk melihat keterangannya. Kolom berdaftar punya pilihan dropdown (sumbernya di sheet "Daftar").',
    '4. Simpan sebagai .xlsx, lalu unggah. CSV juga diterima (pemisah koma atau titik koma).',
  ]
  const tall = (t) => Math.max(18, Math.ceil(t.length / 135) * 16)
  steps.forEach((s) => line(s, {}, tall(s)))
  n++
  line('Warna judul kolom', { bold: true, size: 12 })
  for (const [k, text] of [['wajib', 'Wajib diisi'], ['pilih', 'Salah satu dari kolom bertanda ini harus diisi'], ['opsional', 'Boleh dikosongkan']]) {
    const c = g.getCell(`A${n}`); c.value = NEED_LABEL[k]; c.fill = fill(HEAD[k][0]); c.font = { name: FONT, bold: true, color: { argb: HEAD[k][1] } }; c.border = box
    const d = g.getCell(`B${n}`); d.value = text; d.font = { name: FONT }; g.mergeCells(`B${n}:E${n}`); n++
  }
  n++
  line('Kolom', { bold: true, size: 12 })
  const th = g.getRow(n)
  ;['Kolom', 'Status', 'Format', 'Contoh', 'Keterangan'].forEach((t, i) => { const c = th.getCell(i + 1); c.value = t; c.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill(PRIMARY); c.border = box })
  n++
  spec.columns.forEach((c, i) => {
    const r = g.getRow(n)
    const ex = spec.rows.map((row) => row[i]).find((v) => v !== '' && v != null) // contoh pertama yang terisi
    ;[c.key, NEED_LABEL[c.need], c.fmt, ex === '' || ex == null ? '—' : String(ex), c.desc].forEach((v, j) => {
      const cell = r.getCell(j + 1); cell.value = v; cell.border = box
      cell.font = { name: j === 0 ? 'Consolas' : FONT, size: 10.5, bold: j === 0, color: { argb: INK } }
      cell.alignment = { wrapText: true, vertical: 'top' }
    })
    r.getCell(2).fill = fill(HEAD[c.need][0]); r.getCell(2).font = { name: FONT, size: 10.5, bold: true, color: { argb: HEAD[c.need][1] } }
    r.height = Math.max(18, Math.ceil(c.desc.length / 68) * 15)
    n++
  })
  if (spec.notes?.length) { n++; line('Catatan', { bold: true, size: 12 }); spec.notes.forEach((t) => line(`• ${t}`, {}, Math.max(18, Math.ceil(t.length / 135) * 16))) }

  return wb
}

// unduh template: Excel (bawaan) atau CSV
export async function downloadTemplate(spec, format = 'xlsx') {
  if (format === 'csv') return downloadText(`${spec.file}.csv`, templateCsv(spec))
  const wb = await buildWorkbook(spec)
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a'); a.href = url; a.download = `${spec.file}.xlsx`; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---- membaca berkas unggahan ----
const p2 = (n) => String(n).padStart(2, '0')
// nilai sel Excel -> teks seperti yang akan tertulis di CSV
function cellText(v) {
  if (v == null) return ''
  if (v instanceof Date) {
    // exceljs membaca tanggal/jam sebagai UTC; jam saja tersimpan sebagai tanggal 1899-12-30
    const y = v.getUTCFullYear(), hm = `${p2(v.getUTCHours())}:${p2(v.getUTCMinutes())}`
    if (y < 1901) return hm
    const d = `${y}-${p2(v.getUTCMonth() + 1)}-${p2(v.getUTCDate())}`
    return v.getUTCHours() || v.getUTCMinutes() ? `${d} ${hm}` : d
  }
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result) // rumus: pakai hasilnya
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('')
    if ('text' in v) return String(v.text) // tautan
    if ('error' in v) return ''
  }
  return String(v)
}

const q = (t) => (/[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t)

// buku kerja Excel (ArrayBuffer) -> teks CSV dari sheet "Data" (atau sheet pertama)
export async function xlsxToCsv(buffer) {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const ws = wb.getWorksheet('Data') ?? wb.worksheets[0]
  if (!ws) throw new Error('Berkas Excel tidak berisi sheet.')
  const width = ws.getRow(1).cellCount
  const lines = []
  // baris kosong tetap ditulis agar nomor baris di laporan sama dengan nomor baris di Excel
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r), cells = []
    for (let c = 1; c <= width; c++) cells.push(q(cellText(row.getCell(c).value).trim()))
    lines.push(cells.join(','))
  }
  return lines.join('\n')
}

// CSV dari Excel ("CSV (Comma delimited)") memakai encoding Windows, bukan UTF-8: coba UTF-8 dulu, lalu Windows-1252
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1252').decode(buf) }
}

// berkas .xlsx atau .csv -> { text: CSV, examples: jumlah baris contoh yang akan dilewati }
export async function readTableFile(file) {
  const isXlsx = /\.xlsx$/i.test(file.name) || file.type.includes('spreadsheetml')
  if (/\.xls$/i.test(file.name)) throw new Error('Format .xls lama tidak didukung. Simpan ulang sebagai .xlsx atau CSV.')
  const buf = await file.arrayBuffer()
  const text = isXlsx ? await xlsxToCsv(buf) : decodeText(buf)
  return { text, examples: parseCsv(text).examples }
}
