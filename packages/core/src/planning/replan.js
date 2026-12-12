// Usulan rencana ulang: saat cuaca, banjir, atau deteksi CCTV memperlambat jalan, rencana yang berlaku dievaluasi ulang di
// bawah kondisi itu dan solver mencari alokasi yang lebih sedikit telatnya. Hasilnya hanya USULAN: tidak berlaku
// sebelum dispatcher menyetujui, lalu baru dikirim ke driver yang armadanya berubah.
import { solve, replay, weightedZ } from './solver.js'
import { speedFactorFn, describeConditions } from './predict.js'

const lateRows = (p) => p.rows.filter((r) => r.slack < 0)
const score = (w, p) => lateRows(p).length * 1e12 + p.totals.violations * 1e9 + weightedZ(w, p.totals) // telat dulu, lalu biaya berbobot

// Perbaikan minimal: mulai dari rencana yang berlaku, lalu pindahkan satu order per langkah (hanya dari kendaraan yang
// ada order telatnya) selama jumlah telat turun. Perubahannya sedikit, jadi lebih mudah disetujui dan dijalankan driver.
function repair(ctx, w, assign0) {
  const res = [...ctx.vehicles.map((v) => v.id), ...ctx.vendors.map((v) => v.id)]
  let assign = { ...assign0 }, cur = replay(ctx, assign), curS = score(w, cur)
  for (let step = 0; step < 10; step++) {
    const late = lateRows(cur)
    if (!late.length) break
    const hot = new Set(late.map((r) => r.resId))
    const movable = ctx.orders.filter((o) => hot.has(assign[o.id]))
    let best = null
    for (const o of movable) for (const r of res) {
      if (r === assign[o.id]) continue
      const trial = { ...assign, [o.id]: r }, p = replay(ctx, trial), sc = score(w, p)
      if (sc < curS - 1 && (!best || sc < best.sc)) best = { trial, p, sc }
    }
    if (!best) break
    assign = best.trial; cur = best.p; curS = best.sc
  }
  return cur
}

export function computeReplan({ orders, vehicles, vendors, weights, plan, wx, relFrac, cost, km }) {
  if (!plan) return null
  const reasons = describeConditions(wx)
  if (!reasons.length) return null // jalan normal: tidak ada yang perlu dievaluasi ulang
  const ctx = { orders, vehicles, vendors, relFrac, cost, km, speedAt: speedFactorFn(wx) }
  const now = replay(ctx, plan.assign) // rencana berlaku, dihitung di bawah kondisi sekarang
  const global = solve(ctx, weights, [plan.assign])
  const local = repair(ctx, weights, plan.assign)
  // pilih perbaikan minimal bila hasilnya sama baik dalam jumlah telat; kalau tidak, pakai solusi global
  const cand = lateRows(local).length <= lateRows(global).length ? local : global
  const nowLate = lateRows(now), newLate = lateRows(cand)
  if (newLate.length >= nowLate.length) return null // tidak lebih baik: tidak ada usulan
  const name = (id) => vendors.find((v) => v.id === id)?.name ?? id
  const changes = orders.filter((o) => plan.assign[o.id] !== cand.assign[o.id]).map((o) => ({ id: o.id, dest: o.dest, kg: o.kg, from: plan.assign[o.id], fromName: name(plan.assign[o.id]), to: cand.assign[o.id], toName: name(cand.assign[o.id]) }))
  if (!changes.length) return null
  const own = new Set(vehicles.map((v) => v.id))
  const vehiclesTouched = [...new Set(changes.flatMap((c) => [c.from, c.to]).filter((id) => own.has(id)))]
  return {
    sig: JSON.stringify(cand.assign), assign: cand.assign, reasons, changes, vehiclesTouched,
    before: { late: nowLate.length, lateIds: nowLate.map((r) => r.order.id), cost: now.totals.total, co2: now.totals.co2 },
    after: { late: newLate.length, lateIds: newLate.map((r) => r.order.id), cost: cand.totals.total, co2: cand.totals.co2 },
  }
}
