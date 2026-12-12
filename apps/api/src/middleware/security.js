// Header keamanan dan pemeriksaan asal permintaan.
import { httpError } from '../lib/http.js'

export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'same-origin')
  next()
}

// jawaban API berisi data perusahaan: jangan disimpan cache peramban atau proxy
export function noStore(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store')
  next()
}

// Permintaan yang mengubah data harus datang dari asal yang sama (pelindung CSRF selain cookie SameSite=Strict).
// ALLOWED_ORIGINS (dipisah koma) menambah asal lain, mis. bila frontend disajikan dari domain berbeda.
export function sameOrigin(env) {
  const extra = new Set(String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean))
  return (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
    const origin = req.headers.origin
    if (!origin) return next() // klien non-browser (curl, tes) tidak mengirim Origin; browser selalu mengirimnya pada POST
    let host = null
    try { host = new URL(origin).host } catch { /* origin rusak */ }
    if (host && (host === req.headers.host || extra.has(origin))) return next()
    throw httpError(403, 'Asal permintaan tidak diizinkan')
  }
}
