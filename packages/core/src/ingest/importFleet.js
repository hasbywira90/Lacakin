// Impor armada dan vendor dari CSV. Baris yang tidak layak ditandai dan dikeluarkan; tidak ada yang diperbaiki diam-diam.
import { HUBS } from '../data/data.js'
import { parseCsv, parseNum } from './validate.js'

const TYPES = { cde: 'CDE', cdd: 'CDD', fuso: 'Fuso' }
const LPK = { CDE: 0.14, CDD: 0.2, Fuso: 0.3 }
const hubOf = (s) => HUBS.find((h) => h.id === s.toLowerCase() || h.short.toLowerCase() === s.toLowerCase() || h.name.toLowerCase() === s.toLowerCase())

export const FLEET_HEADER = 'id,jenis,kapasitas_kg,hub,liter_per_km'
export const VENDOR_HEADER = 'id,nama,tarif_dasar,per_km,per_kg,minimum,reliabilitas,maks_kg,slot,umur_tarif_hari'
export const fleetTemplate = (vehicles) => [FLEET_HEADER, ...vehicles.map((v) => [v.id, v.type, v.capKg, HUBS.find((h) => h.id === v.hub)?.short ?? v.hub, v.lPerKm].join(','))].join('\n')
export const vendorTemplate = (vendors) => [VENDOR_HEADER, ...vendors.map((v) => [v.id, v.name, v.base, v.perKm, v.perKg, v.min, v.reliability, v.maxKg, v.slots, v.rateAgeDays].join(','))].join('\n')

function run(text, header, build) {
  const { header: h, rows } = parseCsv(text)
  const need = header.split(',')
  const missing = need.filter((c) => !h.includes(c) && !(c === 'liter_per_km' || c === 'umur_tarif_hari'))
  if (missing.length) return { fatal: `Kolom wajib tidak ada: ${missing.join(', ')}`, rows: [], items: [] }
  const idx = Object.fromEntries(need.map((c) => [c, h.indexOf(c)]))
  const seen = new Set(), out = [], items = []
  for (const r of rows) {
    const g = (c) => (idx[c] >= 0 ? r.cells[idx[c]] ?? '' : '')
    const issues = []; let level = 'ok'
    const err = (m) => { issues.push(m); level = 'error' }, warn = (m) => { issues.push(m); if (level === 'ok') level = 'warn' }
    const id = g('id')
    if (!id) err('id kosong'); else if (seen.has(id)) err('id duplikat'); seen.add(id)
    const item = build(g, err, warn)
    out.push({ line: r.line, id, level, issues })
    if (level !== 'error') items.push({ ...item, id })
  }
  return { fatal: items.length || out.some((x) => x.level !== 'error') ? null : (rows.length ? null : 'File kosong'), rows: out, items }
}

export const parseFleet = (text) => run(text, FLEET_HEADER, (g, err, warn) => {
  const type = TYPES[g('jenis').toLowerCase()]; if (!type) err(`jenis "${g('jenis')}" harus CDE, CDD, atau Fuso`)
  const capKg = parseNum(g('kapasitas_kg')); if (!Number.isFinite(capKg) || capKg < 300 || capKg > 30000) err('kapasitas_kg harus 300–30000')
  const hub = hubOf(g('hub')); if (!hub) err(`hub "${g('hub')}" tidak dikenal`)
  let lPerKm = g('liter_per_km') === '' ? LPK[type] : parseNum(g('liter_per_km'))
  if (g('liter_per_km') === '') warn('liter_per_km kosong: dipakai asumsi menurut jenis')
  else if (!Number.isFinite(lPerKm) || lPerKm < 0.05 || lPerKm > 1) err('liter_per_km harus 0,05–1')
  return { type, capKg, hub: hub?.id, lPerKm }
})

export const parseVendors = (text) => run(text, VENDOR_HEADER, (g, err, warn) => {
  const num = (c, lo, hi) => { const v = parseNum(g(c)); if (!Number.isFinite(v) || v < lo || v > hi) { err(`${c} harus ${lo}–${hi}`); return 0 } return v }
  const name = g('nama'); if (!name) err('nama kosong')
  const base = num('tarif_dasar', 0, 5e6), perKm = num('per_km', 0, 5e4), perKg = num('per_kg', 0, 5e3), min = num('minimum', 0, 1e7)
  let reliability = parseNum(g('reliabilitas'))
  if (reliability > 1 && reliability <= 100) { reliability /= 100; warn('reliabilitas dibaca sebagai persen') }
  if (!Number.isFinite(reliability) || reliability <= 0 || reliability > 1) err('reliabilitas harus 0–1')
  const maxKg = num('maks_kg', 100, 40000), slots = num('slot', 1, 200)
  const age = g('umur_tarif_hari') === '' ? 30 : parseNum(g('umur_tarif_hari'))
  if (g('umur_tarif_hari') === '') warn('umur_tarif_hari kosong: dianggap 30 hari (tarif usang)')
  else if (!Number.isFinite(age) || age < 0) err('umur_tarif_hari tidak valid')
  return { name, base, perKm, perKg, min, reliability, maxKg, slots, rateAgeDays: age }
})
