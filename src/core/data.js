// Lacakin: data SIMULASI (bukan data pelanggan). Semua angka biaya adalah asumsi tim yang harus diganti dengan
// tarif dan biaya nyata pelanggan saat pilot. Ada dua perusahaan demo (src/core/companies); satu perusahaan aktif per
// tab, dipilih saat login (sessionStorage) dan berlaku sampai keluar. Modul lain memakai ekspor di bawah seperti biasa.
import compA from './companies/a.js'
import compB from './companies/b.js'

export const COMPANIES = { a: compA, b: compB }
const KEY = 'lacakin.company'
export const activeCompanyId = () => { try { const c = sessionStorage.getItem(KEY); return COMPANIES[c] ? c : 'a' } catch { return 'a' } }
export const switchCompany = (id) => { try { sessionStorage.setItem(KEY, id) } catch { /* diabaikan */ } }
// hanya mode dev: ?co=b memilih perusahaan tanpa login (untuk pengujian dan tangkap layar)
if (import.meta.env?.DEV && typeof location !== 'undefined') { const q = new URLSearchParams(location.search).get('co'); if (COMPANIES[q]) switchCompany(q) }
const CO = COMPANIES[activeCompanyId()]

export const COMPANY = CO.meta
export const HUBS = CO.HUBS            // hub / depo armada sendiri
export const ZONES = CO.ZONES          // zona tujuan (kamus untuk validasi CSV)
export const CLIENTS = CO.CLIENTS      // klien shipper -> penalti SLA per jam keterlambatan (Rp)
export const VEHICLES = CO.VEHICLES    // armada sendiri; lPerKm = konsumsi solar (L/km), asumsi kasar
export const VENDORS = CO.VENDORS      // harga per order = max(min, base + perKm*km + perKg*kg)
// posisi tujuan satu order [lat, lng]: koordinat order (dari kolom lat/lng atau master lokasi) bila ada, selain itu titik zona
export const orderPos = (o) => o.pos ?? ZONES[o.dest]
export const RATE_STALE_DAYS = 14
export const CV_DEMO = CO.cvDemo
export const CCTV_HUB_CAMS = CO.cctvByHub
export const WX_DEMO = CO.wxDemo

function lcg(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }
export function genOrders(n = CO.orders.n, seed = CO.orders.seed) {
  const R = lcg(seed)
  const zones = Object.keys(ZONES), clients = Object.keys(CLIENTS)
  return Array.from({ length: n }, (_, i) => ({
    id: `${CO.orders.prefix}${CO.orders.start + i}`,
    client: clients[Math.floor(R() * clients.length)],
    hub: HUBS[Math.floor(R() * HUBS.length)].id,
    dest: zones[Math.floor(R() * zones.length)],
    kg: Math.round((120 + R() * R() * 3400) / 10) * 10,
    deadline: 10 + Math.floor(R() * 8),
  }))
}

// Akun DEMO. PIN disimpan di kode dan hanya untuk demo: ini BUKAN autentikasi yang aman.
// Satu driver per armada sendiri; truk vendor dikemudikan driver vendor dan tidak punya akun.
export const DRIVERS = CO.DRIVERS
export const DISPATCHER = CO.DISPATCHER
export const CS_ACCOUNT = CO.CS_ACCOUNT
export const driverOf = (vehicleId) => DRIVERS.find((d) => d.vehicle === vehicleId) ?? null

export const ISSUE_TYPES = [
  { k: 'Macet parah', pr: 'rendah' }, { k: 'Jalan tertutup', pr: 'sedang' }, { k: 'Kendaraan mogok', pr: 'tinggi' }, { k: 'Ban bocor', pr: 'sedang' },
  { k: 'Penerima tidak ada', pr: 'sedang' }, { k: 'Muatan bermasalah', pr: 'sedang' }, { k: 'Kecelakaan', pr: 'tinggi' }, { k: 'Lainnya', pr: 'rendah' },
]

export const CSV_HEADER = 'order_id,klien,asal_hub,tujuan,kg,batas_jam'
export const csvTemplate = () =>
  [CSV_HEADER + ',tarif_klien', ...CO.csvSample.map((l) => l + ',')].join(String.fromCharCode(10)) // tarif_klien opsional; kosong = belum diisi

// jam desimal -> "HH:MM" (14.5 -> 14:30); batas jam bisa berupa jam bulat atau jam dan menit
export const fmtJam = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
export const fmtRp = (n) => 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n))
export const fmtJt = (n) => (n >= 1e5 ? `Rp ${(n / 1e6).toFixed(2).replace('.', ',')} jt` : fmtRp(n))
export const fmtN = (n, d = 0) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n)
