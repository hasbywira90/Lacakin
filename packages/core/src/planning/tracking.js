// Telemetri SIMULASI: posisi kendaraan diturunkan dari jadwal rencana solver, ditambah faktor kemacetan acak-tetap per kendaraan.
// Bukan GPS nyata. Di dokumen produk, pelacakan real-time sengaja ditunda; ini hanya agar dispatcher bisa melihat rencana berjalan.
import { K, legKm } from './solver.js'

const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }
export const slowFactor = (id) => 1 + ((hash(id) % 100) / 100) * 0.35 // 1.00–1.35× lebih lambat dari rencana

// Garis satu ruas a -> b: bentuk jalan dari mesin rute bila ada (lineOf), selain itu garis lurus.
// cum = jarak kumulatif relatif (0..1) di sepanjang garis, dipakai untuk menempatkan kendaraan sesuai kemajuan waktu.
const flat = (p) => Math.hypot(p[0], p[1] * Math.cos((p[0] * Math.PI) / 180))
function legLine(a, b, lineOf) {
  const g = lineOf?.(a, b)
  const pts = Array.isArray(g) && g.length >= 2 ? g : [a, b]
  const d = [0]
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + flat([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]))
  const L = d[d.length - 1] || 1
  return { pts, cum: d.map((x) => x / L), road: pts !== g ? false : true }
}
// titik pada fraksi x (0..1) di sepanjang garis, plus indeks titik terakhir yang sudah dilewati
function along(line, x) {
  const { pts, cum } = line
  if (x <= 0) return { pos: pts[0], i: 0 }
  if (x >= 1) return { pos: pts[pts.length - 1], i: pts.length - 1 }
  let i = 1
  while (i < cum.length - 1 && cum[i] < x) i++
  const k = (x - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)
  return { pos: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k], i: i - 1 }
}

// Bangun segmen waktu satu kendaraan. f = faktor kemacetan (1 = sesuai rencana).
function timeline(route, orders, f, lineOf) {
  const own = route.kind === 'own'
  const pts = route.kind === 'own' ? route.path : [route.path[0], route.path[1], route.path[0]]
  const start = own ? K.departH : K.vendorDepartH
  const segs = []
  let t = start, stopIdx = 0
  const n = own ? route.seq.length : 1
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1]
    const km = legKm(a, b), dur = (km / K.speedKmh) * f
    segs.push({ kind: 'drive', t0: t, t1: t + dur, a, b, km, stop: i, line: legLine(a, b, lineOf) })
    t += dur
    segs.push({ kind: 'service', t0: t, t1: t + K.serviceH, a: b, b, km: 0, stop: i })
    t += K.serviceH
  }
  const a = pts[n], b = pts[n + 1]
  const km = legKm(a, b), dur = (km / K.speedKmh) * f
  segs.push({ kind: 'return', t0: t, t1: t + dur, a, b, km, stop: n, line: legLine(a, b, lineOf) })
  return { start, end: t + dur, segs, orders }
}

// lineOf(a, b) opsional: bentuk jalan ruas a -> b ([[lat, lng], ...]) dari mesin rute; tanpa itu kendaraan bergerak lurus.
export function buildTrack(route, ordersById, vendorName, lineOf) {
  const own = route.kind === 'own'
  const orders = own ? route.seq : [ordersById[route.orderId]]
  const f = slowFactor(route.id + (own ? '' : route.orderId))
  const planned = timeline(route, orders, 1, lineOf)
  const actual = timeline(route, orders, f, lineOf)
  const loadTotal = orders.reduce((s, o) => s + o.kg, 0)
  // path: seluruh rute menyusuri jalan (untuk digambar di peta)
  const path = actual.segs.filter((s) => s.line).flatMap((s, i) => (i ? s.line.pts.slice(1) : s.line.pts))
  return { id: own ? route.id : `${vendorName}`, key: own ? route.id : route.id + '/' + route.orderId, own, orders, planned, actual, f, loadTotal, route, hub: route.path[0], path, onRoad: actual.segs.some((s) => s.line?.road) }
}


// Keadaan pada jam simulasi t.
export function trackAt(tr, t) {
  const { actual, planned, orders } = tr
  const segs = actual.segs
  let pos = tr.hub, state = 'wait', label = 'Di hub, belum berangkat', speed = 0, driven = 0, seg = null, cur = null
  if (t >= actual.end) { state = 'done'; label = 'Selesai, kembali ke hub'; driven = segs.reduce((a, x) => a + x.km, 0) }
  else if (t >= actual.start) {
    seg = segs.find((s) => t >= s.t0 && t < s.t1)
    const x = (t - seg.t0) / (seg.t1 - seg.t0)
    pos = seg.kind === 'service' ? seg.b : along(seg.line, x).pos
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
    if (s.t1 <= t) { if (s.line) trail.push(...s.line.pts.slice(1)) }
    else if (s === seg && s.kind !== 'service') { const p = along(s.line, (t - s.t0) / (s.t1 - s.t0)); trail.push(...s.line.pts.slice(1, p.i + 1), pos); break } else if (s.t0 > t) break
  }
  return { pos, state, label, speed, driven, progress, stops, atRisk, watch, delivered, remaining: tr.loadTotal - delivered, nextStop, trail, cur }
}

export const fmtClock = (h) => {
  const m = Math.round(h * 60), hh = Math.floor(m / 60) % 24, mm = m % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}
