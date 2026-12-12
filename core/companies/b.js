// Perusahaan B: PT Parahyangan Kargo Mandiri, Bandung Raya. Data SIMULASI, sengaja berbeda dari perusahaan A
// (wilayah, hub, zona, klien, armada, vendor, driver, dan akun) untuk menguji bahwa konsol tidak terikat satu perusahaan.
const HUBS = [
  { id: 'gedebage', name: 'Hub Gedebage', short: 'Gedebage', pos: [-6.9418, 107.6983] },
  { id: 'cimahi', name: 'Hub Cimahi', short: 'Cimahi', pos: [-6.8722, 107.542] },
  { id: 'soreang', name: 'Hub Soreang', short: 'Soreang', pos: [-7.0262, 107.5186] },
]

const ZONES = {
  Dago: [-6.8915, 107.6107], Lembang: [-6.812, 107.618], Buahbatu: [-6.951, 107.635], Cibiru: [-6.918, 107.726],
  Cileunyi: [-6.938, 107.756], Rancaekek: [-6.968, 107.76], Majalaya: [-7.045, 107.754], Banjaran: [-7.045, 107.59],
  Ciwidey: [-7.1, 107.44], Padalarang: [-6.842, 107.489], Ngamprah: [-6.845, 107.52], 'Sumedang Kota': [-6.859, 107.922],
  Cicalengka: [-6.984, 107.835], Katapang: [-6.993, 107.556], Antapani: [-6.914, 107.66], Pasteur: [-6.892, 107.59],
}

// penalti SLA per jam keterlambatan (Rp)
const CLIENTS = {
  'Klien P (Pangan olahan)': 350000, 'Klien Q (Tekstil)': 250000, 'Klien R (Material bangunan)': 400000, 'Klien S (Alat kesehatan)': 550000,
}

const VEHICLES = [
  { id: 'PKM-CDE-01', type: 'CDE', capKg: 1500, hub: 'gedebage', lPerKm: 0.13 },
  { id: 'PKM-CDE-02', type: 'CDE', capKg: 1500, hub: 'cimahi', lPerKm: 0.13 },
  { id: 'PKM-CDE-03', type: 'CDE', capKg: 1500, hub: 'soreang', lPerKm: 0.13 },
  { id: 'PKM-CDD-01', type: 'CDD', capKg: 3800, hub: 'gedebage', lPerKm: 0.19 },
  { id: 'PKM-CDD-02', type: 'CDD', capKg: 3800, hub: 'cimahi', lPerKm: 0.19 },
  { id: 'PKM-CDD-03', type: 'CDD', capKg: 3800, hub: 'soreang', lPerKm: 0.19 },
  { id: 'PKM-FSO-01', type: 'Fuso', capKg: 7000, hub: 'gedebage', lPerKm: 0.28 },
]

const VENDORS = [
  { id: 'V-TATAR', name: 'Vendor Tatar Sunda Express', base: 70000, perKm: 2800, perKg: 45, min: 125000, reliability: 0.91, maxKg: 5000, slots: 7, rateAgeDays: 4 },
  { id: 'V-CIKAPUNDUNG', name: 'Vendor Cikapundung Cargo', base: 110000, perKm: 2300, perKg: 30, min: 160000, reliability: 0.94, maxKg: 8000, slots: 5, rateAgeDays: 18 },
  { id: 'V-BURANGRANG', name: 'Vendor Burangrang Logistik', base: 45000, perKm: 3300, perKg: 70, min: 100000, reliability: 0.97, maxKg: 2500, slots: 6, rateAgeDays: 9 },
]

const DRIVERS = [
  { id: 'asep', name: 'Asep Sunandar', vehicle: 'PKM-CDE-01', pin: '1357' },
  { id: 'ujang', name: 'Ujang Kurnia', vehicle: 'PKM-CDE-02', pin: '2468' },
  { id: 'neng', name: 'Neng Rosmawati', vehicle: 'PKM-CDE-03', pin: '3579' },
  { id: 'dede', name: 'Dede Supriatna', vehicle: 'PKM-CDD-01', pin: '4680' },
  { id: 'yayat', name: 'Yayat Hidayat', vehicle: 'PKM-CDD-02', pin: '5791' },
  { id: 'iis', name: 'Iis Komariah', vehicle: 'PKM-CDD-03', pin: '6802' },
  { id: 'cecep', name: 'Cecep Gunawan', vehicle: 'PKM-FSO-01', pin: '7913' },
]

// titik contoh untuk mode demo CCTV (SIMULASI). Katalog kamera publik yang ada hanya mencakup Jabodetabek,
// jadi di Bandung Raya kejadian ini berupa titik contoh tanpa kamera.
const DEMO = [
  { id: 'demo-1', near: null, fallback: [-6.9525, 107.652], name: 'Jl. Soekarno-Hatta (Buahbatu)', road: 'Jl. Soekarno-Hatta', traffic: 'macet', events: [], note: 'Antrean panjang hampir berhenti. Titik contoh; tidak ada kamera di lokasi.' },
  { id: 'demo-2', near: null, fallback: [-6.9205, 107.7185], name: 'Tol Padaleunyi dekat Cileunyi', road: 'Tol Padaleunyi', traffic: 'macet', events: [{ type: 'kecelakaan', evidence: 'SIMULASI: kendaraan diam di lajur kanan dengan lampu darurat menyala.' }], note: '' },
  { id: 'demo-3', near: null, fallback: [-6.8905, 107.5385], name: 'Jl. Raya Cimahi', road: 'Jl. Raya Cimahi', traffic: 'padat', events: [{ type: 'pekerjaan_jalan', evidence: 'SIMULASI: kerucut dan satu lajur ditutup di sisi kiri.' }], note: '' },
  { id: 'demo-4', near: null, fallback: [-6.9215, 107.6070], name: 'Area Gedung Sate (tanpa CCTV)', road: 'Jl. Diponegoro', traffic: 'padat', events: [{ type: 'demonstrasi', evidence: 'SIMULASI: kerumunan massa di badan jalan.' }], note: 'Titik ini hanya contoh; tidak ada kamera di lokasi.' },
]

export default {
  meta: {
    id: 'b', name: 'PT Parahyangan Kargo Mandiri', short: 'PKM', region: 'Bandung Raya',
    center: [107.62, -6.93], zoom: 10.6, driverCenter: [107.62, -6.93], driverZoom: 11,
    petaAdmin: 'ID-JB', provinces: /Jawa Barat/i, cctvFallback: false,
  },
  HUBS, ZONES, CLIENTS, VEHICLES, VENDORS, DRIVERS,
  DISPATCHER: { id: 'dispatcher-b', name: 'Dispatcher Demo B', pin: '1111' },
  CS_ACCOUNT: { id: 'cs-b', name: 'Customer Service B', pin: '6060' },
  orders: { n: 28, seed: 29, prefix: 'BDG-', start: 5200 },
  csvSample: ['BDG-9001,Klien P (Pangan olahan),Gedebage,Dago,850,15', 'BDG-9002,Klien S (Alat kesehatan),Cimahi,Lembang,600,17'],
  cctvByHub: {}, // belum ada katalog kamera publik terhubung untuk Bandung Raya
  cvDemo: DEMO,
  // titik hujan dan banjir contoh (SIMULASI) untuk mode demo cuaca; kunci = id hub atau nama zona
  wxDemo: {
    rain: { gedebage: [24, true], cimahi: [14, false], Rancaekek: [36, true], Cileunyi: [26, false], Buahbatu: [22, false], Banjaran: [22, false], Lembang: [34, true], Antapani: [18, false] },
    floods: [
      { lat: -6.969, lng: 107.762, depth: 30, area: 'Rancaekek', text: 'SIMULASI: genangan di sekitar pasar' },
      { lat: -6.989, lng: 107.624, depth: 40, area: 'Baleendah', text: 'SIMULASI: luapan sungai ke jalan' },
    ],
  },
}
