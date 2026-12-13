// Pemberitahuan perubahan data lapangan ke koneksi SSE yang terbuka, per perusahaan.
// Di dalam satu proses (cukup untuk satu kontainer aplikasi). Bila aplikasi dijalankan lebih dari satu proses,
// ganti dengan PostgreSQL LISTEN/NOTIFY agar semua proses menerima perubahan yang sama.
const subs = new Map() // companyId -> Set<fn(change)>

// change: { name: 'plan'|'drivers'|'scans'|'chats'|'tickets'|'ack'|'team', driverId?: username }
export function notify(companyId, change) {
  for (const fn of subs.get(companyId) ?? []) {
    try { fn(change) } catch { /* satu koneksi rusak tidak boleh menghentikan yang lain */ }
  }
}

export function subscribe(companyId, fn) {
  if (!subs.has(companyId)) subs.set(companyId, new Set())
  subs.get(companyId).add(fn)
  return () => { const s = subs.get(companyId); s?.delete(fn); if (s && !s.size) subs.delete(companyId) }
}

export const subscriberCount = () => [...subs.values()].reduce((n, s) => n + s.size, 0)
