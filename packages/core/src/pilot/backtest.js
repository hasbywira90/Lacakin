// Uji mundur: jalankan Lacakin pada riwayat beberapa minggu, lalu bandingkan usulannya dengan keputusan NYATA dispatcher.
//
// Metode (model vs model + cek kalibrasi):
//   1. Per hari, keputusan nyata dan usulan Lacakin dihitung dengan model biaya yang SAMA (asumsi biaya, tarif vendor,
//      jarak). Selisih biaya operasional keduanya = penghematan menurut model. Adil, tetapi tetap perkiraan.
//   2. Kalibrasi: untuk order yang punya biaya aktual (tagihan vendor, atau biaya armada yang dialokasikan perusahaan),
//      biaya model dari keputusan nyata dibandingkan dengan biaya aktualnya. Bila model meleset jauh, angka penghematan
//      ditandai BELUM BISA DIPERCAYA.
//   3. Penghematan hanya dianggap sah bila usulan tidak menambah pelanggaran batas keras maupun order telat dibanding
//      keputusan nyata. (Order yang mustahil dipenuhi, mis. batas jam terlalu pagi untuk jaraknya, gagal di keduanya.)
// Ambang di BT adalah keputusan tim, ditulis terbuka agar mudah dikaji; bukan standar industri.
import { solve, replay, manualPlan, PRESETS } from '../planning/solver.js'
import { parseCsv, checkOrderRow, missingColumns } from '../ingest/validate.js'
import { executorResolver } from './shadow.js'
import { parseRupiah } from '../pricing/margin.js'
import { toCsv } from './dayEnd.js'
import { genOrders, fmtJam, HUBS } from '../data/data.js'

export const BT = {
  MIN_DAYS: 10,          // minimal hari berbeda agar hasil tidak bergantung satu-dua hari istimewa
  MIN_ORDERS: 200,       // minimal order yang dibandingkan
  MIN_CALIB: 30,         // minimal order dengan biaya aktual untuk menilai kalibrasi
  CALIB_MAX_BIAS: 0.10,  // |total biaya model - total biaya aktual| / total aktual paling besar 10%
  PASS: 0.05,            // hipotesis: hemat >= 5% per order
  FAIL: 0.02,            // di bawah 2% dianggap gagal
}

export const HISTORY_HEADER = 'tanggal,order_id,klien,asal_hub,tujuan,kode_lokasi,tujuan_lat,tujuan_lng,kg,batas_jam,pelaksana,biaya_aktual'
export const historyTemplate = () => [
  HISTORY_HEADER,
  '2026-11-02,ORD-1001,Klien A (FMCG),Cakung,Menteng,,,,850,14:00,GO-CDD-01,',
  '2026-11-02,ORD-1002,Klien B (Elektronik),Cakung,,TOKO-001,,,1200,16:30,Vendor Jaya Lintas,1850000',
  '2026-11-02,ORD-1003,Klien A (FMCG),Cengkareng,,,-6.2745,106.7226,400,12:00,V-NUSA,520000',
].join('\n')

// tanggal: YYYY-MM-DD atau DD/MM/YYYY -> "YYYY-MM-DD"; null bila bukan tanggal yang sah
export function parseDay(text) {
  const t = String(text ?? '').trim()
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), y, mo, d
  if (m) [y, mo, d] = [m[1], m[2], m[3]].map(Number)
  else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [d, mo, y] = [m[1], m[2], m[3]].map(Number)
  else return null
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

// CSV riwayat -> { fatal, rows, days: { 'YYYY-MM-DD': [{ order, actual, actualCost }] }, counts }
// Order tanpa pelaksana dicatat tetapi tidak dibandingkan (tidak ada keputusan nyata untuk dibandingkan).
export function parseHistory(text, { locations = {}, vehicles, vendors }) {
  const { header, rows } = parseCsv(text)
  const miss = [...(header.includes('tanggal') ? [] : ['tanggal']), ...missingColumns(header), ...(header.includes('pelaksana') ? [] : ['pelaksana'])]
  if (miss.length) return { fatal: `Kolom wajib tidak ada: ${miss.join(', ')}`, rows: [], days: {}, counts: { rows: 0, ok: 0, error: 0, noExecutor: 0, withCost: 0 } }
  const resolve = executorResolver(vehicles, vendors)
  const days = {}, out = [], seen = new Set()
  const counts = { rows: rows.length, ok: 0, error: 0, noExecutor: 0, withCost: 0 }
  for (const r of rows) {
    const get = (c) => { const i = header.indexOf(c); return i < 0 ? '' : r.cells[i] ?? '' }
    const res = checkOrderRow(get, locations)
    const day = parseDay(get('tanggal'))
    if (!day) { res.level = 'error'; res.issues.unshift(`tanggal "${get('tanggal')}" tidak sah (pakai YYYY-MM-DD)`) }
    const k = `${day}|${res.id}`
    if (day && res.id && seen.has(k)) { res.level = 'error'; res.issues.unshift('order_id duplikat di tanggal yang sama') }
    seen.add(k)
    const rawExec = get('pelaksana'), actual = rawExec ? resolve(rawExec) : null
    if (rawExec && !actual) { res.level = 'error'; res.issues.push(`pelaksana "${rawExec}" tidak dikenal (pakai kode kendaraan, kode vendor, atau nama vendor)`) }
    const cost = parseRupiah(get('biaya_aktual'))
    if (cost === undefined) { res.level = res.level === 'error' ? 'error' : 'warn'; res.issues.push('biaya_aktual bukan angka yang sah: diabaikan') }
    if (res.level !== 'error' && !rawExec) { res.level = 'warn'; res.issues.push('pelaksana kosong: tidak dibandingkan') }
    out.push({ line: r.line, day, id: res.id, level: res.level, issues: res.issues })
    if (res.level === 'error') { counts.error++; continue }
    counts.ok++
    if (!actual) { counts.noExecutor++; continue }
    if (cost) counts.withCost++
    ;(days[day] ||= []).push({ order: res.order, actual, actualCost: cost ?? null })
  }
  return { fatal: null, rows: out, days, counts }
}

const metrics = (p) => ({
  cost: p.totals.cost, pen: p.totals.pen, late: p.rows.filter((r) => r.slack < 0).length, violations: p.totals.violations,
  nVendor: p.totals.nVendor, emptyKm: p.totals.ownEmptyKm, km: p.totals.km,
})

// satu hari. env: { vehicles, vendors, cost, km, relFrac, weights }
export function backtestDay(day, items, env) {
  const orders = items.map((x) => x.order)
  const ctx = { orders, vehicles: env.vehicles, vendors: env.vendors, cost: env.cost, km: env.km, relFrac: env.relFrac }
  const actualAssign = Object.fromEntries(items.map((x) => [x.order.id, x.actual]))
  const act = replay(ctx, actualAssign)
  // keputusan nyata ikut jadi titik awal pencarian: usulan tidak pernah lebih buruk dari keputusan nyata menurut tujuan Z
  const prop = solve(ctx, env.weights ?? PRESETS.biaya, [actualAssign, manualPlan(ctx).assign])
  const ra = Object.fromEntries(act.rows.map((r) => [r.order.id, r])), rp = Object.fromEntries(prop.rows.map((r) => [r.order.id, r]))
  const own = (id) => env.vehicles.some((v) => v.id === id)
  const rows = items.map(({ order, actual, actualCost }) => ({
    day, order, actual, proposed: prop.assign[order.id], same: actual === prop.assign[order.id], actualOwn: own(actual),
    modelActual: ra[order.id].cost, modelProposed: rp[order.id].cost, actualCost,
    lateActual: ra[order.id].slack < 0, lateProposed: rp[order.id].slack < 0,
  }))
  return { day, n: items.length, act: metrics(act), prop: metrics(prop), rows }
}

// putusan hipotesis dan kalibrasi dari semua hari
export function summarizeBacktest(results) {
  const sum = (k, side) => results.reduce((s, r) => s + r[side][k], 0)
  const n = results.reduce((s, r) => s + r.n, 0)
  const act = Object.fromEntries(['cost', 'pen', 'late', 'violations', 'nVendor', 'emptyKm', 'km'].map((k) => [k, sum(k, 'act')]))
  const prop = Object.fromEntries(['cost', 'pen', 'late', 'violations', 'nVendor', 'emptyKm', 'km'].map((k) => [k, sum(k, 'prop')]))
  const saving = act.cost - prop.cost, savingPct = act.cost ? saving / act.cost : 0
  const rows = results.flatMap((r) => r.rows)

  // kalibrasi: biaya model keputusan nyata vs biaya aktual, hanya order yang punya biaya aktual
  const calibOf = (list) => {
    const actual = list.reduce((s, r) => s + r.actualCost, 0), model = list.reduce((s, r) => s + r.modelActual, 0)
    return { n: list.length, actual, model, bias: actual ? (model - actual) / actual : null, wape: actual ? list.reduce((s, r) => s + Math.abs(r.modelActual - r.actualCost), 0) / actual : null }
  }
  const withCost = rows.filter((r) => r.actualCost != null)
  const calib = { ...calibOf(withCost), own: calibOf(withCost.filter((r) => r.actualOwn)), vendor: calibOf(withCost.filter((r) => !r.actualOwn)) }

  const reasons = []
  let code
  if (results.length < BT.MIN_DAYS || n < BT.MIN_ORDERS) {
    code = 'kurang-data'; reasons.push(`Baru ${results.length} hari dan ${n} order; perlu minimal ${BT.MIN_DAYS} hari dan ${BT.MIN_ORDERS} order.`)
  } else if (prop.violations > act.violations || prop.late > act.late) {
    code = 'melanggar'
    if (prop.violations > act.violations) reasons.push(`Usulan melanggar batas keras pada ${prop.violations} order, keputusan nyata ${act.violations}.`)
    if (prop.late > act.late) reasons.push(`Usulan punya ${prop.late} order telat, keputusan nyata ${act.late}.`)
  } else if (calib.n < BT.MIN_CALIB) {
    code = 'belum-kalibrasi'; reasons.push(`Hanya ${calib.n} order punya biaya aktual; perlu minimal ${BT.MIN_CALIB} untuk menilai apakah model biaya cocok dengan tagihan.`)
  } else if (Math.abs(calib.bias) > BT.CALIB_MAX_BIAS) {
    code = 'belum-kalibrasi'; reasons.push(`Model biaya meleset ${(calib.bias * 100).toFixed(1).replace('.', ',')}% dari biaya aktual (batas ±${BT.CALIB_MAX_BIAS * 100}%). Perbaiki asumsi biaya atau tarif vendor dulu.`)
  } else if (savingPct >= BT.PASS) code = 'lolos'
  else if (savingPct < BT.FAIL) code = 'gagal'
  else code = 'abu-abu'
  if (act.violations > 0) reasons.push(`Menurut model, ${act.violations} order pada keputusan nyata melanggar batas keras (kapasitas, shift, slot vendor, atau batas jam). Bila kenyataannya order itu terkirim tepat waktu, periksa data armada, kecepatan rata-rata, atau batas jam.`)

  return { days: results.length, n, act, prop, saving, savingPct, perOrderAct: n ? act.cost / n : 0, perOrderProp: n ? prop.cost / n : 0, same: rows.filter((r) => r.same).length, calib, verdict: { code, reasons } }
}

export const VERDICT = {
  lolos: { tone: 'good', title: (s) => `Lolos: hemat ${pct(s.savingPct)} per order (target ≥ ${BT.PASS * 100}%)` },
  'abu-abu': { tone: 'warn', title: (s) => `Belum meyakinkan: hemat ${pct(s.savingPct)} (antara ${BT.FAIL * 100}% dan ${BT.PASS * 100}%)` },
  gagal: { tone: 'crit', title: (s) => `Gagal: hemat ${pct(s.savingPct)} (di bawah ${BT.FAIL * 100}%)` },
  melanggar: { tone: 'crit', title: () => 'Tidak sah: usulan memperburuk batas keras atau ketepatan waktu' },
  'belum-kalibrasi': { tone: 'warn', title: (s) => `Belum bisa dipercaya: model biaya belum terkalibrasi (hemat menurut model ${pct(s.savingPct)})` },
  'kurang-data': { tone: 'warn', title: () => 'Data belum cukup untuk menilai hipotesis' },
}
const pct = (x) => `${(x * 100).toFixed(1).replace('.', ',')}%`

export function backtestCsv(results, nameOf = (x) => x) {
  return toCsv([
    ['tanggal', 'order_id', 'klien', 'tujuan', 'kg', 'batas', 'keputusan_nyata', 'usulan_lacakin', 'sama', 'biaya_model_nyata_rp', 'biaya_model_usulan_rp', 'biaya_aktual_rp', 'telat_nyata', 'telat_usulan'],
    ...results.flatMap((r) => r.rows.map((x) => [x.day, x.order.id, x.order.client, x.order.dest, x.order.kg, fmtJam(x.order.deadline), nameOf(x.actual), nameOf(x.proposed), x.same ? 'ya' : 'tidak', Math.round(x.modelActual), Math.round(x.modelProposed), x.actualCost ?? '', x.lateActual ? 'ya' : 'tidak', x.lateProposed ? 'ya' : 'tidak'])),
  ])
}

// ---- riwayat contoh (SIMULASI) ----
// Hari kerja (Senin–Sabtu) mundur dari `now`. Keputusan "nyata" = rencana manual dengan sebagian order dialihkan ke vendor
// lain (meniru kebiasaan dispatcher), biaya aktual = biaya model x derau deterministik. Semua berlabel SIMULASI: bukan bukti.
export function sampleHistoryCsv({ vehicles, vendors, days = 20, perDay = 30, now = Date.now() }) {
  let seed = 20261
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const lines = [HISTORY_HEADER]
  let made = 0
  for (let k = 1; made < days && k < days * 2; k++) {
    const d = new Date(now - k * 86400000)
    if (d.getDay() === 0) continue
    made++
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const orders = genOrders(perDay, 1000 + k * 37)
    const ctx = { orders, vehicles, vendors }
    const man = manualPlan(ctx)
    const assign = { ...man.assign }
    const used = {}
    for (const o of orders) if (vendors.some((v) => v.id === assign[o.id])) used[assign[o.id]] = (used[assign[o.id]] || 0) + 1
    for (const o of orders) {
      if (rnd() >= 0.15) continue // kebiasaan: sebagian order dialihkan ke vendor langganan yang masih punya slot
      const vd = vendors[Math.floor(rnd() * vendors.length)]
      if (vd.id === assign[o.id] || o.kg > vd.maxKg || (used[vd.id] || 0) >= vd.slots) continue
      if (used[assign[o.id]]) used[assign[o.id]]--
      used[vd.id] = (used[vd.id] || 0) + 1
      assign[o.id] = vd.id
    }
    const rows = Object.fromEntries(replay(ctx, assign).rows.map((r) => [r.order.id, r]))
    for (const o of orders) {
      const r = rows[o.id], own = vehicles.some((v) => v.id === assign[o.id])
      const noise = own ? 1 + (rnd() - 0.5) * 0.16 : 1 + (rnd() - 0.4) * 0.12
      const cost = own && rnd() < 0.6 ? '' : Math.round((r.cost * noise) / 1000) * 1000 // biaya armada sendiri sering tidak dirinci per order
      const hub = HUBS.find((h) => h.id === o.hub)?.short ?? o.hub
      lines.push([day, o.id, o.client, hub, o.dest, '', '', '', o.kg, fmtJam(o.deadline), assign[o.id], cost].join(','))
    }
  }
  return lines.join('\n')
}
