// Memuat perusahaan demo (fixture uji) ke modul data, seperti aplikasi memasang data induk hasil unggahan.
import compA from './company-a.js'
import compB from './company-b.js'
import { setMaster } from '../../src/data/data.js'

export const COMPANIES = { a: compA, b: compB }

function lcg(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }

export function useCompany(id = 'a') {
  const c = COMPANIES[id]
  const locations = Object.fromEntries(Object.entries(c.ZONES).map(([name, pos], i) => [`Z${i}`, { code: `Z${i}`, name, pos }]))
  setMaster({ company: { id, name: c.meta.name, short: c.meta.short }, hubs: c.HUBS, clients: c.CLIENTS, locations })
  // order acak dengan tujuan = nama lokasi (posisi dibaca lewat orderPos)
  const genOrders = (n = c.orders.n, seed = c.orders.seed) => {
    const R = lcg(seed), zones = Object.keys(c.ZONES), clients = Object.keys(c.CLIENTS)
    return Array.from({ length: n }, (_, i) => ({
      id: `${c.orders.prefix}${c.orders.start + i}`,
      client: clients[Math.floor(R() * clients.length)],
      hub: c.HUBS[Math.floor(R() * c.HUBS.length)].id,
      dest: zones[Math.floor(R() * zones.length)],
      kg: Math.round((120 + R() * R() * 3400) / 10) * 10,
      deadline: 10 + Math.floor(R() * 8),
    }))
  }
  return { ...c, locations, genOrders }
}
