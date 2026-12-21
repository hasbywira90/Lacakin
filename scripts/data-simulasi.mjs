// Membuat satu set berkas Excel SIMULASI untuk mencoba Lacakin dari awal sampai akhir: hub, klien, lokasi pelanggan,
// armada, vendor, order hari ini, keputusan nyata, riwayat 4 minggu, dan kejadian vendor. Semua data fiktif (nama, alamat, tarif,
// biaya) dan ditandai SIMULASI di nama berkas dan di sheet Panduan. Tanggal riwayat dihitung mundur dari hari ini,
// jadi jalankan ulang bila berkasnya sudah lama:   node scripts/data-simulasi.mjs
// Hasil: docs/data-simulasi/<perusahaan>/*.xlsx (format sama persis dengan template di aplikasi).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// sheet.js dan modul data ditulis untuk browser; cukup stub penyimpanan sesi agar bisa dimuat di Node
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage ??= mem(); globalThis.localStorage ??= mem(); globalThis.location ??= { search: '' }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const url = (p) => new URL('file:///' + path.join(ROOT, p).replace(/\\/g, '/')).href
const { buildWorkbook } = await import(url('apps/web/src/shared/utils/sheet.js'))
const { templateSpecs } = await import(url('packages/core/src/ingest/index.js'))
const { straightKm } = await import(url('packages/core/src/data/geo.js'))
// perusahaan fiktif dari fixture uji; aplikasi sendiri tidak berisi data perusahaan
const compA = (await import(url('packages/core/test/fixtures/company-a.js'))).default
const compB = (await import(url('packages/core/test/fixtures/company-b.js'))).default
const { setMaster } = await import(url('packages/core/src/data/data.js'))

// ---------- tambahan per perusahaan: kendaraan dan vendor baru, nama tempat pelanggan ----------
const EXTRA = {
  a: {
    dir: 'nll', vehicles: [
      { id: 'GO-CDE-03', type: 'CDE', capKg: 2000, hub: 'cikarang', lPerKm: 0.14 },
      { id: 'GO-CDD-04', type: 'CDD', capKg: 4500, hub: 'cengkareng', lPerKm: 0.21 },
      { id: 'GO-FSO-02', type: 'Fuso', capKg: 8000, hub: 'cikarang', lPerKm: 0.31 },
    ],
    vendors: [{ id: 'V-SAMUDRA', name: 'Vendor Samudra Ekspres', base: 95000, perKm: 2400, perKg: 40, min: 150000, reliability: 0.92, maxKg: 7000, slots: 6, rateAgeDays: 2 }],
    places: ['Toko Sinar Jaya', 'Minimarket Berkah', 'Apotek Sehat Sentosa', 'Gudang Distributor Maju', 'Toko Elektronik Cahaya', 'Butik Kirana', 'DC Retail Prima', 'Toko Bangunan Abadi', 'Apotek Medika', 'Grosir Sumber Rezeki', 'Toko Kain Melati', 'Gudang Farmasi Nusantara'],
    loc: 'NLL', ord: 'SO-', hist: 'H',
  },
  b: {
    dir: 'pkm', vehicles: [
      { id: 'PKM-CDE-04', type: 'CDE', capKg: 1500, hub: 'gedebage', lPerKm: 0.13 },
      { id: 'PKM-FSO-02', type: 'Fuso', capKg: 7000, hub: 'cimahi', lPerKm: 0.29 },
    ],
    vendors: [{ id: 'V-PRIANGAN', name: 'Vendor Priangan Logistik', base: 85000, perKm: 2600, perKg: 38, min: 135000, reliability: 0.93, maxKg: 6000, slots: 6, rateAgeDays: 1 }],
    places: ['Toko Sinar Galuh', 'Warung Grosir Barokah', 'Apotek Kimia Sehat', 'Gudang Material Sentosa', 'Toko Tekstil Pasundan', 'Depo Bangunan Mandiri', 'Distributor Pangan Rahayu', 'Klinik Medika', 'Toko Sembako Lestari', 'Gudang Tekstil Cigondewah', 'Toko Alkes Utama', 'Agen Bahan Kue Mekar'],
    loc: 'PKM', ord: 'BD-', hist: 'H',
  },
}

// angka acak yang selalu sama setiap dijalankan (hasil bisa diulang)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }
const pick = (R, a) => a[Math.floor(R() * a.length)]
const round = (n, to) => Math.round(n / to) * to
const ymd = (d) => d.toISOString().slice(0, 10)
const hhmm = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const stamp = (day, h) => `${day} ${hhmm(h)}`

// hari kerja (Senin–Sabtu) mundur dari kemarin
function workdays(n, from = new Date()) {
  const out = [], d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()))
  while (out.length < n) { d.setUTCDate(d.getUTCDate() - 1); if (d.getUTCDay() !== 0) out.push(ymd(d)) }
  return out.reverse()
}

function build(co, ex, seed) {
  const R = rng(seed)
  const hubs = co.HUBS, zones = Object.entries(co.ZONES), clients = Object.keys(co.CLIENTS)
  const vehicles = [...co.VEHICLES, ...ex.vehicles]
  const vendors = [...co.VENDORS.map((v) => ({ ...v, rateAgeDays: Math.min(v.rateAgeDays, 5) })), ...ex.vendors] // tarif baru dikonfirmasi ulang

  // ---- master lokasi: 2 tempat per zona, sekitar 0,5–2 km dari titik tengah zona ----
  const locations = []
  zones.forEach(([zone, [lat, lng]], zi) => {
    for (let k = 0; k < 2; k++) {
      const name = `${ex.places[(zi * 2 + k) % ex.places.length]} ${zone}`
      locations.push({ code: `${ex.loc}-${String(locations.length + 1).padStart(3, '0')}`, name, zone, pos: [+(lat + (R() - 0.5) * 0.03).toFixed(6), +(lng + (R() - 0.5) * 0.03).toFixed(6)] })
    }
  })

  // ---- satu order acak; tujuan ditulis dengan tiga cara agar semua cara terlihat ----
  const makeOrder = (id) => {
    const hub = pick(R, hubs), client = pick(R, clients)
    const kg = round(100 + R() * R() * 3800, 10)
    const deadline = 9 + Math.floor(R() * 17) / 2 // 09:00 … 17:00, per setengah jam
    const way = R()
    let dest, pos, code = ''
    if (way < 0.5) { const l = pick(R, locations); dest = l.name; pos = l.pos; code = l.code }
    else if (way < 0.75) { const l = pick(R, locations); dest = l.name; pos = l.pos } // dicocokkan lewat nama lokasi
    else { const [z, [lat, lng]] = pick(R, zones); pos = [+(lat + (R() - 0.5) * 0.04).toFixed(6), +(lng + (R() - 0.5) * 0.04).toFixed(6)]; dest = `Gudang klien ${z}` }
    const km = straightKm(hub.pos, pos) * 1.3
    return { id, client, hub, dest, code, pos, kg, deadline, km, coords: way >= 0.75 }
  }
  const orderRow = (o) => [o.id, o.client, o.hub.short, o.dest, o.code, o.coords ? o.pos[0] : '', o.coords ? o.pos[1] : '', o.kg, hhmm(o.deadline)]

  // ---- keputusan "dispatcher manual": kendaraan sehub selama muat, selebihnya vendor (kecil ke yang murah, besar ke yang muat) ----
  const vendorCost = (v, o) => Math.max(v.min, v.base + v.perKm * o.km + v.perKg * o.kg)
  const decide = (orders) => {
    const load = Object.fromEntries(vehicles.map((v) => [v.id, 0])), stops = Object.fromEntries(vehicles.map((v) => [v.id, 0]))
    const used = Object.fromEntries(vendors.map((v) => [v.id, 0]))
    return orders.map((o) => {
      const own = vehicles.filter((v) => v.hub === o.hub.id && load[v.id] + o.kg <= v.capKg && stops[v.id] < 7).sort((a, b) => load[a.id] - load[b.id])[0]
      if (own && R() > 0.08) { load[own.id] += o.kg; stops[own.id]++; return { o, who: own.id, own: true } }
      const ok = vendors.filter((v) => v.maxKg >= o.kg && used[v.id] < v.slots)
      const v = (R() < 0.7 ? ok.sort((a, b) => vendorCost(a, o) - vendorCost(b, o))[0] : pick(R, ok)) ?? vendors[0] // dispatcher tidak selalu memilih yang termurah
      used[v.id]++
      return { o, who: v.name, own: false, vendor: v, bill: round(vendorCost(v, o) * (0.97 + R() * 0.12), 500) } // tagihan = tarif + selisih jarak dan biaya tambahan
    })
  }

  // ---- order hari ini ----
  const nToday = co.meta.id === 'a' ? 42 : 36
  const today = Array.from({ length: nToday }, (_, i) => makeOrder(`${ex.ord}${String(i + 1).padStart(3, '0')}`))
  const tariff = (o) => round((140000 + o.km * 3100 + o.kg * 42) * (1.12 + R() * 0.25), 1000)
  const todayDec = decide(today)

  // ---- riwayat 4 minggu (24 hari kerja) ----
  const days = workdays(24)
  const history = days.flatMap((day, di) => {
    const n = 26 + Math.floor(R() * 14)
    const os = Array.from({ length: n }, (_, i) => ({ ...makeOrder(`${ex.hist}${day.slice(5).replace('-', '')}-${String(i + 1).padStart(2, '0')}`), day }))
    return decide(os).map((d) => ({ ...d, day, di }))
  })

  // ---- kejadian vendor: pengiriman vendor dari riwayat + permintaan tarif ----
  const events = []
  for (const h of history.filter((x) => !x.own)) {
    const late = R() > h.vendor.reliability ? 0.25 + R() * 1.5 : -(R() * 0.6) // jam
    events.push([h.vendor.name, h.o.id, stamp(h.day, h.o.deadline), stamp(h.day, Math.min(23.5, h.o.deadline + late)), '', ''])
  }
  for (const day of days.filter((_, i) => i % 3 === 0)) {
    for (const v of vendors) {
      const ask = 8 + R() * 6, fast = v.reliability > 0.92
      const reply = R() < 0.1 ? null : ask + (fast ? 0.1 + R() * 0.6 : 0.3 + R() * 3)
      events.push([v.name, '', '', '', stamp(day, ask), reply == null ? '' : stamp(day, Math.min(23.5, reply))])
    }
  }

  return {
    vehicles, vendors, locations, today, todayDec, history, events,
    rows: {
      hub: hubs.map((h) => [h.id.toUpperCase(), h.name, h.short, h.pos[0], h.pos[1]]),
      klien: Object.entries(co.CLIENTS).map(([n, p]) => [n, p]),
      armada: vehicles.map((v) => [v.id, v.type, v.capKg, co.HUBS.find((h) => h.id === v.hub).short, v.lPerKm]),
      vendor: vendors.map((v) => [v.id, v.name, v.base, v.perKm, v.perKg, v.min, v.reliability, v.maxKg, v.slots, v.rateAgeDays]),
      lokasi: locations.map((l) => [l.code, l.name, l.pos[0], l.pos[1]]),
      order: today.map((o) => [...orderRow(o), R() < 0.75 ? tariff(o) : '']),
      keputusan: todayDec.map((d) => [d.o.id, d.who, d.own ? '' : d.bill]),
      riwayat: history.map((h) => [h.day, ...orderRow(h.o), h.who, h.own ? '' : h.bill]),
      kejadian: events,
    },
  }
}

const D = 'Data & Validasi → Data induk'
const FILES = [
  ['hub', '01-hub', `Langkah 1 · ${D} → Hub dan depo`],
  ['klien', '02-klien', `Langkah 2 · ${D} → Klien dan penalti telat`],
  ['lokasi', '03-lokasi-pelanggan', `Langkah 3 · ${D} → Lokasi pelanggan`],
  ['armada', '04-armada', `Langkah 4 · ${D} → Armada sendiri`],
  ['vendor', '05-vendor', `Langkah 5 · ${D} → Vendor dan kartu tarif`],
  ['order', '06-order-hari-ini', 'Langkah 6 · Data & Validasi → Impor order'],
  ['keputusan', '07-keputusan-nyata-hari-ini', 'Langkah 7 (pilot) · Mode Bayangan → Keputusan nyata dispatcher. Unggah 06 lebih dulu.'],
  ['riwayat', '08-riwayat-4-minggu', 'Langkah 8 (opsional) · Mode Bayangan → Uji mundur dengan riwayat'],
  ['kejadian', '09-kejadian-vendor', 'Langkah 9 (opsional) · Armada & Vendor → Skor keandalan vendor → Unggah kejadian vendor'],
]

const outRoot = path.join(ROOT, 'docs', 'data-simulasi')
const summary = []
for (const [co, seed] of [[compA, 101], [compB, 202]]) {
  const ex = EXTRA[co.meta.id]
  const d = build(co, ex, seed)
  const locMap = Object.fromEntries(d.locations.map((l) => [l.code, { code: l.code, name: l.name, pos: l.pos }]))
  setMaster({ company: { id: co.meta.id, name: co.meta.name, short: co.meta.short }, hubs: co.HUBS, clients: co.CLIENTS, locations: locMap })
  const ctx = { hubs: co.HUBS, zones: Object.fromEntries(d.locations.map((l) => [l.name, l.pos])), clients: co.CLIENTS, vehicles: d.vehicles, vendors: d.vendors, orders: d.today.map((o) => ({ id: o.id })) }
  const specs = templateSpecs(ctx)
  const dir = path.join(outRoot, ex.dir)
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) if (/^simulasi-.*\.xlsx$/.test(f)) fs.rmSync(path.join(dir, f)) // nomor berkas bisa berubah
  for (const [key, file, where] of FILES) {
    const base = specs[key]
    const spec = {
      ...base,
      title: `SIMULASI · ${base.title} · ${co.meta.short}`,
      where,
      intro: `Data fiktif ${co.meta.name} (${co.meta.region}) untuk mencoba Lacakin. Bukan data pelanggan; nama tempat, tarif, dan biaya dikarang. ${base.intro}`,
      rows: d.rows[key],
    }
    const wb = await buildWorkbook(spec)
    const name = `simulasi-${ex.dir}-${file}.xlsx`
    fs.writeFileSync(path.join(dir, name), Buffer.from(await wb.xlsx.writeBuffer()))
    summary.push(`${ex.dir}/${name}: ${spec.rows.length} baris`)
  }
}
console.log(summary.join('\n'))
