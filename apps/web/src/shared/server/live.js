// Data lapangan dari server (pengganti localStorage antar-tab): rencana terbit, posisi driver, pindaian, pesan,
// tiket, versi rencana yang diterima driver, dan daftar akun tim. Server menyaring isinya menurut role.
//   - startLive() memuat semuanya lalu membuka aliran SSE /api/live/stream; tiap kabar "change" mengambil ulang
//     bagian yang berubah. EventSource menyambung ulang sendiri; setelah tersambung lagi semua bagian dimuat ulang.
//   - readShared/subscribeShared dipakai hook useShared; fungsi tulis (publishPlan, postDriver, ...) mengirim ke server
//     dan langsung memperbarui salinan lokal agar layar terasa cepat.
import { api, UNAUTH_EVENT } from './api.js'

const FALLBACK = { plan: null, drivers: {}, scans: [], chats: {}, tickets: [], ack: 0, team: [], status: { connected: false, error: null } }
let data = { ...FALLBACK }
let me = null, es = null, started = false, retry = null
const listeners = new Map() // nama bagian -> Set<fn>

function put(name, v) {
  data = { ...data, [name]: v }
  listeners.get(name)?.forEach((f) => f(v))
}
const setStatus = (patch) => put('status', { ...data.status, ...patch })
const fail = (e) => { setStatus({ error: e.message }); return null }

export const readShared = (name) => data[name] ?? FALLBACK[name]
export function subscribeShared(name, fn) {
  if (!listeners.has(name)) listeners.set(name, new Set())
  listeners.get(name).add(fn)
  return () => listeners.get(name)?.delete(fn)
}

// ambil ulang satu bagian; permintaan yang bertumpuk untuk bagian yang sama digabung
const inflight = new Map()
async function refresh(name) {
  if (inflight.has(name)) { inflight.set(name, true); return }
  inflight.set(name, false)
  try {
    do {
      inflight.set(name, false)
      const j = await api(`/api/live?only=${encodeURIComponent(name)}`)
      if (!started) return
      put(name, j[name])
    } while (inflight.get(name))
  } catch (e) { fail(e) } finally { inflight.delete(name) }
}

async function loadAll() {
  const j = await api('/api/live')
  for (const [k, v] of Object.entries(j)) put(k, v)
}

function open() {
  if (!started) return
  es = new EventSource('/api/live/stream')
  let first = true
  es.addEventListener('ready', () => {
    setStatus({ connected: true, error: null })
    if (!first) loadAll().catch(fail) // tersambung lagi: kabar selama terputus mungkin terlewat
    first = false
  })
  es.addEventListener('change', (e) => { try { refresh(JSON.parse(e.data).name) } catch { /* kabar rusak diabaikan */ } })
  es.addEventListener('logout', () => { stopLive(); window.dispatchEvent(new Event(UNAUTH_EVENT)) })
  es.onerror = () => {
    setStatus({ connected: false })
    if (es.readyState === EventSource.CLOSED) { // ditolak server (mis. sesi habis): periksa sesi, coba lagi nanti
      es = null
      clearTimeout(retry)
      retry = setTimeout(() => { if (!started) return; api('/api/live?only=ack').then(() => open()).catch(() => { retry = setTimeout(open, 10000) }) }, 3000)
    }
  }
}

export async function startLive(user) {
  if (started && me?.id === user.id) return
  stopLive()
  me = user; started = true
  await loadAll()
  open()
}

export function stopLive() {
  started = false
  clearTimeout(retry); clearTimeout(planTimer); clearTimeout(posTimer)
  es?.close(); es = null
  data = { ...FALLBACK }
  for (const [k, set] of listeners) set.forEach((f) => f(data[k]))
}

// ---------------------------------------------------------------- dispatcher: rencana terbit
// dikirim dengan jeda singkat dan hanya bila isinya berubah (efek React bisa menerbitkan rencana yang sama berulang)
let planTimer = null, planSent = ''
export function publishPlan(snap) {
  put('plan', snap)
  const { ts, ...rest } = snap
  const sig = JSON.stringify(rest)
  if (sig === planSent) return
  clearTimeout(planTimer)
  planTimer = setTimeout(() => {
    api('/api/live/plan', { method: 'PUT', body: { plan: rest } }).then(() => { planSent = sig }).catch(fail)
  }, 400)
}

// ---------------------------------------------------------------- driver: posisi (paling sering tiap 2 detik)
const POS_MS = 2000
let posTimer = null, posLast = 0, posNext = null
export function postDriver(u) {
  const body = { lat: u.lat, lng: u.lng, speed: u.speed ?? 0, phase: u.phase, stopIdx: u.stopIdx ?? 0, source: u.source, accuracy: u.accuracy ?? undefined }
  put('drivers', { ...data.drivers, [u.driverId]: { ...data.drivers[u.driverId], ...u, ts: Date.now() } })
  posNext = body
  const wait = POS_MS - (Date.now() - posLast)
  if (wait <= 0) return sendPos()
  if (!posTimer) posTimer = setTimeout(sendPos, wait)
}
function sendPos() {
  clearTimeout(posTimer); posTimer = null
  if (!posNext) return
  const b = posNext; posNext = null; posLast = Date.now()
  api('/api/live/status', { method: 'PUT', body: b }).catch(fail)
}
export function clearDriver(id) {
  clearTimeout(posTimer); posTimer = null; posNext = null
  const { [id]: _gone, ...rest } = data.drivers
  put('drivers', rest)
  if (started && me?.role === 'driver') api('/api/live/status', { method: 'DELETE' }).catch(fail)
}

// ---------------------------------------------------------------- pindaian dan pesan
export function postScan(sc) {
  put('scans', [{ ts: Date.now(), ...sc }, ...data.scans].slice(0, 300))
  return api('/api/live/scans', { method: 'POST', body: { step: sc.step, stopIdx: sc.stopIdx ?? 0 } }).catch(fail)
}
export function postChat(driverId, msg) {
  put('chats', { ...data.chats, [driverId]: [...(data.chats[driverId] ?? []), { ts: Date.now(), from: me?.role, name: me?.name, text: msg.text }] })
  return api(`/api/live/chats/${encodeURIComponent(driverId)}`, { method: 'POST', body: { text: msg.text } }).catch(fail)
}

// ---------------------------------------------------------------- tiket
const upsertTicket = (t) => put('tickets', [t, ...data.tickets.filter((x) => x.id !== t.id)].sort((a, b) => b.n - a.n))
export async function createTicket(t) {
  const tk = await api('/api/live/tickets', { method: 'POST', body: { category: t.category, description: t.description, priority: t.priority, stopIdx: t.stopIdx, dest: t.dest, orderId: t.orderId } })
  upsertTicket(tk)
  return tk
}
export function updateTicket(id, patch) {
  return api(`/api/live/tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: patch.status, priority: patch.priority } }).then(upsertTicket).catch(fail)
}
export function addMessage(id, msg) {
  return api(`/api/live/tickets/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { text: msg.text } }).then(upsertTicket).catch(fail)
}

// ---------------------------------------------------------------- versi rencana yang sudah diterima driver
export const getAck = () => data.ack ?? 0
export function setAck(rev) {
  put('ack', rev)
  return api('/api/live/ack', { method: 'PUT', body: { rev } }).catch(fail)
}

// ---------------------------------------------------------------- akun tim (khusus dispatcher)
export async function addMember(m) { const r = await api('/api/team', { method: 'POST', body: m }); refresh('team'); return r }
export async function updateMember(username, patch) { const r = await api(`/api/team/${encodeURIComponent(username)}`, { method: 'PATCH', body: patch }); refresh('team'); return r }
export const resetMemberPassword = (username, password) => api(`/api/team/${encodeURIComponent(username)}/password`, { method: 'POST', body: password ? { password } : {} })
