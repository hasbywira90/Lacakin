// Lacakin: data induk perusahaan aktif. Tidak ada data perusahaan di kode: hub, klien, dan lokasi pelanggan diunggah
// dispatcher (disimpan di server per perusahaan) lalu dipasang lewat setMaster(). Armada dan vendor dikelola aplikasi
// sebagai state biasa. Modul lain tetap mengimpor HUBS, ZONES, CLIENTS, dan COMPANY; ekspor `let` adalah ikatan hidup,
// jadi nilai terbaru selalu terbaca (jangan menyalinnya ke konstanta di tingkat modul).
import { provincesOf } from './regions.js'

const KEY = 'lacakin.company'
// id perusahaan dari sesi login; dipakai sebagai awalan data lokal dan untuk dokumen LAKA
export const activeCompanyId = () => { try { return sessionStorage.getItem(KEY) || 'a' } catch { return 'a' } }
export const switchCompany = (id) => { try { sessionStorage.setItem(KEY, id) } catch { /* diabaikan */ } }

export const DEFAULT_CENTER = [106.85, -6.25] // [lng, lat] peta sebelum ada hub
export let COMPANY = { id: null, name: '', short: '', region: '', center: DEFAULT_CENTER, zoom: 10.4, provinces: [] }
export let HUBS = []     // hub / depo armada sendiri: { id, name, short, pos: [lat, lng] }
export let ZONES = {}    // nama tempat -> [lat, lng], dari master lokasi pelanggan (tujuan boleh ditulis dengan nama ini)
export let CLIENTS = {}  // klien shipper -> penalti SLA per jam keterlambatan (Rp)

// pusat peta: rata-rata posisi hub (cukup untuk wilayah satu kota/aglomerasi)
const centerOf = (hubs) => (hubs.length ? [hubs.reduce((s, h) => s + h.pos[1], 0) / hubs.length, hubs.reduce((s, h) => s + h.pos[0], 0) / hubs.length] : DEFAULT_CENTER)

// pasang data induk. company: { id, name, short } dari sesi; hubs: larik hub; clients: { nama: penalti };
// locations: { KODE: { code, name, pos } } dari master lokasi. Bagian yang tidak diberikan tidak diubah.
export function setMaster({ company, hubs, clients, locations } = {}) {
  if (hubs) HUBS = hubs
  if (clients) CLIENTS = clients
  if (locations) ZONES = Object.fromEntries(Object.values(locations).map((l) => [l.name, l.pos]))
  const provinces = provincesOf(HUBS.map((h) => h.pos))
  COMPANY = {
    ...COMPANY, ...(company ?? {}),
    center: centerOf(HUBS), zoom: HUBS.length > 1 ? 10.4 : 11.5,
    provinces, region: provinces.map((p) => p.name).join(', ') || COMPANY.region,
  }
}

// posisi tujuan satu order [lat, lng]: koordinat order (dari kolom lat/lng atau master lokasi) bila ada, selain itu nama tempat
export const orderPos = (o) => o.pos ?? ZONES[o.dest]
export const RATE_STALE_DAYS = 14

export const ISSUE_TYPES = [
  { k: 'Macet parah', pr: 'rendah' }, { k: 'Jalan tertutup', pr: 'sedang' }, { k: 'Kendaraan mogok', pr: 'tinggi' }, { k: 'Ban bocor', pr: 'sedang' },
  { k: 'Penerima tidak ada', pr: 'sedang' }, { k: 'Muatan bermasalah', pr: 'sedang' }, { k: 'Kecelakaan', pr: 'tinggi' }, { k: 'Lainnya', pr: 'rendah' },
]

// jam desimal -> "HH:MM" (14.5 -> 14:30); batas jam bisa berupa jam bulat atau jam dan menit
export const fmtJam = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
export const fmtRp = (n) => 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n))
export const fmtJt = (n) => (n >= 1e5 ? `Rp ${(n / 1e6).toFixed(2).replace('.', ',')} jt` : fmtRp(n))
export const fmtN = (n, d = 0) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n)
