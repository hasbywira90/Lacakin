// Penyimpanan bersama antar-tab (demo, tanpa backend). Konsol dispatcher dan Aplikasi Driver berjalan di tab
// berbeda pada browser yang sama dan bertukar data lewat localStorage + event "storage".
// Untuk lintas perangkat, ganti modul ini dengan klien WebSocket/REST ke backend sungguhan.
import { activeCompanyId } from '../data/data.js'

const NS = `lacakin.${activeCompanyId()}` // data tiap perusahaan terpisah di penyimpanan peramban
const KEYS = { plan: `${NS}.plan`, drivers: `${NS}.drivers`, tickets: `${NS}.tickets`, scans: `${NS}.scans`, chats: `${NS}.chats`, session: 'lacakin.session' }
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } }
const write = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* penyimpanan penuh atau diblokir */ }
  window.dispatchEvent(new CustomEvent('lacakin-local', { detail: k })) // event 'storage' tidak menyala di tab yang sama
}

// rencana yang dipublikasikan dispatcher
export const publishPlan = (snap) => write(KEYS.plan, snap)

// posisi dan status driver (satu entri per driver)
export function postDriver(u) {
  const all = read(KEYS.drivers, {})
  all[u.driverId] = { ...all[u.driverId], ...u, ts: Date.now() }
  write(KEYS.drivers, all)
}
export function clearDriver(id) {
  const all = read(KEYS.drivers, {})
  delete all[id]
  write(KEYS.drivers, all)
}
export const FRESH_MS = 15000
export const isFresh = (u) => !!u && Date.now() - u.ts < FRESH_MS

// ---- pindaian status driver (ambil muatan, berangkat, tiba, selesai bongkar) ----
export function postScan(sc) {
  const list = read(KEYS.scans, [])
  write(KEYS.scans, [{ ts: Date.now(), ...sc }, ...list].slice(0, 300))
}

// ---- jalur pesan dispatcher <-> driver, satu percakapan per driver ----
export function postChat(driverId, msg) {
  const all = read(KEYS.chats, {})
  all[driverId] = [...(all[driverId] ?? []), { ts: Date.now(), ...msg }].slice(-100)
  write(KEYS.chats, all)
}

// ---- tiket laporan driver (ditangani Layanan Pelanggan) ----
export const readTickets = () => read(KEYS.tickets, [])
export function createTicket(t) {
  const list = readTickets()
  const n = list.reduce((m, x) => Math.max(m, x.n), 0) + 1
  const ticket = { id: `TKT-${String(n).padStart(4, '0')}`, n, ts: Date.now(), status: 'baru', priority: 'sedang', messages: [], ...t }
  write(KEYS.tickets, [ticket, ...list].slice(0, 200))
  return ticket
}
export function updateTicket(id, patch) {
  write(KEYS.tickets, readTickets().map((x) => (x.id === id ? { ...x, ...patch } : x)))
}
// pesan pertama dari staf mengubah tiket baru menjadi diproses dan mencatat waktu respons pertama
export function addMessage(id, msg) {
  write(KEYS.tickets, readTickets().map((x) => {
    if (x.id !== id) return x
    const m = { ts: Date.now(), ...msg }
    const staff = msg.from === 'cs'
    return { ...x, messages: [...x.messages, m], status: staff && x.status === 'baru' ? 'diproses' : x.status === 'selesai' && !staff ? 'diproses' : x.status, firstReplyTs: x.firstReplyTs ?? (staff ? m.ts : undefined) }
  }))
}

// penyimpanan kecil per perusahaan untuk data konsol dispatcher (keputusan nyata, mode bayangan, jejak keputusan)
export const persist = { get: (k, d) => read(`${NS}.${k}`, d), set: (k, v) => { try { localStorage.setItem(`${NS}.${k}`, JSON.stringify(v)) } catch { /* penyimpanan penuh */ } } }

// versi rencana terakhir yang diterima tiap driver (agar banner "rencana diperbarui" tidak muncul berulang)
export const getAck = (driverId) => read(`${NS}.ack.${driverId}`, 0)
export const setAck = (driverId, rev) => { try { localStorage.setItem(`${NS}.ack.${driverId}`, JSON.stringify(rev)) } catch { /* diabaikan */ } }

// sesi login {role, id} (per tab, hilang saat tab ditutup)
export const getSession = () => { try { return JSON.parse(sessionStorage.getItem(KEYS.session)) } catch { return null } }
export const setSession = (s) => { try { sessionStorage.setItem(KEYS.session, JSON.stringify(s)) } catch { /* diabaikan */ } }
export const clearSession = () => { try { sessionStorage.removeItem(KEYS.session) } catch { /* diabaikan */ } }

// ---- baca dan langganan data bersama (plan, drivers, tickets, scans, chats) ----
// Dipakai hook useShared (src/shared/hooks/useShared.js). Pengganti backend cukup menyediakan dua fungsi ini
// (mis. dari REST + SSE/WebSocket) dengan bentuk yang sama.
const fallbacks = { plan: null, drivers: {}, tickets: [], scans: [], chats: {} }
export const readShared = (name) => read(KEYS[name], fallbacks[name])
export function subscribeShared(name, onChange) {
  const onStorage = (e) => { if (e.key === KEYS[name] || e.key === null) onChange(readShared(name)) }
  const onLocal = (e) => { if (e.detail === KEYS[name]) onChange(readShared(name)) }
  window.addEventListener('storage', onStorage) // tab lain
  window.addEventListener('lacakin-local', onLocal) // tab yang sama
  return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('lacakin-local', onLocal) }
}
