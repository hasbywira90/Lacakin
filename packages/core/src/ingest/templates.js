// Spesifikasi template unggah data (order, armada, vendor, lokasi, keputusan nyata, riwayat, kejadian vendor).
// Satu sumber untuk tiga hal: judul kolom yang dibaca importir, panduan per kolom (wajib/opsional, format, contoh,
// keterangan), dan isi contoh. Aplikasi web merakit berkas Excel dari spesifikasi ini; templateCsv membuat versi CSV.
//
// Aturan yang ditulis di panduan harus sama dengan aturan validasi di importirnya (validate.js, importFleet.js,
// locations.js, shadow.js, backtest.js, vendorEvents.js); bila salah satu diubah, ubah juga yang lain.
// Baris contoh diawali "CONTOH-" dan dilewati saat diunggah (lihat parseCsv).
import { HUBS, ZONES, CLIENTS } from '../data/data.js'
import { EXAMPLE_PREFIX } from './validate.js'

const C = EXAMPLE_PREFIX
const pad = (n) => String(n).padStart(2, '0')
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const stamp = (t) => { const d = new Date(t); return `${day(t)} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const near = (pos, dLat, dLng) => [+(pos[0] + dLat).toFixed(4), +(pos[1] + dLng).toFixed(4)]

// need: wajib | pilih (salah satu dari beberapa kolom) | opsional
// type menentukan cara sel diformat di Excel: text, int, num, coord, time, date, datetime, rupiah
const col = (key, need, type, fmt, desc, extra = {}) => ({ key, need, type, fmt, desc, width: 14, ...extra })

const LISTS = (ctx) => ({
  hub: { title: 'Hub', values: ctx.hubs.map((h) => h.short) },
  zona: { title: 'Zona tujuan', values: Object.keys(ctx.zones) },
  klien: { title: 'Klien', values: Object.keys(ctx.clients) },
  jenis: { title: 'Jenis kendaraan', values: ['CDE', 'CDD', 'Fuso'] },
  vendor: { title: 'Vendor', values: ctx.vendors.map((v) => v.name) },
  pelaksana: { title: 'Pelaksana', values: [...ctx.vehicles.map((v) => v.id), ...ctx.vendors.map((v) => v.name)] },
})

const orderCols = (lists) => [
  col('order_id', 'wajib', 'text', 'Teks, unik', 'Kode order dari sistem Anda. Tidak boleh dobel dalam satu berkas.', { width: 14 }),
  col('klien', 'wajib', 'text', 'Nama klien', `Tulis persis seperti di daftar klien agar penalti SLA-nya benar. Klien baru tetap diterima, dengan penalti bawaan Rp 300.000 per jam telat.`, { width: 22, list: lists.klien }),
  col('asal_hub', 'wajib', 'text', 'Pilih dari daftar', 'Hub tempat barang dimuat.', { width: 13, list: { ...lists.hub, strict: true } }),
  col('tujuan', 'pilih', 'text', 'Nama zona', 'Cara 3 menulis tujuan: nama zona dari daftar (paling kasar). Bila memakai kode_lokasi atau koordinat, kolom ini boleh berisi nama bebas sebagai label.', { width: 18, list: lists.zona }),
  col('kode_lokasi', 'pilih', 'text', 'Kode master lokasi', 'Cara 2: kode dari master lokasi pelanggan (unggah master lokasi lebih dulu). Koordinatnya diambil dari sana.', { width: 15 }),
  col('tujuan_lat', 'pilih', 'coord', 'Desimal, mis. -6.2615 (koma juga boleh)', 'Cara 1 (paling tepat): lintang tujuan. Harus diisi bersama tujuan_lng. Jaraknya paling jauh 150 km dari hub.', { width: 12 }),
  col('tujuan_lng', 'pilih', 'coord', 'Desimal, mis. 106.8135 (koma juga boleh)', 'Bujur tujuan, pasangan tujuan_lat.', { width: 12 }),
  col('kg', 'wajib', 'int', 'Angka 1–15.000', 'Berat muatan dalam kilogram. Di CSV tulis tanpa titik ribuan (1200, bukan 1.200).', { width: 9 }),
  col('batas_jam', 'wajib', 'time', 'JJ:MM, 09:00–22:00', 'Jam paling lambat barang harus tiba, waktu setempat. Boleh juga jam bulat (14).', { width: 11 }),
]

export function templateSpecs(input = {}) {
  const ctx = { hubs: HUBS, zones: ZONES, clients: CLIENTS, vehicles: [], vendors: [], orders: [], now: Date.now(), ...input }
  const lists = LISTS(ctx)
  const zoneNames = Object.keys(ctx.zones), clientNames = Object.keys(ctx.clients)
  const hub = (i) => ctx.hubs[i % ctx.hubs.length]?.short ?? 'Hub'
  const zone = (i) => zoneNames[i % zoneNames.length] ?? 'Zona'
  const client = (i) => clientNames[i % clientNames.length] ?? 'Klien A'
  const zpos = (i) => ctx.zones[zone(i)] ?? ctx.hubs[0]?.pos ?? [-6.2, 106.85]
  const vend = ctx.vendors[0], veh = ctx.vehicles[0]
  const yesterday = ctx.now - 86400000

  const order = {
    id: 'order', title: 'Order harian', file: 'template-order-lacakin', where: 'Data & Validasi → Impor order',
    intro: 'Satu baris per order yang akan diantar hari ini. Tujuan boleh ditulis dengan salah satu dari tiga cara: koordinat (tujuan_lat + tujuan_lng), kode_lokasi dari master lokasi, atau nama zona di kolom tujuan.',
    columns: [...orderCols(lists), col('tarif_klien', 'opsional', 'rupiah', 'Rupiah', 'Harga yang ditagihkan ke klien untuk order ini, untuk menghitung margin. Kosong = belum diisi.', { width: 14 })],
    rows: [
      [`${C}001`, client(0), hub(0), zone(0), '', '', '', 850, '14:00', ''],
      [`${C}002`, client(1), hub(1 % ctx.hubs.length), 'Toko pelanggan', 'TOKO-001', '', '', 1200, '16:30', 1250000],
      [`${C}003`, client(2), hub(0), 'Gudang klien', '', ...near(zpos(3), 0.012, -0.009), 400, '12:00', 780000],
      [`${C}004`, client(3), hub(2 % ctx.hubs.length), zone(5), '', '', '', 3200, '17:00', ''],
    ],
    notes: ['Baris yang tidak layak ditandai dan tidak ikut dihitung; tidak ada yang diperbaiki diam-diam.', 'Unggahan terakhir menggantikan order hari ini.'],
  }

  const fleet = {
    id: 'armada', title: 'Armada sendiri', file: 'template-armada-lacakin', where: 'Data & Validasi → Armada sendiri',
    intro: 'Satu baris per kendaraan milik sendiri. Template ini sudah berisi armada yang sedang dipakai: ubah, tambah, atau hapus barisnya.',
    columns: [
      col('id', 'wajib', 'text', 'Teks, unik', 'Kode kendaraan, mis. pelat atau kode lambung. Dipakai juga sebagai pelaksana di keputusan nyata.', { width: 13 }),
      col('jenis', 'wajib', 'text', 'CDE, CDD, atau Fuso', 'Jenis kendaraan.', { width: 9, list: { ...lists.jenis, strict: true } }),
      col('kapasitas_kg', 'wajib', 'int', 'Angka 300–30.000', 'Muatan maksimum dalam kilogram.', { width: 13 }),
      col('hub', 'wajib', 'text', 'Pilih dari daftar', 'Hub tempat kendaraan berangkat dan pulang.', { width: 13, list: { ...lists.hub, strict: true } }),
      col('liter_per_km', 'opsional', 'num', 'Desimal 0,05–1', 'Konsumsi solar. Kosong = asumsi menurut jenis: CDE 0,14, CDD 0,2, Fuso 0,3 liter/km.', { width: 12 }),
    ],
    rows: ctx.vehicles.length
      ? ctx.vehicles.map((v) => [v.id, v.type, v.capKg, ctx.hubs.find((h) => h.id === v.hub)?.short ?? v.hub, v.lPerKm])
      : [[`${C}CDD-01`, 'CDD', 4500, hub(0), 0.2], [`${C}CDE-01`, 'CDE', 2000, hub(1 % ctx.hubs.length), '']],
    notes: ['Mengunggah berkas ini menggantikan seluruh daftar armada.'],
  }

  const vendors = {
    id: 'vendor', title: 'Vendor dan kartu tarif', file: 'template-vendor-lacakin', where: 'Data & Validasi → Vendor dan kartu tarif',
    intro: 'Satu baris per vendor. Harga satu order = paling sedikit minimum, atau tarif_dasar + per_km × jarak + per_kg × berat bila lebih besar.',
    columns: [
      col('id', 'wajib', 'text', 'Teks, unik', 'Kode vendor, mis. V-NUSA.', { width: 11 }),
      col('nama', 'wajib', 'text', 'Teks', 'Nama vendor; dipakai di laporan dan sebagai pelaksana.', { width: 22 }),
      col('tarif_dasar', 'wajib', 'rupiah', 'Rupiah 0–5.000.000', 'Biaya tetap per order.', { width: 13 }),
      col('per_km', 'wajib', 'rupiah', 'Rupiah 0–50.000', 'Biaya per kilometer.', { width: 10 }),
      col('per_kg', 'wajib', 'rupiah', 'Rupiah 0–5.000', 'Biaya per kilogram.', { width: 9 }),
      col('minimum', 'wajib', 'rupiah', 'Rupiah 0–10.000.000', 'Harga terendah satu order.', { width: 12 }),
      col('reliabilitas', 'wajib', 'num', 'Desimal 0–1 (atau persen)', 'Peluang tiba tepat waktu, mis. 0,93. Angka 1–100 dibaca sebagai persen.', { width: 11 }),
      col('maks_kg', 'wajib', 'int', 'Angka 100–40.000', 'Muatan terbesar yang bisa diambil vendor untuk satu order.', { width: 10 }),
      col('slot', 'wajib', 'int', 'Angka 1–200', 'Jumlah order paling banyak per hari untuk vendor ini.', { width: 7 }),
      col('umur_tarif_hari', 'opsional', 'int', 'Angka hari', 'Sudah berapa hari sejak tarif terakhir dikonfirmasi. Kosong = 30 hari (ditandai usang).', { width: 14 }),
    ],
    rows: ctx.vendors.length
      ? ctx.vendors.map((v) => [v.id, v.name, v.base, v.perKm, v.perKg, v.min, v.reliability, v.maxKg, v.slots, v.rateAgeDays])
      : [[`${C}V-01`, 'Vendor Contoh', 82000, 2500, 50, 140000, 0.93, 6000, 8, 6]],
    notes: ['Mengunggah berkas ini menggantikan seluruh daftar vendor.', 'Tarif berumur lebih dari 14 hari ditandai usang di rencana.'],
  }

  const locations = {
    id: 'lokasi', title: 'Master lokasi pelanggan', file: 'template-lokasi-lacakin', where: 'Data & Validasi → Master lokasi pelanggan',
    intro: 'Daftar tujuan yang sering dikirimi (toko, gudang, DC klien) dengan koordinat yang ditentukan sekali, lalu dirujuk dari order lewat kolom kode_lokasi. Lacakin tidak menebak koordinat dari alamat.',
    columns: [
      col('kode_lokasi', 'wajib', 'text', 'Teks, unik', 'Kode yang ditulis di order. Huruf besar-kecil tidak dibedakan.', { width: 15 }),
      col('nama', 'wajib', 'text', 'Teks', 'Nama tempat, tampil di rencana dan peta.', { width: 28 }),
      col('lat', 'wajib', 'coord', 'Desimal, mis. -6.2615 (koma juga boleh)', 'Lintang. Ambil dari Google Maps: klik kanan titik → angka pertama.', { width: 12 }),
      col('lng', 'wajib', 'coord', 'Desimal, mis. 106.8135 (koma juga boleh)', 'Bujur: angka kedua dari Google Maps. Paling jauh 150 km dari hub.', { width: 12 }),
    ],
    rows: [
      [`${C}TOKO-01`, `Toko ${zone(2)}`, ...near(zpos(2), 0.004, 0.003)],
      [`${C}DC-01`, `DC klien ${zone(8)}`, ...near(zpos(8), -0.006, 0.01)],
    ],
    notes: ['Mengunggah berkas ini menggantikan seluruh master lokasi.', 'Koordinat pelanggan termasuk data sensitif; berkas ini disimpan di server perusahaan Anda.'],
  }

  const actual = {
    id: 'keputusan', title: 'Keputusan nyata dispatcher', file: 'template-keputusan-nyata', where: 'Mode Bayangan → Keputusan nyata dispatcher',
    intro: 'Siapa yang benar-benar mengantar setiap order hari ini, untuk dibandingkan dengan usulan Lacakin. Template sudah berisi order hari ini; isi kolom pelaksana.',
    columns: [
      col('order_id', 'wajib', 'text', 'Kode order hari ini', 'Sudah terisi; jangan diubah.', { width: 14 }),
      col('pelaksana', 'wajib', 'text', 'Kode kendaraan atau nama vendor', 'Kendaraan sendiri (kode) atau vendor (kode atau nama). Kosong = belum diputuskan, tidak dibandingkan.', { width: 22, list: lists.pelaksana }),
      col('biaya_aktual', 'opsional', 'rupiah', 'Rupiah', 'Tagihan atau biaya sebenarnya order ini, untuk memeriksa apakah model biaya Lacakin cocok.', { width: 14 }),
    ],
    rows: ctx.orders.length ? ctx.orders.map((o) => [o.id, '', '']) : [[`${C}001`, veh?.id ?? 'GO-CDD-01', '']],
    notes: ['Hanya order yang ada di data aktif hari ini yang dibandingkan.'],
  }

  const history = {
    id: 'riwayat', title: 'Riwayat order dan keputusan', file: 'template-riwayat', where: 'Mode Bayangan → Uji mundur dengan riwayat',
    intro: 'Riwayat beberapa minggu: order per hari beserta siapa yang mengantar dan (bila ada) biaya sebenarnya. Kolom order sama dengan template order, ditambah tanggal, pelaksana, dan biaya_aktual.',
    columns: [
      col('tanggal', 'wajib', 'date', 'TTTT-BB-HH', 'Tanggal pengiriman, mis. 2026-11-02 (atau 02/11/2026).', { width: 12 }),
      ...orderCols(lists),
      col('pelaksana', 'wajib', 'text', 'Kode kendaraan atau nama vendor', 'Siapa yang mengantar. Kosong = baris tidak dibandingkan.', { width: 20, list: lists.pelaksana }),
      col('biaya_aktual', 'opsional', 'rupiah', 'Rupiah', 'Tagihan vendor atau biaya armada sebenarnya; makin banyak terisi, makin bisa dipercaya hasil uji mundur.', { width: 14 }),
    ],
    rows: [
      [day(ctx.now - 30 * 86400000), `${C}101`, client(0), hub(0), zone(0), '', '', '', 850, '14:00', veh?.id ?? 'GO-CDD-01', ''],
      [day(ctx.now - 30 * 86400000), `${C}102`, client(1), hub(0), 'Toko pelanggan', 'TOKO-001', '', '', 1200, '16:30', vend?.name ?? 'Vendor Contoh', 1850000],
      [day(ctx.now - 29 * 86400000), `${C}103`, client(2), hub(1 % ctx.hubs.length), 'Gudang klien', '', ...near(zpos(4), 0.01, 0.006), 400, '12:00', vend?.id ?? 'V-01', 520000],
    ],
    notes: ['Hasil baru bisa dipercaya bila riwayat mencakup minimal 10 hari dan 200 order, dengan minimal 30 order berbiaya aktual.'],
  }

  const events = {
    id: 'kejadian', title: 'Kejadian vendor', file: 'template-kejadian-vendor', where: 'Armada & Vendor → Kinerja vendor',
    intro: 'Catatan nyata kinerja vendor: pengiriman (janji tiba vs tiba sebenarnya) dan permintaan tarif (kapan diminta vs kapan dibalas). Satu baris boleh berisi pengiriman, permintaan tarif, atau keduanya.',
    columns: [
      col('vendor', 'wajib', 'text', 'Kode atau nama vendor', 'Vendor yang dinilai.', { width: 20, list: lists.vendor }),
      col('order_id', 'opsional', 'text', 'Kode order', 'Order yang diantar (untuk baris pengiriman).', { width: 13 }),
      col('janji_tiba', 'pilih', 'datetime', 'TTTT-BB-HH JJ:MM', 'Waktu tiba yang dijanjikan vendor. Isi untuk baris pengiriman.', { width: 17 }),
      col('tiba', 'opsional', 'datetime', 'TTTT-BB-HH JJ:MM', 'Waktu tiba sebenarnya. Kosong = belum tiba.', { width: 17 }),
      col('minta_tarif', 'pilih', 'datetime', 'TTTT-BB-HH JJ:MM', 'Kapan tarif diminta. Isi untuk baris permintaan tarif.', { width: 17 }),
      col('balas_tarif', 'opsional', 'datetime', 'TTTT-BB-HH JJ:MM', 'Kapan vendor membalas. Kosong = belum dibalas.', { width: 17 }),
    ],
    rows: [
      [vend?.id ?? 'V-01', `${C}201`, stamp(yesterday), stamp(yesterday + 20 * 60000), '', ''],
      [vend?.name ?? 'Vendor Contoh', `${C}202`, '', '', stamp(yesterday - 86400000), stamp(yesterday - 86400000 + 45 * 60000)],
    ],
    notes: ['Waktu ditulis dalam waktu setempat (WIB). Waktu di masa depan ditolak.', 'Begitu ada kejadian nyata, skor vendor hanya memakai data nyata.'],
  }

  return { order, armada: fleet, vendor: vendors, lokasi: locations, keputusan: actual, riwayat: history, kejadian: events }
}

export const NEED_LABEL = { wajib: 'Wajib', pilih: 'Salah satu', opsional: 'Opsional' }

const q = (v) => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t }
// versi CSV: BOM agar Excel membaca UTF-8, pemisah koma, baris dipisah CRLF
export const templateCsv = (spec) => '﻿' + [spec.columns.map((c) => c.key), ...spec.rows].map((r) => r.map(q).join(',')).join('\r\n')
