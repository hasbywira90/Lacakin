// Basis pengetahuan perusahaan untuk LAKA: membaca dokumen dari folder, memecahnya, dan mencari potongan yang relevan
// (BM25, tanpa model embedding). Berjalan di server; isi dokumen TIDAK dikirim ke browser kecuali potongan yang dikutip.
import fs from 'node:fs'
import path from 'node:path'
import { REPO_ROOT } from '../../config/env.js'

const ROOT = REPO_ROOT // knowledge/, docs/, dan README.md ada di akar repo (bukan folder kerja proses)
const KNOWLEDGE = path.join(ROOT, 'knowledge') // diabaikan git; tiap perusahaan punya foldernya sendiri
// perusahaan berasal dari sesi login (server), bukan dari browser; id yang tidak sah ditolak, bukan diganti perusahaan lain
const coId = (co) => { if (typeof co !== 'string' || !/^[a-z0-9-]{1,32}$/.test(co)) throw Object.assign(new Error('perusahaan tidak sah'), { status: 400 }); return co }
export const uploadDir = (co) => path.join(KNOWLEDGE, `perusahaan-${coId(co)}`) // dokumen perusahaan; perusahaan lain tidak ikut dibaca
const sources = (co) => [{ dir: uploadDir(co), tag: 'knowledge', deletable: true }, { dir: path.join(ROOT, 'docs'), tag: 'docs' }, { file: path.join(ROOT, 'README.md'), tag: 'README' }]
export const EXTS = new Set(['.md', '.txt', '.csv', '.json', '.html', '.htm'])
const MAX_FILE = 2_000_000
const STOP = new Set('yang dan di ke dari untuk pada dengan atau ini itu adalah akan juga tidak ada dalam oleh sebagai bagi agar sudah belum saya kami kita anda apa siapa berapa bagaimana mengapa kapan mana the of to is a an in on for and'.split(' '))

const tokens = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w))

function readText(file) {
  let t = fs.readFileSync(file, 'utf8')
  if (/\.html?$/i.test(file)) t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ')
  return t
}

// pecah per blok (paragraf/baris tabel), pertahankan judul terdekat; sekitar 1200 karakter per potongan
function chunk(text, name) {
  const out = []; let heading = name, buf = '', bufHead = name
  const flush = () => { if (buf.trim()) out.push({ heading: bufHead, text: buf.trim() }); buf = '' }
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^#{1,4}\s+(.*)/)
    if (h) { flush(); heading = h[1].trim() }
    if (!buf) bufHead = heading
    buf += line + '\n'
    if (buf.length > 1200 && !/\|/.test(line.slice(0, 2))) flush()
    else if (buf.length > 2200) flush()
  }
  flush()
  return out
}

const cache = new Map() // path → { sig, chunks }
function listFiles(co) {
  const files = []
  for (const s of sources(co)) {
    if (s.file) { if (fs.existsSync(s.file)) files.push({ file: s.file, tag: s.tag, deletable: false }); continue }
    if (!fs.existsSync(s.dir)) continue
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : EXTS.has(path.extname(e.name).toLowerCase()) && files.push({ file: p, tag: s.tag, deletable: !!s.deletable }) } }
    walk(s.dir)
  }
  return files
}

export function loadIndex(co) {
  const docs = []
  for (const f of listFiles(co)) {
    const st = fs.statSync(f.file)
    if (st.size > MAX_FILE) continue
    const sig = `${st.mtimeMs}:${st.size}`, key = f.file
    let c = cache.get(key)
    if (!c || c.sig !== sig) {
      const name = path.relative(ROOT, f.file).split(path.sep).join('/')
      const chunks = chunk(readText(f.file), path.basename(f.file)).map((x) => ({ ...x, file: name, toks: tokens(x.heading + ' ' + x.text) }))
      c = { sig, chunks }; cache.set(key, c)
    }
    docs.push({ name: path.relative(ROOT, f.file).split(path.sep).join('/'), tag: f.tag, deletable: f.deletable, bytes: st.size, chunks: c.chunks })
  }
  return docs
}

export const listDocs = (co) => loadIndex(co).map((d) => ({ name: d.name, tag: d.tag, deletable: d.deletable, bytes: d.bytes, chunks: d.chunks.length }))

// BM25 atas semua potongan
export function search(query, k = 8, co) {
  const docs = loadIndex(co), all = docs.flatMap((d) => d.chunks)
  const q = [...new Set(tokens(query))]
  if (!all.length || !q.length) return []
  const N = all.length, avg = all.reduce((s, c) => s + c.toks.length, 0) / N || 1
  const df = Object.fromEntries(q.map((t) => [t, all.filter((c) => c.toks.includes(t)).length]))
  const scored = all.map((c) => {
    const tf = {}; for (const t of c.toks) tf[t] = (tf[t] ?? 0) + 1
    let s = 0
    for (const t of q) { if (!tf[t]) continue; const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5)); s += idf * ((tf[t] * 2.5) / (tf[t] + 1.5 * (0.25 + 0.75 * (c.toks.length / avg)))) }
    return { c, s }
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k)
  return scored.map(({ c, s }) => ({ file: c.file, heading: c.heading, text: c.text.slice(0, 1600), score: Math.round(s * 100) / 100 }))
}

// operasi berkas aman (tanpa path traversal)
export function safeName(name) {
  const base = path.basename(String(name || '')).replace(/[^\w.\- ()]/g, '_')
  if (!EXTS.has(path.extname(base).toLowerCase())) throw Object.assign(new Error(`Jenis berkas tidak didukung (${[...EXTS].join(', ')})`), { status: 415 })
  return base
}
export function saveDoc(name, text, co) {
  if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('Isi dokumen kosong'), { status: 400 })
  if (text.length > MAX_FILE) throw Object.assign(new Error('Dokumen terlalu besar (maks 2 MB)'), { status: 413 })
  const dir = uploadDir(co)
  fs.mkdirSync(dir, { recursive: true })
  const base = safeName(name); fs.writeFileSync(path.join(dir, base), text, 'utf8'); return base
}
export function deleteDoc(name, co) {
  const dir = uploadDir(co)
  const p = path.join(dir, safeName(path.basename(name)))
  if (!p.startsWith(dir + path.sep) || !fs.existsSync(p)) throw Object.assign(new Error('Dokumen tidak ditemukan'), { status: 404 })
  fs.unlinkSync(p)
}
