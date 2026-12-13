// Tombol template (Excel + CSV) dan unggah berkas tabel (.xlsx/.csv) yang dipakai semua halaman impor data.
import { useRef, useState } from 'react'
import { FileDown, FileUp, Loader } from 'lucide-react'
import { downloadTemplate, readTableFile, TABLE_ACCEPT } from '../utils/sheet.js'

export function TemplateButtons({ spec, label = 'Template Excel' }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const get = async (format) => {
    setBusy(true); setErr(null)
    try { await downloadTemplate(spec, format) } catch (e) { setErr(`Gagal membuat template: ${e.message}`) } finally { setBusy(false) }
  }
  return (
    <span className="tpl">
      <button className="btn" onClick={() => get('xlsx')} disabled={busy} title={`${spec.title}: kolom, panduan, dan contoh pengisian`}>
        {busy ? <Loader size={13} className="spin" /> : <FileDown size={13} />} {label}
      </button>
      <button className="tpl-csv" onClick={() => get('csv')} disabled={busy} title="Versi CSV dari template yang sama">CSV</button>
      {err && <span className="pill crit">{err}</span>}
    </span>
  )
}

// baca berkas lalu serahkan teks CSV ke onText(text, name); laporkan baris contoh yang dilewati dan galat baca
export function useTableUpload(onText) {
  const [note, setNote] = useState(null)
  const read = async (file) => {
    if (!file) return
    setNote(null)
    try {
      const { text, examples } = await readTableFile(file)
      if (examples) setNote({ level: 'info', text: `${examples} baris contoh (CONTOH-…) dilewati.` })
      onText(text, file.name)
    } catch (e) {
      setNote({ level: 'error', text: `${file.name}: ${e.message}` })
    }
  }
  return { read, note }
}

export function UploadNote({ note }) {
  if (!note) return null
  return <p className={`upload-note ${note.level}`}>{note.text}</p>
}

// tombol unggah berbentuk label (memilih berkas), dengan accept untuk .xlsx dan .csv
export function UploadButton({ onFile, label = 'Unggah berkas', primary = true }) {
  const ref = useRef(null)
  return (
    <label className={`btn ${primary ? 'primary' : ''}`}>
      <FileUp size={13} /> {label}
      <input ref={ref} type="file" accept={TABLE_ACCEPT} hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
    </label>
  )
}
