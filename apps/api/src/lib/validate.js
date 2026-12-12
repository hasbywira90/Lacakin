// Pemeriksa bentuk data masukan yang dipakai beberapa modul.
const DAY = /^\d{4}-\d{2}-\d{2}$/

export const isDay = (d) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`))
export const str = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max
export const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
export const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)
