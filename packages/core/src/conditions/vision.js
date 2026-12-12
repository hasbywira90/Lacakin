// Computer vision CCTV (sisi klien): penyimpanan bersama hasil pindai, mode demo SIMULASI, dan turunan tingkat risiko.
// Semua hasil nyata adalah DUGAAN model dari beberapa frame; dispatcher dapat menandai "benar" atau "abaikan".
import { CV_DEMO, HUBS } from '../data/data.js'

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

// ---- data demo (SIMULASI): agar penanda merah/oranye tampil andal saat presentasi ----
const DEMO = CV_DEMO // titik contoh per perusahaan (src/core/companies)
const HUB_IDS = new Set(HUBS.map((h) => h.id))

// ---- penyimpanan bersama ----
const st = { cams: [], results: {}, scanning: false, err: null, ts: null, demo: false, auto: false, verdict: {}, loaded: false }
const subs = new Set()
const emit = () => { const snap = { ...st }; subs.forEach((f) => f(snap)) }
let timer = null

async function loadList() {
  try { const j = await (await fetch('/api/vision/list')).json(); st.cams = (j.cams ?? []).filter((c) => HUB_IDS.has(c.hub)); const ok = new Set(st.cams.map((c) => c.id)); for (const r of j.results ?? []) if (ok.has(r.id)) st.results[r.id] = r } catch (e) { st.err = e.message }
  st.loaded = true; emit()
}
export async function scanNow() {
  if (st.scanning) return
  if (!st.cams.length) { st.err = 'Belum ada kamera CCTV publik di wilayah ini. Mode demo tetap bisa dipakai.'; emit(); return }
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
export const setDemo = (v) => { st.demo = v; emit() }
export const setVerdict = (id, v) => { st.verdict = { ...st.verdict, [id]: v }; emit() }
export function setAuto(v) {
  st.auto = v; clearInterval(timer); timer = null
  if (v) { scanNow(); timer = setInterval(scanNow, 10 * 60 * 1000) }
  emit()
}

const demoItems = (cams) => DEMO.map((d) => { const c = d.near && cams.find((x) => x.id === d.near); return { id: d.id, name: d.name, road: d.road, lat: c ? c.lat : d.fallback[0], lng: c ? c.lng : d.fallback[1], ts: Date.now(), status: 'ok', traffic: d.traffic, events: d.events, note: d.note, quality: 'baik', simulated: true } })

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
  const raw = s.demo ? demoItems(s.cams) : Object.values(s.results).filter((r) => r.status === 'ok')
  const all = raw.map((r) => ({ ...r, info: itemInfo(r), verdict: s.verdict[r.id] ?? null }))
  const items = all.filter((r) => r.verdict !== 'dismissed') // yang diabaikan dispatcher tidak dipakai di peta maupun prediksi
  return {
    ...s, items, all, flagged: items.filter((r) => r.info.sev !== 'rendah'),
    offline: s.demo ? [] : Object.values(s.results).filter((r) => r.status === 'offline'),
    scanNow, setDemo, setAuto, setVerdict,
  }
}
