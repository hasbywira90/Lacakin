// Akhir rantai /api: rute tidak dikenal dan galat, selalu JSON { error } dengan status yang jelas.

export function apiNotFound(_req, res) {
  res.status(404).json({ error: 'tidak ditemukan' })
}

export function errorHandler(err, _req, res, _next) { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'terlalu besar' })
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'badan permintaan bukan JSON yang sah' })
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500
  res.status(status).json({ error: err.message || 'galat server' })
}
