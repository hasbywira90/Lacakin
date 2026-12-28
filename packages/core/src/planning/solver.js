// Solver alokasi armada sendiri vs vendor (prototipe, jalan di browser).
// Tujuan: Z = α·C + β·T + γ·E + δ·R   (semua dikonversi ke Rupiah-ekuivalen).
// Hard constraint (tidak bisa dikompensasi bobot): kapasitas muatan, jam kerja sopir, jendela waktu pengiriman.
// Order yang tidak punya opsi layak DITANDAI "tidak layak", tidak dihitung diam-diam.
import { HUBS, CLIENTS, orderPos } from '../data/data.js'

// ---- Asumsi (ganti dengan data pelanggan) ----
export const K = {
  fuelPrice: 6800,       // Rp/L solar
  maintPerKm: 900,       // Rp/km perawatan + tol rata-rata
  driverPerHour: 20000,  // Rp/jam biaya sopir yang dialokasikan
  co2PerLiter: 2.62,     // kg CO2/L solar — estimasi dari 72,93 t CO2/TJ (ESDM) × ~35,9 MJ/L
  speedKmh: 28,          // kecepatan rata-rata Jabodetabek
  serviceH: 0.33,        // waktu bongkar per stop (jam)
  roadFactor: 1.3,       // jarak jalan = garis lurus × faktor
  shiftMaxH: 9,          // batas jam kerja sopir
  departH: 8.5,          // keberangkatan armada sendiri (08:30)
  vendorDepartH: 9,      // keberangkatan vendor (09:00)
  vendorLPerKm: 0.2,     // estimasi konsumsi truk vendor
  vot: 120000,           // Rp per jam nilai waktu (bobot β)
  co2Shadow: 1500,       // Rp per kg CO2e (bobot γ)
  fixedPerDay: { CDE: 350000, CDD: 450000, Fuso: 650000 }, // Rp/hari bila kendaraan dipakai (penyusutan, gaji, asuransi dialokasikan)
  defaultPenalty: 300000, // Rp per jam telat untuk klien yang belum ada di daftar klien
}

// ---- asumsi operasional yang bisa diatur dispatcher (Pengaturan → Operasional) ----
// K tetap satu objek yang dibaca semua modul; setOperational menimpa field-nya dari nilai bawaan + isian pengguna.
export const OPS_FIELDS = [
  { key: 'speedKmh', label: 'Kecepatan rata-rata', unit: 'km/jam', min: 10, max: 80, step: 1, desc: 'Dipakai bila waktu tempuh tidak diambil dari mesin rute.' },
  { key: 'serviceH', label: 'Waktu bongkar per stop', unit: 'menit', min: 5, max: 120, step: 5, scale: 60, desc: 'Lama berhenti di tiap tujuan.' },
  { key: 'departH', label: 'Armada sendiri berangkat', unit: 'jam', min: 4, max: 14, step: 0.25, time: true, desc: 'Jam keberangkatan dari hub.' },
  { key: 'vendorDepartH', label: 'Vendor berangkat', unit: 'jam', min: 4, max: 14, step: 0.25, time: true, desc: 'Perkiraan jam truk vendor berangkat.' },
  { key: 'shiftMaxH', label: 'Batas jam kerja sopir', unit: 'jam', min: 4, max: 14, step: 0.5, desc: 'Rute lebih lama dari ini ditandai tidak layak.' },
  { key: 'roadFactor', label: 'Faktor jarak jalan', unit: '× garis lurus', min: 1, max: 2, step: 0.05, desc: 'Dipakai hanya bila mesin rute (OSRM) tidak tersedia.' },
  { key: 'defaultPenalty', label: 'Penalti telat klien baru', unit: 'Rp/jam', min: 0, max: 5000000, step: 10000, desc: 'Untuk klien yang belum ada di data klien.' },
]
export const OPS_DEFAULTS = Object.fromEntries(OPS_FIELDS.map((f) => [f.key, K[f.key]]))
// ops: { speedKmh, ... } dari Pengaturan; nilai di luar batas atau bukan angka diabaikan (kembali ke bawaan)
export function cleanOps(ops) {
  return Object.fromEntries(OPS_FIELDS.map((f) => { const v = Number(ops?.[f.key]); return [f.key, Number.isFinite(v) && v >= f.min * (f.scale ? 1 / f.scale : 1) && v <= f.max * (f.scale ? 1 / f.scale : 1) ? v : OPS_DEFAULTS[f.key]] }))
}
export function setOperational(ops) { Object.assign(K, cleanOps(ops)); return K }

export const PRESETS = {
  // r = bobot penalti keandalan vendor: biaya vendor x (100 - skor)/100 x r. Skenario biaya terendah tidak memakainya (r = 0).
  biaya: { label: 'Biaya terendah', a: 1, b: 0, g: 0, d: 0.3, r: 0 },
  seimbang: { label: 'Seimbang', a: 1, b: 0.5, g: 1, d: 1, r: 0.5 },
  emisi: { label: 'Emisi & SLA ketat', a: 0.6, b: 0.5, g: 10, d: 5, r: 1 },
}

const rad = (x) => (x * Math.PI) / 180
function km(a, b) {
  const R = 6371, dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h)) * K.roadFactor
}
export const legKm = km // jarak garis lurus x faktor jalan (perkiraan); dipakai bila matriks jarak jalan tidak tersedia
const hubPos = (id) => HUBS.find((h) => h.id === id).pos

// order dan kendaraan yang bisa direncanakan dengan data induk saat ini: hub asal dikenal dan tujuan punya koordinat.
// Sisanya (mis. order tersimpan sebelum data hub diganti) disisihkan dan dilaporkan, tidak ditebak dan tidak membuat solver gagal.
export function plannable({ orders = [], vehicles = [] } = {}) {
  const hub = new Set(HUBS.map((h) => h.id))
  const okO = [], okV = [], skipO = [], skipV = []
  for (const o of orders) (hub.has(o.hub) && Array.isArray(zonePos(o)) ? okO : skipO).push(o)
  for (const v of vehicles) (hub.has(v.hub) ? okV : skipV).push(v)
  return { orders: okO, vehicles: okV, skipped: { orders: skipO.map((o) => o.id), vehicles: skipV.map((v) => v.id) } }
}
const zonePos = orderPos
const penalty = (o) => CLIENTS[o.client] ?? K.defaultPenalty

// Lingkungan hitung satu perhitungan:
//  - km(a, b): jarak jalan (ctx.km, mis. dari matriks OSRM) atau perkiraan garis lurus x 1,3
//  - cost: asumsi biaya perusahaan (ctx.cost, bentuk sama dengan asumsi margin); bawaan = konstanta K
// Kecepatan tetap K.speedKmh: rata-rata Jabodetabek, karena durasi lancar dari mesin rute terlalu optimistis untuk jam kerja.
export function costOf(c) {
  const pick = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d)
  return {
    fuelPrice: pick(c?.fuelPrice, K.fuelPrice), maintPerKm: pick(c?.maintPerKm, K.maintPerKm), driverPerHour: pick(c?.driverPerHour, K.driverPerHour),
    fixedPerDay: { ...K.fixedPerDay, ...Object.fromEntries(Object.entries(c?.fixedPerDay ?? {}).filter(([, v]) => Number.isFinite(v) && v >= 0)) },
  }
}
const envOf = (ctx) => ({ km: ctx?.km ?? km, cost: costOf(ctx?.cost) })
const DEFAULT_ENV = envOf(null)

// ---- Rute armada sendiri ----
// fac(pos) = pengali kecepatan di satu titik (<=1 saat hujan, banjir, atau kejadian jalan); bawaan 1 = kondisi normal
const NORMAL = () => 1
function ownRoute(v, orders, optimizeSeq, fac = NORMAL, env = DEFAULT_ENV) {
  const { km } = env, c = env.cost
  const start = hubPos(v.hub)
  let seq = orders
  if (optimizeSeq) { // nearest neighbour
    const left = [...orders], out = []
    let cur = start
    while (left.length) {
      let bi = 0, bd = Infinity
      left.forEach((o, i) => { const d = km(cur, zonePos(o)); if (d < bd) { bd = d; bi = i } })
      const [o] = left.splice(bi, 1); out.push(o); cur = zonePos(o)
    }
    seq = out
  }
  let cur = start, t = K.departH, dist = 0, pen = 0
  const stops = []
  for (const o of seq) {
    const d = km(cur, zonePos(o)); dist += d; t += d / (K.speedKmh * Math.min(fac(cur), fac(zonePos(o))))
    const slack = o.deadline - t
    const p = 0.04 + 0.03 * Math.max(0, t - K.departH - 3) + (slack < 0.5 ? 0.25 : 0)
    pen += Math.min(0.9, p) * penalty(o)
    stops.push({ id: o.id, arrive: t, slack })
    t += K.serviceH; cur = zonePos(o)
  }
  const back = seq.length ? km(cur, start) : 0
  dist += back; t += back / (K.speedKmh * Math.min(fac(cur), fac(start)))
  const hours = seq.length ? t - K.departH : 0
  const load = seq.reduce((s, o) => s + o.kg, 0)
  const reasons = []
  if (load > v.capKg) reasons.push('kapasitas')
  if (hours > K.shiftMaxH) reasons.push('jam kerja')
  if (stops.some((s) => s.slack < 0)) reasons.push('jendela waktu')
  const liters = dist * v.lPerKm
  return {
    kind: 'own', id: v.id, seq, stops, km: dist, emptyKm: back, hours, load, liters,
    cost: seq.length ? dist * (v.lPerKm * c.fuelPrice + c.maintPerKm) + hours * c.driverPerHour + (c.fixedPerDay[v.type] ?? 0) : 0,
    co2: liters * K.co2PerLiter, pen, feasible: reasons.length === 0, reasons, hub: v.hub, cap: v.capKg,
    path: seq.length ? [start, ...seq.map(zonePos), start] : [],
  }
}

// ---- Satu order ke vendor ----
function vendorTrip(vd, o, fac = NORMAL, relFrac = 0, env = DEFAULT_ENV) {
  const d = env.km(hubPos(o.hub), zonePos(o))
  const f = Math.min(fac(hubPos(o.hub)), fac(zonePos(o)))
  const arrive = K.vendorDepartH + d / (K.speedKmh * f)
  const slack = o.deadline - arrive
  const reasons = []
  if (o.kg > vd.maxKg) reasons.push('kapasitas')
  if (slack < 0) reasons.push('jendela waktu')
  const p = Math.min(0.9, 1 - vd.reliability + (slack < 0.5 ? 0.25 : 0))
  const cost = Math.max(vd.min, vd.base + vd.perKm * d + vd.perKg * o.kg)
  return {
    kind: 'vendor', id: vd.id, orderId: o.id, km: d, emptyKm: d, hours: d / (K.speedKmh * f) * 2, load: o.kg,
    cost, rel: cost * relFrac, co2: d * 2 * K.vendorLPerKm * K.co2PerLiter, pen: p * penalty(o), feasible: reasons.length === 0, reasons,
    stops: [{ id: o.id, arrive, slack }], path: [hubPos(o.hub), zonePos(o)],
  }
}

// ---- Evaluasi satu rencana: assign = { orderId: resourceId } ----
export function evalPlan(ctx, assign, optimizeSeq = true) {
  const { vehicles, vendors, orders } = ctx
  const fac = ctx.speedAt ?? NORMAL // opsional: pengali kecepatan per titik dari prediksi cuaca dan CCTV
  const env = envOf(ctx)
  const byRes = {}
  for (const o of orders) { const r = assign[o.id]; if (r) (byRes[r] ||= []).push(o) }
  const routes = [], vendorTrips = []
  for (const v of vehicles) if (byRes[v.id]) routes.push(ownRoute(v, byRes[v.id], optimizeSeq, fac, env))
  const slotsUsed = {}
  for (const vd of vendors) for (const o of byRes[vd.id] || []) { vendorTrips.push(vendorTrip(vd, o, fac, ctx.relFrac?.[vd.id] ?? 0, env)); slotsUsed[vd.id] = (slotsUsed[vd.id] || 0) + 1 }
  const all = [...routes, ...vendorTrips]
  const t = {
    cost: 0, pen: 0, rel: 0, co2: 0, hours: 0, km: 0, emptyKm: 0, ownEmptyKm: 0, ownKm: 0, violations: 0, nOwn: 0, nVendor: 0,
  }
  for (const r of all) {
    t.cost += r.cost; t.pen += r.pen; t.rel += r.rel ?? 0; t.co2 += r.co2; t.hours += r.hours; t.km += r.km
    if (!r.feasible) t.violations += r.kind === 'own' ? r.seq.length : 1
    if (r.kind === 'own') { t.ownEmptyKm += r.emptyKm; t.ownKm += r.km; t.nOwn += r.seq.length } else t.nVendor += 1
  }
  for (const vd of vendors) if ((slotsUsed[vd.id] || 0) > vd.slots) t.violations += slotsUsed[vd.id] - vd.slots
  t.total = t.cost + t.pen
  const usedVeh = routes.filter((r) => r.seq.length)
  t.utilisation = usedVeh.length ? usedVeh.reduce((s, r) => s + r.load / r.cap, 0) / usedVeh.length : 0
  t.vehiclesUsed = usedVeh.length
  return { routes, vendorTrips, totals: t, slotsUsed }
}
const Z = (w, t) => w.a * t.cost + w.b * t.hours * K.vot + w.g * t.co2 * K.co2Shadow + w.d * t.pen + (w.r ?? 0) * (t.rel ?? 0)

// Penilai cepat untuk pencarian: (assign) -> skor, sama persis dengan Z(evalPlan) + 1e9 per pelanggaran. Satu langkah
// pencarian hanya mengubah satu atau dua kendaraan, jadi hasil tiap rute (kendaraan + himpunan ordernya) dan tiap
// perjalanan vendor disimpan dan dipakai lagi. Hanya berlaku untuk satu ctx: buat penilai baru bila ctx berubah.
export function makeScorer(ctx, w) {
  const { vehicles, vendors, orders } = ctx
  const fac = ctx.speedAt ?? NORMAL, env = envOf(ctx)
  const slim = (r, viol) => ({ cost: r.cost, pen: r.pen, rel: r.rel ?? 0, co2: r.co2, hours: r.hours, viol: r.feasible ? 0 : viol })
  const slot = new Map([...vehicles, ...vendors].map((r, i) => [r.id, i])), nV = vehicles.length
  const routeMemo = vehicles.map(() => new Map()), tripMemo = vendors.map(() => [])
  const buckets = [...vehicles, ...vendors].map(() => [])
  return (assign) => {
    for (const b of buckets) b.length = 0
    for (let i = 0; i < orders.length; i++) { const s = slot.get(assign[orders[i].id]); if (s !== undefined) buckets[s].push(i) }
    const t = { cost: 0, pen: 0, rel: 0, co2: 0, hours: 0 }
    let violations = 0
    // urutan penjumlahan sama dengan evalPlan, supaya pembulatan angkanya juga sama
    const add = (r) => { t.cost += r.cost; t.pen += r.pen; t.rel += r.rel; t.co2 += r.co2; t.hours += r.hours; violations += r.viol }
    for (let v = 0; v < nV; v++) {
      const b = buckets[v]; if (!b.length) continue
      const key = String.fromCharCode(...b)
      let r = routeMemo[v].get(key)
      if (!r) { r = slim(ownRoute(vehicles[v], b.map((i) => orders[i]), true, fac, env), b.length); routeMemo[v].set(key, r) }
      add(r)
    }
    for (let d = 0; d < vendors.length; d++) for (const i of buckets[nV + d]) add(tripMemo[d][i] ??= slim(vendorTrip(vendors[d], orders[i], fac, ctx.relFrac?.[vendors[d].id] ?? 0, env), 1))
    for (let d = 0; d < vendors.length; d++) violations += Math.max(0, buckets[nV + d].length - vendors[d].slots)
    return Z(w, t) + violations * 1e9
  }
}

// ---- Solver: greedy + local search, multi-start; `seeds` = rencana awal tambahan ----
// Langkah perbaikan: pindah satu order, tukar dua order, GABUNG (beberapa order sekaligus ke satu kendaraan) dan
// TUTUP RUTE (semua order satu kendaraan dipindah). Dua yang terakhir perlu karena biaya tetap harian kendaraan:
// memindah satu order ke kendaraan yang belum dipakai hampir selalu tampak lebih mahal, walau memindah beberapa
// order sekaligus lebih murah. Diukur terhadap solusi optimal di benchmark.js.
export const CONSOLIDATE = { near: 6, maxAdd: 12 } // kandidat terdekat yang dicoba per langkah; order tambahan maks per gabung
export function solve(ctx, w, seeds = []) {
  const resources = [...ctx.vehicles.map((v) => v.id), ...ctx.vendors.map((v) => v.id)]
  const rate = makeScorer(ctx, w)
  const score = (a) => ({ z: rate(a) })
  const env = envOf(ctx)
  // GABUNG: bangun himpunan order untuk kendaraan v satu per satu (pilih kandidat terdekat yang paling menurunkan
  // skor, walau sementara naik), lalu terima awalan terbaik bila lebih baik dari rencana sekarang
  const consolidate = (assign, cur) => {
    let improved = false
    for (const v of ctx.vehicles) {
      const base = { ...assign }
      const pts = [hubPos(v.hub), ...ctx.orders.filter((o) => base[o.id] === v.id).map(zonePos)]
      let pool = ctx.orders.filter((o) => base[o.id] !== v.id)
      let bestPrefix = null, bestZ = cur.z
      const trial = { ...base }
      let load = ctx.orders.filter((o) => base[o.id] === v.id).reduce((x, o) => x + o.kg, 0)
      for (let step = 0; step < CONSOLIDATE.maxAdd && pool.length; step++) {
        const near = pool.filter((o) => load + o.kg <= v.capKg)
          .map((o) => ({ o, d: Math.min(...pts.map((p) => env.km(p, zonePos(o)))) }))
          .sort((x, y) => x.d - y.d).slice(0, CONSOLIDATE.near)
        if (!near.length) break
        let pick = null
        for (const { o } of near) {
          const keep = trial[o.id]; trial[o.id] = v.id
          const sc = score(trial)
          if (!pick || sc.z < pick.s.z) pick = { o, s: sc }
          trial[o.id] = keep
        }
        trial[pick.o.id] = v.id; load += pick.o.kg; pts.push(zonePos(pick.o)); pool = pool.filter((o) => o !== pick.o)
        if (pick.s.z < bestZ - 1) { bestZ = pick.s.z; bestPrefix = { assign: { ...trial }, s: pick.s } }
      }
      if (bestPrefix) { Object.assign(assign, bestPrefix.assign); cur = bestPrefix.s; improved = true }
    }
    return { cur, improved }
  }
  // TUTUP RUTE: pindahkan semua order satu kendaraan, satu per satu ke sumber daya lain terbaik
  const closeRoute = (assign, cur) => {
    let improved = false
    for (const v of ctx.vehicles) {
      const mine = ctx.orders.filter((o) => assign[o.id] === v.id)
      if (!mine.length) continue
      const trial = { ...assign }
      let s = null
      for (const o of mine) {
        let bz = Infinity, br = null
        for (const r of resources) { if (r === v.id) continue; trial[o.id] = r; const sc = score(trial); if (sc.z < bz) { bz = sc.z; br = r; s = sc } }
        trial[o.id] = br
        if (br === null) break
      }
      s = score(trial)
      if (s.z < cur.z - 1) { Object.assign(assign, trial); cur = s; improved = true }
    }
    return { cur, improved }
  }
  const orderings = [
    [...ctx.orders].sort((a, b) => b.kg - a.kg),
    [...ctx.orders].sort((a, b) => a.deadline - b.deadline || b.kg - a.kg),
  ]
  // tahap 1 (klasik): pindah satu order dan tukar dua order, sampai 3 putaran
  const classic = (assign, seq, cur) => {
    for (let pass = 0; pass < 3; pass++) {
      let improved = false
      for (const o of seq) { // pindah satu order
        const keep = assign[o.id]; let bestR = keep, bestS = cur
        for (const r of resources) {
          if (r === keep) continue
          assign[o.id] = r; const s = score(assign)
          if (s.z < bestS.z - 1) { bestS = s; bestR = r }
        }
        assign[o.id] = bestR
        if (bestR !== keep) { cur = bestS; improved = true }
      }
      for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) { // tukar dua order
        const x = seq[i].id, y = seq[j].id
        if (assign[x] === assign[y]) continue
        ;[assign[x], assign[y]] = [assign[y], assign[x]]
        const s = score(assign)
        if (s.z < cur.z - 1) { cur = s; improved = true } else [assign[x], assign[y]] = [assign[y], assign[x]]
      }
      if (!improved) break
    }
    return cur
  }
  // tahap 2 baru dijalankan dari hasil tahap 1, dan hanya menerima perbaikan: hasil tidak pernah lebih buruk dari
  // local search klasik dengan titik awal yang sama
  const search = (assign, seq) => {
    let cur = classic(assign, seq, score(assign))
    for (let round = 0; round < 3; round++) {
      let improved = false
      for (const step of [consolidate, closeRoute]) { const r = step(assign, cur); cur = r.cur; improved ||= r.improved }
      if (!improved) break
      cur = classic(assign, seq, cur)
    }
    return { z: cur.z, assign: { ...assign } }
  }
  let best = null
  const consider = (r) => { if (!best || r.z < best.z) best = r }
  for (const seq of orderings) {
    const assign = {}
    for (const o of seq) {
      let bz = Infinity, br = null
      for (const r of resources) { assign[o.id] = r; const s = score(assign); if (s.z < bz) { bz = s.z; br = r } }
      assign[o.id] = br
    }
    consider(search(assign, seq))
  }
  // titik awal tambahan: rencana manual (order ke kendaraan di hub asalnya), sering dekat dengan pengelompokan yang baik
  for (const sd of [manualPlan(ctx).assign, ...seeds]) consider(search({ ...sd }, orderings[0]))
  return finish(ctx, best.assign, true)
}

// ---- Rencana manual (pembanding, ASUMSI: dispatcher berpengalaman) ----
// Tiap order masuk ke armada sendiri di hub asalnya (urutan rute dioptimalkan per kendaraan) selama masih muat dan
// tepat waktu; kalau tidak, ke vendor layak termurah. Tidak ada pooling lintas hub dan tidak ada perbandingan skenario.
export function manualPlan(ctx) {
  const env = envOf(ctx)
  const assign = {}
  const sorted = [...ctx.orders].sort((a, b) => a.deadline - b.deadline)
  const used = {}
  for (const o of sorted) {
    let placed = false
    for (const v of ctx.vehicles.filter((x) => x.hub === o.hub)) {
      const cur = sorted.filter((x) => assign[x.id] === v.id).concat(o)
      if (ownRoute(v, cur, true, NORMAL, env).feasible) { assign[o.id] = v.id; placed = true; break }
    }
    if (placed) continue
    const opts = ctx.vendors
      .filter((vd) => (used[vd.id] || 0) < vd.slots)
      .map((vd) => ({ vd, t: vendorTrip(vd, o, NORMAL, 0, env) }))
      .sort((a, b) => (a.t.feasible === b.t.feasible ? a.t.cost - b.t.cost : a.t.feasible ? -1 : 1))
    const pick = opts[0]?.vd ?? ctx.vendors[0]
    assign[o.id] = pick.id; used[pick.id] = (used[pick.id] || 0) + 1
  }
  return finish(ctx, assign, true)
}

// hitung ulang satu alokasi yang sudah ada (mis. rencana yang berlaku) di bawah kondisi di ctx.speedAt
export const replay = (ctx, assign) => finish(ctx, assign, true)
export const weightedZ = Z

// satu rute armada sendiri dengan urutan stop TETAP (tanpa tetangga terdekat) dan satu perjalanan vendor, dengan
// model biaya dan batasan yang sama persis dengan solver; dipakai uji solver terhadap solusi optimal (benchmark.js)
export const routeWithSeq = (ctx, v, seq) => ownRoute(v, seq, false, ctx.speedAt ?? NORMAL, envOf(ctx))
export const vendorTripFor = (ctx, vd, o) => vendorTrip(vd, o, ctx.speedAt ?? NORMAL, ctx.relFrac?.[vd.id] ?? 0, envOf(ctx))

function finish(ctx, assign, optimizeSeq) {
  const e = evalPlan(ctx, assign, optimizeSeq)
  const stopInfo = {}
  for (const r of [...e.routes, ...e.vendorTrips]) for (const s of r.stops) stopInfo[s.id] = { ...s, res: r }
  const rows = ctx.orders.map((o) => {
    const res = stopInfo[o.id]?.res
    const own = res?.kind === 'own'
    const share = own ? res.cost * (o.kg / res.load) : res?.cost
    const slack = stopInfo[o.id]?.slack ?? 0
    const vd = !own ? ctx.vendors.find((v) => v.id === assign[o.id]) : null
    const reasons = res && !res.feasible ? res.reasons : []
    let status = 'layak'
    if (reasons.length) status = 'tidak-layak'
    else if (slack < 0.5 || (vd && vd.rateAgeDays > 14)) status = 'berisiko'
    return { order: o, resId: assign[o.id], own, cost: share, slack, status, reasons, km: res?.km, vendorStale: !!(vd && vd.rateAgeDays > 14) }
  })
  return { assign, rows, ...e }
}
