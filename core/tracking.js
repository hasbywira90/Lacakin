// Telemetri SIMULASI: posisi kendaraan diturunkan dari jadwal rencana solver, ditambah faktor kemacetan acak-tetap per kendaraan.
// Bukan GPS nyata. Di dokumen produk, pelacakan real-time sengaja ditunda; ini hanya agar dispatcher bisa melihat rencana berjalan.
import { K, legKm } from './solver.js'

const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }
export const slowFactor = (id) => 1 + ((hash(id) % 100) / 100) * 0.35 // 1.00–1.35× lebih lambat dari rencana

// Bangun segmen waktu satu kendaraan. f = faktor kemacetan (1 = sesuai rencana).
function timeline(route, orders, f) {
  const own = route.kind === 'own'
  const pts = route.kind === 'own' ? route.path : [route.path[0], route.path[1], route.path[0]]
  const start = own ? K.departH : K.vendorDepartH
  const segs = []
  let t = start, stopIdx = 0
  const n = own ? route.seq.length : 1
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1]
    const km = legKm(a, b), dur = (km / K.speedKmh) * f
    segs.push({ kind: 'drive', t0: t, t1: t + dur, a, b, km, stop: i })
    t += dur
    segs.push({ kind: 'service', t0: t, t1: t + K.serviceH, a: b, b, km: 0, stop: i })
    t += K.serviceH
  }
  const a = pts[n], b = pts[n + 1]
  const km = legKm(a, b), dur = (km / K.speedKmh) * f
  segs.push({ kind: 'return', t0: t, t1: t + dur, a, b, km, stop: n })
  return { start, end: t + dur, segs, orders }
}

export function buildTrack(route, ordersById, vendorName) {
  const own = route.kind === 'own'
  const orders = own ? route.seq : [ordersById[route.orderId]]
  const f = slowFactor(route.id + (own ? '' : route.orderId))
  const planned = timeline(route, orders, 1)
  const actual = timeline(route, orders, f)
  const loadTotal = orders.reduce((s, o) => s + o.kg, 0)
  return { id: own ? route.id : `${vendorName}`, key: own ? route.id : route.id + '/' + route.orderId, own, orders, planned, actual, f, loadTotal, route, hub: route.path[0] }
}

const lerp = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x]

// Keadaan pada jam simulasi t.
export function trackAt(tr, t) {
  const { actual, planned, orders } = tr
  const segs = actual.segs
  let pos = tr.hub, state = 'wait', label = 'Di hub, belum berangkat', speed = 0, driven = 0, seg = null, cur = null
  if (t >= actual.end) { state = 'done'; label = 'Selesai, kembali ke hub'; driven = segs.reduce((a, x) => a + x.km, 0) }
  else if (t >= actual.start) {
    seg = segs.find((s) => t >= s.t0 && t < s.t1)
    const x = (t - seg.t0) / (seg.t1 - seg.t0)
    pos = lerp(seg.a, seg.b, seg.kind === 'service' ? 0 : x)
    for (const s of segs) { if (s.t1 <= t) driven += s.km; else if (s === seg && s.km) driven += s.km * x }
    if (seg.kind === 'drive') { state = 'drive'; label = `Menuju ${orders[seg.stop].dest}`; speed = (K.speedKmh / tr.f) * (0.85 + 0.3 * Math.abs(Math.sin(t * 40 + seg.stop))) }
    else if (seg.kind === 'service') { state = 'service'; label = `Bongkar di ${orders[seg.stop].dest}` }
    else { state = 'return'; label = 'Kembali ke hub (kosong)'; speed = (K.speedKmh / tr.f) * (0.9 + 0.2 * Math.abs(Math.sin(t * 30))) }
    cur = seg
  }
  // stop: perkiraan tiba vs rencana vs jendela
  const stops = orders.map((o, i) => {
    const dA = actual.segs.find((s) => s.kind === 'drive' && s.stop === i)
    const dP = planned.segs.find((s) => s.kind === 'drive' && s.stop === i)
    const sv = actual.segs.find((s) => s.kind === 'service' && s.stop === i)
    const arrive = dA.t1, plan = dP.t1
    const status = t >= sv.t1 ? 'done' : t >= dA.t1 ? 'now' : 'next'
    return { order: o, arrive, plan, lateMin: (arrive - plan) * 60, slack: o.deadline - arrive, status }
  })
  const atRisk = stops.some((s) => s.status !== 'done' && s.slack < 0)
  const watch = stops.some((s) => s.status !== 'done' && s.slack >= 0 && s.slack < 0.5)
  const delivered = stops.filter((s) => s.status === 'done').reduce((a, s) => a + s.order.kg, 0)
  const nextStop = stops.find((s) => s.status !== 'done')
  const progress = Math.min(1, Math.max(0, (t - actual.start) / (actual.end - actual.start)))
  // jejak yang sudah dilewati
  const trail = [tr.hub]
  for (const s of segs) {
    if (s.t1 <= t) trail.push(s.b)
    else if (s === seg && s.kind !== 'service') { trail.push(pos); break } else if (s.t0 > t) break
  }
  return { pos, state, label, speed, driven, progress, stops, atRisk, watch, delivered, remaining: tr.loadTotal - delivered, nextStop, trail, cur }
}

export const fmtClock = (h) => {
  const m = Math.round(h * 60), hh = Math.floor(m / 60) % 24, mm = m % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}
