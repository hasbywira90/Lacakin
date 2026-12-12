// Data konsol dispatcher yang tersimpan di server (pengganti persist/localStorage untuk konsol).
//   - loadState(day) memuat semuanya sekali sebelum konsol tampil, sehingga state awal React bisa dibaca sinkron.
//   - remote.get/set: dokumen pengaturan dan data induk; set disimpan ke server dengan jeda singkat per kunci.
//   - appendAudit: jejak keputusan hanya ditambah (server mengisi nama pelaku dari sesi).
//   - saveDecisions / clearSimulatedDecisions / saveOrders: decision_record dan unggahan order harian.
// Status penyimpanan (menyimpan / tersimpan / gagal) bisa dilanggan untuk ditampilkan di layar.
import { api } from './api.js'

let cache = null
const timers = new Map()
const listeners = new Set()
let status = { pending: 0, error: null, at: null }
const emit = (patch) => { status = { ...status, ...patch }; listeners.forEach((f) => f(status)) }
export const getSaveStatus = () => status
export const subscribeSave = (f) => { listeners.add(f); return () => listeners.delete(f) }

// jalankan satu penyimpanan dan catat hasilnya; galat tidak dilempar ke layar, tapi tampil sebagai status "gagal"
async function track(p) {
  emit({ pending: status.pending + 1 })
  try { const r = await p; emit({ pending: status.pending - 1, error: null, at: Date.now() }); return r } catch (e) {
    emit({ pending: status.pending - 1, error: e.message }); return null
  }
}

export async function loadState(day) {
  cache = await api(`/api/state?day=${encodeURIComponent(day)}`)
  return cache
}
export const initial = () => cache

export const remote = {
  get: (k, d) => (cache?.docs && Object.hasOwn(cache.docs, k) ? cache.docs[k] : d),
  set: (k, v) => {
    if (cache) cache.docs[k] = v
    clearTimeout(timers.get(k))
    timers.set(k, setTimeout(() => { timers.delete(k); track(api(`/api/docs/${k}`, { method: 'PUT', body: { value: v ?? null } })) }, 400))
  },
}

// kirim yang masih tertunda (mis. sebelum keluar)
export async function flush() {
  const keys = [...timers.keys()]
  for (const k of keys) { clearTimeout(timers.get(k)); timers.delete(k) }
  await Promise.all(keys.map((k) => track(api(`/api/docs/${k}`, { method: 'PUT', body: { value: cache?.docs?.[k] ?? null } }))))
}

const auditView = (e) => ({ ...e, t: new Date(e.ts).toLocaleTimeString('en-GB', { hour12: false }) })
export const initialAudit = () => (cache?.audit ?? []).map(auditView)
export const appendAudit = async ({ text, scenario, reason, ...extra }) => {
  const r = await track(api('/api/audit', { method: 'POST', body: { text, scenario, reason, extra: Object.keys(extra).length ? extra : undefined } }))
  return r ? auditView(r) : null
}

export const saveDecisions = (records) => (records.length ? track(api('/api/decisions', { method: 'POST', body: { records } })) : null)
export const clearSimulatedDecisions = () => track(api('/api/decisions?simulated=1', { method: 'DELETE' }))
export const saveOrders = (day, name, orders, simulated) => track(api('/api/orders', { method: 'POST', body: { day, name, orders, simulated } }))
