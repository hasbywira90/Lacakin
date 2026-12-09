// Perusahaan A: PT Nusantara Lintas Logistik, Jabodetabek. Data SIMULASI.
const HUBS = [
  { id: 'cakung', name: 'Hub Cakung', short: 'Cakung', pos: [-6.1833, 106.9333] },
  { id: 'cengkareng', name: 'Hub Cengkareng', short: 'Cengkareng', pos: [-6.1256, 106.7367] },
  { id: 'cikarang', name: 'Hub Cikarang', short: 'Cikarang', pos: [-6.3069, 107.1721] },
]

const ZONES = {
  Menteng: [-6.1962, 106.8366], 'Kelapa Gading': [-6.1575, 106.9055], Kemang: [-6.2615, 106.8135],
  Bintaro: [-6.2745, 106.7226], BSD: [-6.3019, 106.6524], Depok: [-6.4025, 106.7942], Cibubur: [-6.3712, 106.8965],
  Bogor: [-6.5971, 106.806], 'Bekasi Kota': [-6.2383, 106.9756], Karawaci: [-6.2299, 106.6091], Serpong: [-6.3201, 106.6659],
  Pluit: [-6.1274, 106.7893], Cibinong: [-6.4817, 106.8541], Tambun: [-6.2631, 107.0537], Ciputat: [-6.3118, 106.7569],
  Cileungsi: [-6.3965, 106.9608],
}

const CLIENTS = {
  'Klien A (FMCG)': 300000, 'Klien B (Elektronik)': 450000, 'Klien C (Fesyen)': 200000, 'Klien D (Farmasi)': 600000,
}

const VEHICLES = [
  { id: 'GO-CDE-01', type: 'CDE', capKg: 2000, hub: 'cakung', lPerKm: 0.14 },
  { id: 'GO-CDE-02', type: 'CDE', capKg: 2000, hub: 'cengkareng', lPerKm: 0.14 },
  { id: 'GO-CDD-01', type: 'CDD', capKg: 4500, hub: 'cakung', lPerKm: 0.2 },
  { id: 'GO-CDD-02', type: 'CDD', capKg: 4500, hub: 'cengkareng', lPerKm: 0.2 },
  { id: 'GO-CDD-03', type: 'CDD', capKg: 4500, hub: 'cikarang', lPerKm: 0.2 },
  { id: 'GO-FSO-01', type: 'Fuso', capKg: 8000, hub: 'cakung', lPerKm: 0.3 },
]

const VENDORS = [
  { id: 'V-JAYA', name: 'Vendor Jaya Lintas', base: 82000, perKm: 2500, perKg: 50, min: 140000, reliability: 0.93, maxKg: 6000, slots: 8, rateAgeDays: 6 },
  { id: 'V-MITRA', name: 'Vendor Mitra Cargo', base: 120000, perKm: 2100, perKg: 33, min: 165000, reliability: 0.9, maxKg: 9000, slots: 6, rateAgeDays: 21 },
  { id: 'V-NUSA', name: 'Vendor Nusa Trans', base: 50000, perKm: 3000, perKg: 66, min: 110000, reliability: 0.96, maxKg: 3000, slots: 5, rateAgeDays: 3 },
]

const DRIVERS = [
  { id: 'budi', name: 'Budi Santoso', vehicle: 'GO-CDE-01', pin: '2411' },
  { id: 'siti', name: 'Siti Rahayu', vehicle: 'GO-CDE-02', pin: '3592' },
  { id: 'agus', name: 'Agus Prasetyo', vehicle: 'GO-CDD-01', pin: '4803' },
  { id: 'dewi', name: 'Dewi Lestari', vehicle: 'GO-CDD-02', pin: '5214' },
  { id: 'rizky', name: 'Rizky Maulana', vehicle: 'GO-CDD-03', pin: '6325' },
  { id: 'hendra', name: 'Hendra Wijaya', vehicle: 'GO-FSO-01', pin: '7436' },
]

import { CCTV_BY_HUB } from '../../features/cctv/cctv.js'

const DEMO = [
  { id: 'demo-1', near: '681', fallback: [-6.2085, 106.9042], name: 'JORR W1 KM 3+415 (B)', road: 'JORR W1', traffic: 'macet', events: [], note: 'Antrean panjang hampir berhenti.' },
  { id: 'demo-2', near: '1821', fallback: [-6.2002, 106.8997], name: 'Tol Dalam Kota KM 27+100', road: 'Tol Dalam Kota', traffic: 'macet', events: [{ type: 'kecelakaan', evidence: 'SIMULASI: kendaraan diam di lajur kanan dengan lampu darurat menyala.' }], note: '' },
  { id: 'demo-3', near: '1824', fallback: [-6.18647, 106.93735], name: 'Gerbang Tol Cakung', road: 'Tol Dalam Kota', traffic: 'padat', events: [{ type: 'pekerjaan_jalan', evidence: 'SIMULASI: kerucut dan satu lajur ditutup di sisi kiri.' }], note: '' },
  { id: 'demo-4', near: null, fallback: [-6.1962, 106.8366], name: 'Area Menteng (tanpa CCTV)', road: 'Jl. protokol', traffic: 'padat', events: [{ type: 'demonstrasi', evidence: 'SIMULASI: kerumunan massa di badan jalan.' }], note: 'Titik ini hanya contoh; tidak ada kamera di lokasi.' },
]

export default {
  meta: {
    id: 'a', name: 'PT Nusantara Lintas Logistik', short: 'NLL', region: 'Jabodetabek',
    center: [106.86, -6.27], zoom: 10.4, driverCenter: [106.86, -6.25], driverZoom: 11,
    petaAdmin: 'ID-JK', provinces: /Jakarta|Jawa Barat|Banten/i, cctvFallback: true,
  },
  HUBS, ZONES, CLIENTS, VEHICLES, VENDORS, DRIVERS,
  DISPATCHER: { id: 'dispatcher', name: 'Dispatcher Demo', pin: '0000' },
  CS_ACCOUNT: { id: 'cs', name: 'Customer Service', pin: '5050' },
  orders: { n: 30, seed: 11, prefix: 'ORD-', start: 3100 },
  csvSample: ['ORD-9001,Klien A (FMCG),Cakung,Menteng,850,15', 'ORD-9002,Klien B (Elektronik),Cengkareng,BSD,1200,17'],
  cctvByHub: CCTV_BY_HUB, // kamera publik di sekitar tiap hub (katalog Jabodetabek)
  cvDemo: DEMO,
  // titik hujan dan banjir contoh (SIMULASI) untuk mode demo cuaca; kunci = id hub atau nama zona
  wxDemo: {
    rain: { cakung: [12, false], 'Kelapa Gading': [26, true], 'Bekasi Kota': [7, false], Pluit: [38, true], Cengkareng: [4, false] },
    floods: [
      { lat: -6.1275, lng: 106.7895, depth: 35, area: 'Pluit', text: 'SIMULASI: genangan setinggi lutut di depan ruko' },
      { lat: -6.242, lng: 106.982, depth: 20, area: 'Bekasi Kota', text: 'SIMULASI: air masuk badan jalan' },
    ],
  },
}
