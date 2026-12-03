// Lacakin — data SIMULASI (bukan data pelanggan). Semua angka biaya adalah asumsi tim
// yang harus diganti dengan tarif dan biaya nyata pelanggan saat pilot.

// Hub / depo armada sendiri
export const HUBS = [
  { id: 'cakung', name: 'Hub Cakung', short: 'Cakung', pos: [-6.1833, 106.9333] },
  { id: 'cengkareng', name: 'Hub Cengkareng', short: 'Cengkareng', pos: [-6.1256, 106.7367] },
  { id: 'cikarang', name: 'Hub Cikarang', short: 'Cikarang', pos: [-6.3069, 107.1721] },
]

// Zona tujuan (kamus untuk validasi CSV)
export const ZONES = {
  Menteng: [-6.1962, 106.8366], 'Kelapa Gading': [-6.1575, 106.9055], Kemang: [-6.2615, 106.8135],
  Bintaro: [-6.2745, 106.7226], BSD: [-6.3019, 106.6524], Depok: [-6.4025, 106.7942], Cibubur: [-6.3712, 106.8965],
  Bogor: [-6.5971, 106.806], 'Bekasi Kota': [-6.2383, 106.9756], Karawaci: [-6.2299, 106.6091], Serpong: [-6.3201, 106.6659],
  Pluit: [-6.1274, 106.7893], Cibinong: [-6.4817, 106.8541], Tambun: [-6.2631, 107.0537], Ciputat: [-6.3118, 106.7569],
  Cileungsi: [-6.3965, 106.9608],
}

// Klien shipper → penalti SLA per jam keterlambatan (Rp)
export const CLIENTS = {
  'Klien A (FMCG)': 300000, 'Klien B (Elektronik)': 450000, 'Klien C (Fesyen)': 200000, 'Klien D (Farmasi)': 600000,
}

// Armada sendiri. lPerKm = konsumsi solar (L/km), asumsi kasar.
export const VEHICLES = [
  { id: 'GO-CDE-01', type: 'CDE', capKg: 2000, hub: 'cakung', lPerKm: 0.14 },
  { id: 'GO-CDE-02', type: 'CDE', capKg: 2000, hub: 'cengkareng', lPerKm: 0.14 },
  { id: 'GO-CDD-01', type: 'CDD', capKg: 4500, hub: 'cakung', lPerKm: 0.2 },
  { id: 'GO-CDD-02', type: 'CDD', capKg: 4500, hub: 'cengkareng', lPerKm: 0.2 },
  { id: 'GO-CDD-03', type: 'CDD', capKg: 4500, hub: 'cikarang', lPerKm: 0.2 },
  { id: 'GO-FSO-01', type: 'Fuso', capKg: 8000, hub: 'cakung', lPerKm: 0.3 },
]

// Vendor (nama fiktif). Harga per order = max(min, base + perKm*km + perKg*kg).
export const VENDORS = [
  { id: 'V-JAYA', name: 'Vendor Jaya Lintas', base: 150000, perKm: 4500, perKg: 90, min: 250000, reliability: 0.93, maxKg: 6000, slots: 8, rateAgeDays: 6 },
  { id: 'V-MITRA', name: 'Vendor Mitra Cargo', base: 220000, perKm: 3800, perKg: 60, min: 300000, reliability: 0.9, maxKg: 9000, slots: 6, rateAgeDays: 21 },
  { id: 'V-NUSA', name: 'Vendor Nusa Trans', base: 90000, perKm: 5500, perKg: 120, min: 200000, reliability: 0.96, maxKg: 3000, slots: 5, rateAgeDays: 3 },
]
export const RATE_STALE_DAYS = 14

function lcg(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }
export function genOrders(n = 30, seed = 11) {
  const R = lcg(seed)
  const zones = Object.keys(ZONES), clients = Object.keys(CLIENTS)
  return Array.from({ length: n }, (_, i) => ({
    id: `ORD-${3100 + i}`,
    client: clients[Math.floor(R() * clients.length)],
    hub: HUBS[Math.floor(R() * HUBS.length)].id,
    dest: zones[Math.floor(R() * zones.length)],
    kg: Math.round((120 + R() * R() * 3400) / 10) * 10,
    deadline: 10 + Math.floor(R() * 8),
  }))
}


// Akun driver DEMO. PIN disimpan di kode dan hanya untuk demo: ini BUKAN autentikasi yang aman.
// Satu driver per armada sendiri; truk vendor dikemudikan driver vendor dan tidak punya akun.
export const DRIVERS = [
  { id: 'budi', name: 'Budi Santoso', vehicle: 'GO-CDE-01', pin: '2411' },
  { id: 'siti', name: 'Siti Rahayu', vehicle: 'GO-CDE-02', pin: '3592' },
  { id: 'agus', name: 'Agus Prasetyo', vehicle: 'GO-CDD-01', pin: '4803' },
  { id: 'dewi', name: 'Dewi Lestari', vehicle: 'GO-CDD-02', pin: '5214' },
  { id: 'rizky', name: 'Rizky Maulana', vehicle: 'GO-CDD-03', pin: '6325' },
  { id: 'hendra', name: 'Hendra Wijaya', vehicle: 'GO-FSO-01', pin: '7436' },
]
export const DISPATCHER = { id: 'dispatcher', name: 'Dispatcher Demo', pin: '0000' }
export const driverOf = (vehicleId) => DRIVERS.find((d) => d.vehicle === vehicleId) ?? null

export const ISSUE_TYPES = [
  { k: 'Macet parah', pr: 'rendah' }, { k: 'Jalan tertutup', pr: 'sedang' }, { k: 'Kendaraan mogok', pr: 'tinggi' }, { k: 'Ban bocor', pr: 'sedang' },
  { k: 'Penerima tidak ada', pr: 'sedang' }, { k: 'Muatan bermasalah', pr: 'sedang' }, { k: 'Kecelakaan', pr: 'tinggi' }, { k: 'Lainnya', pr: 'rendah' },
]
export const CS_ACCOUNT = { id: 'cs', name: 'Customer Service', pin: '5050' }

export const CSV_HEADER = 'order_id,klien,asal_hub,tujuan,kg,batas_jam'
export const csvTemplate = () =>
  [CSV_HEADER, 'ORD-9001,Klien A (FMCG),Cakung,Menteng,850,15', 'ORD-9002,Klien B (Elektronik),Cengkareng,BSD,1200,17'].join('\n')

export const fmtRp = (n) => 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n))
export const fmtJt = (n) => (n >= 1e5 ? `Rp ${(n / 1e6).toFixed(2).replace('.', ',')} jt` : fmtRp(n))
export const fmtN = (n, d = 0) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n)
