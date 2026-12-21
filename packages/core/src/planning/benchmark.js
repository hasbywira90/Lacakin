// Uji solver terhadap solusi optimal pada kasus kecil (Tahap 4).
// Solver (solver.js) adalah heuristik: alokasi dengan greedy + local search, urutan stop dengan tetangga terdekat.
// Di sini solusi OPTIMAL dicari dengan pencarian lengkap, memakai fungsi biaya Z dan batasan yang sama persis:
//   - tiap kendaraan x tiap himpunan order: semua urutan stop dicoba, diambil Z terkecil
//   - semua kemungkinan alokasi order ke kendaraan dan vendor dicoba (termasuk batas slot vendor)
// Selisih solver = (Z solver - Z optimal) / Z optimal, dipecah menjadi:
//   - selisih alokasi: alokasi solver dengan urutan stop terbaik vs optimal
//   - selisih urutan: urutan tetangga terdekat vs urutan terbaik untuk alokasi solver yang sama
// Hanya untuk kasus kecil (maks 8 order); hasilnya tidak otomatis berlaku untuk 50+ order per hari.
import { HUBS, CLIENTS } from '../data/data.js'
import { solve, evalPlan, weightedZ, routeWithSeq, vendorTripFor, PRESETS } from './solver.js'

export const BIG = 1e9 // sama dengan solver: tiap pelanggaran batasan keras = 1e9
export const MAX_ORDERS = 8

function* permutations(a) {
  if (a.length <= 1) { yield a; return }
  for (let i = 0; i < a.length; i++) for (const p of permutations([...a.slice(0, i), ...a.slice(i + 1)])) yield [a[i], ...p]
}
const zOf = (w, r, nViol) => weightedZ(w, r) + nViol * BIG

// Z solver untuk satu alokasi dengan urutan tetangga terdekat (persis seperti solver menilai rencananya)
export function solverZ(ctx, w, assign) {
  const t = evalPlan(ctx, assign).totals
  return weightedZ(w, t) + t.violations * BIG
}

// solusi optimal untuk ctx kecil: { z, assign, seqs, evaluated }
export function exactOptimum(ctx, w) {
  const { orders, vehicles, vendors } = ctx
  const n = orders.length
  if (n > MAX_ORDERS) throw new Error(`pencarian lengkap hanya untuk maks ${MAX_ORDERS} order`)
  // rute terbaik tiap kendaraan untuk tiap himpunan order (bitmask)
  const vehBest = vehicles.map((v) => {
    const best = [{ z: 0, seq: [] }]
    for (let m = 1; m < 1 << n; m++) {
      const set = orders.filter((_, i) => m & (1 << i))
      let b = { z: Infinity, seq: null }
      for (const seq of permutations(set)) {
        const r = routeWithSeq(ctx, v, seq)
        const z = zOf(w, r, r.feasible ? 0 : seq.length)
        if (z < b.z) b = { z, seq: seq.map((o) => o.id) }
      }
      best[m] = b
    }
    return best
  })
  const vendTrip = vendors.map((vd) => orders.map((o) => { const t = vendorTripFor(ctx, vd, o); return zOf(w, t, t.feasible ? 0 : 1) }))

  const R = vehicles.length + vendors.length
  const pick = new Array(n).fill(0)
  let best = { z: Infinity, pick: null }, evaluated = 0
  for (;;) {
    evaluated++
    const masks = new Array(vehicles.length).fill(0), slots = new Array(vendors.length).fill(0)
    let z = 0
    for (let i = 0; i < n; i++) {
      const r = pick[i]
      if (r < vehicles.length) masks[r] |= 1 << i
      else { const k = r - vehicles.length; slots[k]++; z += vendTrip[k][i] }
    }
    for (let v = 0; v < vehicles.length; v++) z += vehBest[v][masks[v]].z
    for (let k = 0; k < vendors.length; k++) if (slots[k] > vendors[k].slots) z += (slots[k] - vendors[k].slots) * BIG
    if (z < best.z) best = { z, pick: [...pick] }
    let i = 0 // hitung maju (basis R)
    while (i < n && ++pick[i] === R) pick[i++] = 0
    if (i === n) break
  }
  const resId = (r) => (r < vehicles.length ? vehicles[r].id : vendors[r - vehicles.length].id)
  const assign = Object.fromEntries(orders.map((o, i) => [o.id, resId(best.pick[i])]))
  const seqs = {}
  vehicles.forEach((v, vi) => {
    const m = orders.reduce((acc, _o, i) => (best.pick[i] === vi ? acc | (1 << i) : acc), 0)
    if (m) seqs[v.id] = vehBest[vi][m].seq
  })
  return { z: best.z, assign, seqs, evaluated, vehBest }
}

// Z alokasi tertentu bila tiap rutenya memakai urutan stop terbaik (memakai tabel dari exactOptimum)
function bestSeqZ(ctx, w, assign, vehBest) {
  const { orders, vehicles, vendors } = ctx
  let z = 0
  const slots = {}
  vehicles.forEach((v, vi) => {
    const m = orders.reduce((acc, o, i) => (assign[o.id] === v.id ? acc | (1 << i) : acc), 0)
    z += vehBest[vi][m].z
  })
  for (const o of orders) {
    const vd = vendors.find((x) => x.id === assign[o.id]); if (!vd) continue
    const t = vendorTripFor(ctx, vd, o); z += zOf(w, t, t.feasible ? 0 : 1)
    slots[vd.id] = (slots[vd.id] ?? 0) + 1
  }
  for (const vd of vendors) if ((slots[vd.id] ?? 0) > vd.slots) z += (slots[vd.id] - vd.slots) * BIG
  return z
}

// satu kasus: solver vs optimal
export function compareCase(ctx, w) {
  const t0 = Date.now()
  const plan = solve(ctx, w)
  const t1 = Date.now()
  const opt = exactOptimum(ctx, w)
  const t2 = Date.now()
  const zS = solverZ(ctx, w, plan.assign)
  const zA = bestSeqZ(ctx, w, plan.assign, opt.vehBest)
  const feasible = opt.z < BIG
  const rel = (x) => (feasible && opt.z > 0 ? x / opt.z : null)
  return {
    n: ctx.orders.length, resources: ctx.vehicles.length + ctx.vendors.length, evaluated: opt.evaluated,
    zSolver: zS, zOpt: opt.z, feasible, solverFeasible: zS < BIG,
    gap: rel(zS - opt.z), assignGap: rel(zA - opt.z), seqGap: rel(zS - zA),
    sameAssign: ctx.orders.every((o) => plan.assign[o.id] === opt.assign[o.id]),
    msSolver: t1 - t0, msExact: t2 - t1,
  }
}

// order acak untuk uji solver (bukan data contoh): tujuan berupa titik acak 3–25 km dari hub data induk, klien dari
// daftar klien yang diunggah. Deterministik menurut seed. Butuh minimal satu hub.
export function randomOrders(n, seed = 1) {
  if (!HUBS.length) throw new Error('belum ada hub: unggah data hub lebih dulu')
  let s = seed >>> 0
  const R = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
  const clients = Object.keys(CLIENTS).length ? Object.keys(CLIENTS) : ['Klien uji']
  return Array.from({ length: n }, (_, i) => {
    const hub = HUBS[Math.floor(R() * HUBS.length)]
    const r = (3 + R() * 22) / 111, a = R() * 2 * Math.PI
    return {
      id: `UJI-${seed}-${i + 1}`, client: clients[Math.floor(R() * clients.length)], hub: hub.id,
      dest: `Titik uji ${i + 1}`, pos: [hub.pos[0] + r * Math.sin(a), hub.pos[1] + r * Math.cos(a)],
      kg: Math.round((120 + R() * R() * 3400) / 10) * 10, deadline: 10 + Math.floor(R() * 8),
    }
  })
}

// kasus kecil: n order acak, kendaraan dari hub yang berbeda (diambil dari armada yang diberikan), beberapa vendor
export function sampleCase(i, { fleet, vendorList, n = 6, vehicles = 3, vendors = 2, seed = 4100 }) {
  const orders = randomOrders(n, seed + i * 7919)
  const byHub = [], seen = new Set()
  for (const v of fleet) if (!seen.has(v.hub)) { seen.add(v.hub); byHub.push(v) }
  const vs = [...byHub, ...fleet.filter((v) => !byHub.includes(v))].slice(0, vehicles)
  return { orders, vehicles: vs, vendors: vendorList.slice(0, vendors) }
}

// ringkasan beberapa kasus; weights bawaan = skenario Seimbang. fleet dan vendorList = armada dan vendor perusahaan.
export function benchmark({ fleet, vendorList, cases = 12, n = 6, vehicles = 3, vendors = 2, weights = PRESETS.seimbang, seed = 4100 }) {
  if (n > MAX_ORDERS) throw new Error(`maks ${MAX_ORDERS} order per kasus`)
  if (!fleet?.length) throw new Error('belum ada armada: unggah data armada lebih dulu')
  const rows = Array.from({ length: cases }, (_, i) => compareCase(sampleCase(i, { fleet, vendorList: vendorList ?? [], n, vehicles, vendors, seed }), weights))
  return { rows, summary: summarize(rows), setup: { cases, n, vehicles, vendors, seed, weights: weights.label ?? 'kustom' } }
}

export function summarize(rows) {
  const ok = rows.filter((r) => r.gap != null)
  const gaps = ok.map((r) => r.gap).sort((a, b) => a - b)
  const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
  return {
    cases: rows.length, compared: ok.length, infeasible: rows.length - ok.length,
    optimalHits: ok.filter((r) => r.gap <= 1e-9).length,
    meanGap: mean(gaps), maxGap: gaps.length ? gaps.at(-1) : null, medianGap: gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : null,
    meanAssignGap: mean(ok.map((r) => r.assignGap)), meanSeqGap: mean(ok.map((r) => r.seqGap)),
  }
}
