// Computer vision CCTV (sisi server): ambil segmen video HLS, ekstrak beberapa frame dengan ffmpeg, lalu minta model
// bahasa-visual memeriksa daftar kejadian. Hasilnya DUGAAN yang harus diverifikasi dispatcher, bukan fakta.
// Hak tayang CCTV milik operator (BPJT/JTD/Jasa Marga dll): periksa syarat penggunaan sebelum dipakai di luar demo.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { CCTV_BY_HUB } from '@lacakin/core/conditions/cctv.js'
// ffmpeg dari sistem (FFMPEG_PATH, mis. di Docker lewat apt) atau dari paket ffmpeg-static
const ffmpegBin = () => { const b = process.env.FFMPEG_PATH || ffmpegStatic; if (!b) throw Object.assign(new Error('ffmpeg tidak tersedia (isi FFMPEG_PATH atau setujui skrip instal ffmpeg-static)'), { status: 503 }); return b }

const run = promisify(execFile)
const get = async (url, ms = 9000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r }

// kamera unik dari katalog hub (yang punya stream HLS)
export const CAMERAS = (() => {
  const seen = new Map()
  for (const [hub, list] of Object.entries(CCTV_BY_HUB)) for (const c of list) if (c.hls && !seen.has(c.id)) seen.set(c.id, { id: c.id, name: c.name, road: c.road, op: c.op, lat: c.lat, lng: c.lng, hls: c.hls, hub })
  return [...seen.values()]
})()

const PROMPT = (name, n) => `Kamu menganalisis ${n} frame berurutan (selang ~3 detik) dari CCTV jalan "${name}". Periksa SATU PER SATU daftar berikut dan jawab apa adanya dari gambar, jangan menebak:
1. kendaraan_berhenti: adakah kendaraan diam di lajur atau bahu jalan (posisinya sama di semua frame)?
2. orang_di_jalan: adakah orang berdiri/berjalan di badan jalan atau bahu?
3. lampu_darurat: adakah lampu rotator/kilat (biru, merah, kuning) atau kendaraan petugas/derek/ambulans?
4. area_kerja: adakah kerucut, barikade, rambu pengalihan, alat berat, atau lajur ditutup?
5. kerumunan: adakah kerumunan orang atau massa di jalan?
6. genangan: adakah genangan air atau banjir di jalan?
Lalu nilai lalu_lintas: lancar (kendaraan melaju, jarak longgar), padat (rapat tapi bergerak), macet (hampir berhenti, antrean panjang).
Balas JSON saja: {"kendaraan_berhenti":{"ada":bool,"bukti":"..."},"orang_di_jalan":{"ada":bool,"bukti":"..."},"lampu_darurat":{"ada":bool,"bukti":"..."},"area_kerja":{"ada":bool,"bukti":"..."},"kerumunan":{"ada":bool,"bukti":"..."},"genangan":{"ada":bool,"bukti":"..."},"lalu_lintas":"lancar|padat|macet","kualitas_gambar":"baik|sedang|buruk","catatan":"..."}. "bukti" wajib menyebut lokasi di gambar (kiri/kanan/atas/bawah).`

// ambil frame dari dua segmen terakhir playlist HLS
async function grabFrames(cam) {
  let url = cam.hls, text = await (await get(url)).text()
  if (!text.includes('#EXTM3U')) throw new Error('bukan manifest HLS')
  if (text.includes('#EXT-X-STREAM-INF')) { // master playlist: ambil varian pertama
    const v = text.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'))
    url = new URL(v, url).href; text = await (await get(url)).text()
  }
  const segs = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(-2)
  if (!segs.length) throw new Error('manifest kosong')
  const bufs = []
  for (const s of segs) bufs.push(Buffer.from(await (await get(new URL(s, url).href, 12000)).arrayBuffer()))
  if (bufs.reduce((n, b) => n + b.length, 0) < 4000) throw new Error('kamera tidak mengirim video (segmen kosong)')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lacakin-cv-'))
  try {
    fs.writeFileSync(path.join(dir, 'in.ts'), Buffer.concat(bufs))
    await run(ffmpegBin(), ['-y', '-loglevel', 'error', '-i', path.join(dir, 'in.ts'), '-vf', 'fps=1/3,scale=640:-2', '-frames:v', '3', path.join(dir, 'f_%d.jpg')], { timeout: 20000 })
    const frames = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => fs.readFileSync(path.join(dir, f)))
    if (!frames.length) throw new Error('tidak ada frame')
    return frames
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

const EVENT_MAP = [['kendaraan_berhenti', 'kendaraan_berhenti'], ['orang_di_jalan', 'orang_di_jalan'], ['lampu_darurat', 'lampu_darurat'], ['area_kerja', 'pekerjaan_jalan'], ['kerumunan', 'demonstrasi'], ['genangan', 'banjir']]

// ubah keluaran model menjadi hasil terstruktur; semua nilai divalidasi terhadap daftar putih
export function normalize(cam, raw, frames) {
  const events = []
  for (const [k, type] of EVENT_MAP) if (raw?.[k]?.ada === true) events.push({ type, evidence: String(raw[k].bukti ?? '').slice(0, 220) })
  const has = (t) => events.some((e) => e.type === t)
  // dugaan kecelakaan: lampu darurat bersama kendaraan diam atau orang di jalan (heuristik, bukan klasifikasi pasti)
  if (has('lampu_darurat') && (has('kendaraan_berhenti') || has('orang_di_jalan'))) events.unshift({ type: 'kecelakaan', evidence: 'Dugaan: lampu darurat terlihat bersama kendaraan diam atau orang di jalan.' })
  const traffic = ['lancar', 'padat', 'macet'].includes(raw?.lalu_lintas) ? raw.lalu_lintas : 'lancar'
  const quality = ['baik', 'sedang', 'buruk'].includes(raw?.kualitas_gambar) ? raw.kualitas_gambar : 'sedang'
  return {
    id: cam.id, name: cam.name, road: cam.road, op: cam.op, lat: cam.lat, lng: cam.lng, ts: Date.now(), status: 'ok',
    traffic, events, quality, note: String(raw?.catatan ?? '').slice(0, 300), thumb: 'data:image/jpeg;base64,' + frames[Math.floor(frames.length / 2)].toString('base64'), frames: frames.length,
  }
}

const cache = new Map()   // id → hasil terakhir
const inflight = new Map() // id → promise (hindari analisis ganda)

export async function analyseCamera(cam, askModel) {
  if (inflight.has(cam.id)) return inflight.get(cam.id)
  const p = (async () => {
    try {
      const frames = await grabFrames(cam)
      const content = [{ type: 'text', text: PROMPT(cam.name, frames.length) }, ...frames.map((f) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + f.toString('base64') } }))]
      const raw = await askModel(content)
      const res = normalize(cam, raw, frames); cache.set(cam.id, res); return res
    } catch (e) {
      const res = { id: cam.id, name: cam.name, road: cam.road, lat: cam.lat, lng: cam.lng, ts: Date.now(), status: 'offline', error: String(e.message).slice(0, 120), traffic: null, events: [] }
      cache.set(cam.id, res); return res
    } finally { inflight.delete(cam.id) }
  })()
  inflight.set(cam.id, p)
  return p
}

export async function scan(ids, askModel, concurrency = 3) {
  const list = ids?.length ? CAMERAS.filter((c) => ids.includes(c.id)) : CAMERAS
  const out = [], queue = [...list]
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => { while (queue.length) out.push(await analyseCamera(queue.shift(), askModel)) }))
  return out
}
export const cached = () => [...cache.values()]
