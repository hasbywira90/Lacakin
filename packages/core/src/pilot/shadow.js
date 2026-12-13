// Mode bayangan: Lacakin memberi usulan tanpa mengubah operasional, lalu usulan dibandingkan dengan keputusan NYATA dispatcher.
// Dua alokasi dihitung dengan model biaya yang sama (tarif dan kecepatan di konsol), jadi selisihnya adil tetapi tetap
// perkiraan model, bukan tagihan sungguhan. Bukti penghematan akhir tetap perlu data biaya aktual dari pelanggan.
import { replay } from '../planning/solver.js'
import { parseCsv } from '../ingest/validate.js'
import { parseRupiah } from '../pricing/margin.js'
import { toCsv } from './dayEnd.js'

// biaya_aktual opsional: tagihan atau biaya sebenarnya per order (rupiah), untuk memeriksa apakah model biaya cocok
export const actualTemplate = (orders) => ['order_id,pelaksana,biaya_aktual', ...orders.map((o) => `${o.id},,`)].join('\n')

// pelaksana boleh kode kendaraan, kode vendor, atau nama vendor (dengan atau tanpa awalan "Vendor"); tidak peka huruf besar-kecil
export function executorResolver(vehicles, vendors) {
  const byKey = new Map()
  for (const v of vehicles) byKey.set(v.id.toLowerCase(), v.id)
  for (const v of vendors) { byKey.set(v.id.toLowerCase(), v.id); byKey.set(v.name.toLowerCase(), v.id); byKey.set(v.name.replace(/^Vendor /i, '').toLowerCase(), v.id) }
  return (raw) => byKey.get(String(raw ?? '').trim().toLowerCase()) ?? null
}

// format ekspor rencana juga diterima: kolom dialokasikan_ke
export function parseActual(text, { orders, vehicles, vendors }) {
  const { header, rows } = parseCsv(text)
  const ci = header.indexOf('order_id')
  const ri = header.includes('pelaksana') ? header.indexOf('pelaksana') : header.indexOf('dialokasikan_ke')
  const bi = header.indexOf('biaya_aktual')
  if (ci < 0 || ri < 0) return { fatal: 'Kolom wajib: order_id dan pelaksana (atau dialokasikan_ke).', rows: [], assign: {}, costs: {} }
  const known = new Set(orders.map((o) => o.id))
  const resolve = executorResolver(vehicles, vendors)
  const assign = {}, costs = {}, out = [], seen = new Set()
  for (const r of rows) {
    const id = r.cells[ci] ?? '', raw = r.cells[ri] ?? ''
    const row = { line: r.line, id, raw, level: 'ok', issue: '' }
    if (!raw) { row.level = 'warn'; row.issue = 'pelaksana kosong: dianggap belum diputuskan' }
    else if (!known.has(id)) { row.level = 'error'; row.issue = 'order tidak ada di data aktif' }
    else if (seen.has(id)) { row.level = 'error'; row.issue = 'order_id duplikat' }
    else if (!resolve(raw)) { row.level = 'error'; row.issue = `pelaksana "${raw}" tidak dikenal` }
    else {
      assign[id] = resolve(raw); seen.add(id)
      const c = bi >= 0 ? parseRupiah(String(r.cells[bi] ?? '').replace(/^"|"$/g, '')) : null // "Rp 450.000" dari spreadsheet
      if (c === undefined) { row.level = 'warn'; row.issue = `biaya_aktual "${r.cells[bi]}" bukan angka rupiah: dilewati` }
      else if (c != null) costs[id] = c
    }
    out.push(row)
  }
  return { fatal: null, rows: out, assign, costs }
}

const metrics = (p) => ({
  total: p.totals.total, cost: p.totals.cost, pen: p.totals.pen, late: p.rows.filter((r) => r.slack < 0).length,
  nVendor: p.totals.nVendor, emptyKm: p.totals.ownEmptyKm, violations: p.totals.violations, co2: p.totals.co2,
})

// bandingkan hanya order yang punya keputusan nyata DAN usulan (usulan yang dibekukan pagi hari bisa tidak memuat order
// yang ditambahkan belakangan); keduanya dihitung di himpunan order yang sama, dengan asumsi biaya (cost) dan jarak (km)
// yang sama dengan solver
export function compareShadow({ orders, fleet, vendors, cost, km }, planAssign, actualAssign) {
  const sub = orders.filter((o) => actualAssign[o.id] && planAssign[o.id])
  if (!sub.length) return null
  const ctx = { orders: sub, vehicles: fleet, vendors, cost, km }
  const only = (a) => Object.fromEntries(sub.map((o) => [o.id, a[o.id]]))
  const prop = replay(ctx, only(planAssign)), act = replay(ctx, only(actualAssign))
  const mp = metrics(prop), ma = metrics(act)
  const rowOf = (p) => Object.fromEntries(p.rows.map((r) => [r.order.id, r]))
  const rp = rowOf(prop), ra = rowOf(act)
  const diffs = sub.map((o) => ({ order: o, actual: actualAssign[o.id], proposed: planAssign[o.id], same: actualAssign[o.id] === planAssign[o.id], costActual: ra[o.id].cost, costProposed: rp[o.id].cost, statusActual: ra[o.id].status, statusProposed: rp[o.id].status, lateActual: ra[o.id].slack < 0, lateProposed: rp[o.id].slack < 0 }))
  const saving = ma.total - mp.total
  return { n: sub.length, nTotal: orders.length, prop: mp, act: ma, saving, savingPct: ma.total ? saving / ma.total : 0, diffs, nSame: diffs.filter((d) => d.same).length }
}

export function shadowCsv(cmp, vendors) {
  const nm = (id) => vendors.find((v) => v.id === id)?.name ?? id
  return toCsv([
    ['order_id', 'klien', 'tujuan', 'keputusan_nyata', 'usulan_lacakin', 'sama', 'biaya_nyata_rp', 'biaya_usulan_rp', 'status_nyata', 'status_usulan', 'telat_nyata', 'telat_usulan'],
    ...cmp.diffs.map((d) => [d.order.id, d.order.client, d.order.dest, nm(d.actual), nm(d.proposed), d.same ? 'ya' : 'tidak', Math.round(d.costActual), Math.round(d.costProposed), d.statusActual, d.statusProposed, d.lateActual ? 'ya' : 'tidak', d.lateProposed ? 'ya' : 'tidak']),
    [], ['ringkasan'], ['order_dibandingkan', cmp.n], ['biaya_nyata_rp', Math.round(cmp.act.total)], ['biaya_usulan_rp', Math.round(cmp.prop.total)], ['selisih_rp (positif = usulan lebih hemat)', Math.round(cmp.saving)],
    ['catatan', 'Dihitung dengan model biaya Lacakin pada tarif di konsol; bukan tagihan aktual.'],
  ])
}

export const auditCsv = (log) => toCsv([['waktu', 'tanggal', 'oleh', 'skenario', 'keputusan', 'alasan'], ...log.map((l) => [l.t, l.ts ? new Date(l.ts).toISOString().slice(0, 10) : '', l.who ?? '', l.scenario ?? '', l.text, l.reason ?? ''])])
