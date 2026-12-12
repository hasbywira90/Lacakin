// Prediksi rute: ETA tiap stop dengan penundaan cuaca. DIHITUNG KODE (deterministik), bukan ditebak LLM.
// Faktor kecepatan di bawah adalah ASUMSI tim, belum dikalibrasi dengan data pengiriman nyata.
import { HUBS, orderPos } from '../data/data.js'
import { K, legKm } from './solver.js'
import { WX_POINTS } from '../conditions/weather.js'
import { LEVELS } from '../conditions/traffic.js'

export const SPEED_FACTOR = { 'sangat-lebat': 0.55, lebat: 0.7, sedang: 0.85, ringan: 0.95 } // pengali kecepatan rata-rata
const FLOOD_FACTOR = 0.5, FLOOD_RADIUS_KM = 2
const hubPos = (id) => HUBS.find((h) => h.id === id).pos
const rad = (x) => (x * Math.PI) / 180
function straight(a, b) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1])
  return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2))
}
const nearestWx = (rain, pos) => {
  let best = null, bd = Infinity
  for (const r of rain) { const d = straight(r.pos, pos); if (d < bd) { bd = d; best = r } }
  return best
}
const fmtH = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`

const TRAFFIC_RADIUS_KM = 3 // titik pantau lalu lintas dianggap mewakili jalan di sekitarnya dalam radius ini (asumsi kasar)
const CCTV_RADIUS_KM = 3 // kamera dianggap mewakili kondisi jalan dalam radius ini (asumsi kasar)
// kondisi di satu titik: hujan terdekat + laporan banjir + kamera CCTV terdekat yang bermasalah
function conditionAt(wx, pos) {
  const r = nearestWx(wx.rain, pos)
  const flood = wx.floods.find((f) => straight([f.lat, f.lng], pos) <= FLOOD_RADIUS_KM)
  const rainF = r?.level ? SPEED_FACTOR[r.level.k] : 1
  let cam = null, cd = CCTV_RADIUS_KM
  for (const v of wx.vision ?? []) { if (v.info.sev === 'rendah') continue; const d = straight([v.lat, v.lng], pos); if (d <= cd) { cd = d; cam = v } }
  let tr = null, td = TRAFFIC_RADIUS_KM
  for (const t of wx.traffic ?? []) { if (t.factor >= 1) continue; const d = straight(t.pos, pos); if (d <= td) { td = d; tr = t } }
  const factor = Math.min(flood ? Math.min(rainF, FLOOD_FACTOR) : rainF, cam ? cam.info.factor : 1, tr ? tr.factor : 1)
  return { factor, traffic: tr ? { name: tr.name, level: tr.level, label: `${LEVELS[tr.level].label.toLowerCase()} ${tr.currentSpeed} km/jam (lancar ${tr.freeFlowSpeed})` } : null, rain: r?.level ?? null, rainName: r?.name, flood: !!flood, cctv: cam ? { name: cam.name, label: cam.info.headline + (cam.info.topType && cam.info.traffic !== 'Lancar' ? ` · ${cam.info.traffic}` : ''), simulated: !!cam.simulated } : null }
}

// pengali kecepatan per titik untuk solver (hasil di-cache per titik; pos berasal dari konstanta HUBS/ZONES)
export function speedFactorFn(wx) {
  const memo = new Map()
  return (pos) => { const k = pos[0] + ',' + pos[1]; let f = memo.get(k); if (f === undefined) { f = conditionAt(wx, pos).factor; memo.set(k, f) } return f }
}
// ringkasan kondisi yang sedang memengaruhi jalan (untuk alasan usulan rencana ulang)
export function describeConditions(wx) {
  const out = []
  const wet = wx.rain.filter((r) => r.level).sort((a, b) => b.rate - a.rate).slice(0, 3)
  if (wet.length) out.push(wet.map((r) => `${r.level.label.toLowerCase()} di ${r.name}`).join(', '))
  if (wx.floods.length) out.push(`${wx.floods.length} laporan banjir${wx.floods[0].area ? ` (mis. ${wx.floods[0].area})` : ''}`)
  const bad = (wx.vision ?? []).filter((v) => v.info.sev !== 'rendah').slice(0, 3)
  if (bad.length) out.push(bad.map((v) => `${v.info.headline.toLowerCase()} di ${v.name}`).join(', '))
  const jam = (wx.traffic ?? []).filter((t) => t.factor < 1).sort((a, b) => a.factor - b.factor).slice(0, 3)
  if (jam.length) out.push(jam.map((t) => `${LEVELS[t.level].label.toLowerCase()} di ${t.name} (${t.currentSpeed} km/jam, lancar ${t.freeFlowSpeed})`).join(', '))
  return out
}

// stops: [{order}], start: posisi awal, departH: jam berangkat. Mengembalikan ETA dasar vs ETA dengan cuaca.
function simulate(start, departH, orders, wx) {
  let cur = start, tBase = departH, tWx = departH
  const out = []
  for (const o of orders) {
    const dest = orderPos(o), d = legKm(cur, dest)
    const c = conditionAt(wx, dest), c0 = conditionAt(wx, cur)
    const f = Math.min(c.factor, c0.factor) // leg dipengaruhi kondisi terburuk di ujung mana pun
    tBase += d / K.speedKmh; tWx += d / (K.speedKmh * f)
    out.push({ order: o, arriveBase: tBase, arriveWx: tWx, slack: o.deadline - tWx, slackBase: o.deadline - tBase, delayMin: (tWx - tBase) * 60, cond: c })
    tBase += K.serviceH; tWx += K.serviceH; cur = dest
  }
  return out
}

const risk = (stops) => {
  const worst = Math.min(...stops.map((s) => s.slack))
  return worst < 0 ? 'tinggi' : worst < 0.5 ? 'sedang' : 'rendah'
}

// plan: keluaran solver; wx: {rain, floods}. Satu entri per rute armada sendiri dan per perjalanan vendor.
export function predictRoutes(plan, wx) {
  if (!plan) return []
  const orderOf = Object.fromEntries(plan.rows.map((r) => [r.order.id, r.order]))
  const out = []
  for (const r of plan.routes) {
    if (!r.seq.length) continue
    const stops = simulate(hubPos(r.hub), K.departH, r.seq, wx)
    out.push({ key: r.id, id: r.id, own: true, stops, risk: risk(stops), delayMin: stops.at(-1).delayMin, weatherHit: stops.some((s) => s.cond.rain || s.cond.flood || s.cond.cctv || s.cond.traffic) })
  }
  for (const v of plan.vendorTrips) {
    const o = orderOf[v.orderId]; if (!o) continue
    const stops = simulate(hubPos(o.hub), K.vendorDepartH, [o], wx)
    out.push({ key: `${v.id}:${v.orderId}`, id: `${v.id} · ${v.orderId}`, own: false, stops, risk: risk(stops), delayMin: stops[0].delayMin, weatherHit: !!(stops[0].cond.rain || stops[0].cond.flood || stops[0].cond.cctv || stops[0].cond.traffic) })
  }
  const rank = { tinggi: 0, sedang: 1, rendah: 2 }
  return out.sort((a, b) => rank[a.risk] - rank[b.risk] || b.delayMin - a.delayMin)
}

// ringkasan kecil untuk dikirim ke LLM: hanya fakta hasil hitung
export const toBrief = (preds) => preds.slice(0, 8).map((p) => ({
  id: p.id, jenis: p.own ? 'armada sendiri' : 'vendor', risiko: p.risk, tambahan_menit: Math.round(p.delayMin),
  stop: p.stops.map((s) => ({ tujuan: s.order.dest, batas_jam: s.order.deadline, tiba_normal: fmtH(s.arriveBase), tiba_prakiraan: fmtH(s.arriveWx), sisa_waktu_jam: Math.round(s.slack * 10) / 10, hujan: s.cond.rain?.label ?? null, banjir: s.cond.flood, cctv: s.cond.cctv?.label ?? null, lalu_lintas: s.cond.traffic?.label ?? null })),
}))
export { fmtH }
