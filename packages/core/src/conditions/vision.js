// Computer vision CCTV (sisi klien): penyimpanan bersama hasil pindai dan turunan tingkat risiko.
// Semua hasil nyata adalah DUGAAN model dari beberapa frame; dispatcher dapat menandai "benar" atau "abaikan".
import { HUBS } from '../data/data.js'
import { camsNear } from './cctv.js'

export const EVENT_META = {
  kecelakaan: { label: 'Dugaan kecelakaan', sev: 'tinggi', factor: 0.4, rank: 0 },
  demonstrasi: { label: 'Kerumunan / demonstrasi', sev: 'tinggi', factor: 0.5, rank: 1 },
  banjir: { label: 'Genangan / banjir', sev: 'tinggi', factor: 0.5, rank: 2 },
  pekerjaan_jalan: { label: 'Pekerjaan jalan', sev: 'sedang', factor: 0.8, rank: 3 },
  kendaraan_berhenti: { label: 'Kendaraan berhenti', sev: 'sedang', factor: 0.9, rank: 4 },
  lampu_darurat: { label: 'Lampu darurat', sev: 'sedang', factor: 0.9, rank: 5 },
  orang_di_jalan: { label: 'Orang di jalan', sev: 'sedang', factor: 0.9, rank: 6 },
}
export const TRAFFIC_META = { lancar: { label: 'Lancar', sev: 'rendah', factor: 1 }, padat: { label: 'Padat', sev: 'sedang', factor: 0.8 }, macet: { label: 'Macet', sev: 'tinggi', factor: 0.5 } }
export const SEV_COLOR = { tinggi: '#DC2626', sedang: '#EA580C', rendah: '#16A34A' }
const RANK = { tinggi: 2, sedang: 1, rendah: 0 }

// ringkasan satu hasil: tingkat tertinggi, faktor kecepatan terendah, dan judul utama
export function itemInfo(r) {
  const t = TRAFFIC_META[r.traffic] ?? TRAFFIC_META.lancar
  const ev = [...(r.events ?? [])].filter((e) => EVENT_META[e.type]).sort((a, b) => EVENT_META[a.type].rank - EVENT_META[b.type].rank)
  let sev = t.sev, factor = t.factor
  for (const e of ev) { const m = EVENT_META[e.type]; if (RANK[m.sev] > RANK[sev]) sev = m.sev; factor = Math.min(factor, m.factor) }
  const top = ev[0]
  return { sev, factor, topType: top?.type ?? null, headline: top ? EVENT_META[top.type].label : t.label, traffic: t.label, events: ev }
}

// kamera yang dipantau: paling banyak 6 kamera terdekat (≤ 12 km) dari tiap hub data induk
const nearHubIds = () => new Set(HUBS.flatMap((h) => camsNear(h.pos, 12, 6).map((c) => c.id)))
const camsForHubs = (all) => { const ids = nearHubIds(); return all.filter((c) => ids.has(c.id)) }

// ---- penyimpanan bersama ----
const st = { all: [], cams: [], results: {}, scanning: false, err: null, ts: null, auto: false, verdict: {}, loaded: false }
const subs = new Set()
const emit = () => { const snap = { ...st }; subs.forEach((f) => f(snap)) }
let timer = null

async function loadList() {
  try { const j = await (await fetch('/api/vision/list')).json(); st.all = j.cams ?? []; st.cams = camsForHubs(st.all); for (const r of j.results ?? []) st.results[r.id] = r } catch (e) { st.err = e.message }
  st.loaded = true; emit()
}
export async function scanNow() {
  if (st.scanning) return
  st.cams = camsForHubs(st.all)
  if (!st.cams.length) { st.err = 'Belum ada kamera CCTV publik dalam 12 km dari hub. Katalog saat ini baru mencakup Jabodetabek.'; emit(); return }
  st.scanning = true; st.err = null; emit()
  try {
    const r = await fetch('/api/vision/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: st.cams.map((c) => c.id) }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || `Server menjawab ${r.status}`)
    for (const x of j.results ?? []) if (st.cams.some((c) => c.id === x.id)) st.results[x.id] = x
    st.ts = Date.now()
  } catch (e) { st.err = e.message }
  st.scanning = false; emit()
}
export const setVerdict = (id, v) => { st.verdict = { ...st.verdict, [id]: v }; emit() }
export function setAuto(v) {
  st.auto = v; clearInterval(timer); timer = null
  if (v) { scanNow(); timer = setInterval(scanNow, 10 * 60 * 1000) }
  emit()
}


// ---- langganan (dipakai hook useVision di src/shared/hooks/useVision.js) ----
export const getVision = () => ({ ...st })
// fn dipanggil tiap keadaan berubah; memuat daftar kamera sekali. Mengembalikan fungsi berhenti.
export function subscribeVision(fn) {
  subs.add(fn)
  if (!st.loaded) loadList(); else fn({ ...st })
  return () => { subs.delete(fn) }
}

// turunan murni dari satu keadaan: hasil yang dipakai peta dan prediksi, yang ditandai, dan kamera offline
export function visionView(s) {
  const watched = new Set(camsForHubs(s.all ?? []).map((c) => c.id)) // hanya kamera di sekitar hub perusahaan ini
  const raw = Object.values(s.results).filter((r) => r.status === 'ok' && watched.has(r.id))
  const all = raw.map((r) => ({ ...r, info: itemInfo(r), verdict: s.verdict[r.id] ?? null }))
  const items = all.filter((r) => r.verdict !== 'dismissed') // yang diabaikan dispatcher tidak dipakai di peta maupun prediksi
  return {
    ...s, items, all, flagged: items.filter((r) => r.info.sev !== 'rendah'),
    offline: Object.values(s.results).filter((r) => r.status === 'offline' && watched.has(r.id)),
    scanNow, setAuto, setVerdict,
  }
}
