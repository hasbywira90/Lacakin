// Penjaga sesi: dipasang di app.js setelah rute publik, sehingga semua /api sesudahnya butuh login.
import { httpError } from '../../lib/http.js'
import { readCookie, sessionUser } from './auth.service.js'

export function requireSession(db) {
  return async (req, _res, next) => {
    const token = readCookie(req)
    if (!token) throw httpError(401, 'Belum login')
    const user = await sessionUser(db, token)
    if (!user) throw httpError(401, 'Sesi berakhir, silakan login lagi')
    req.user = user // { id, username, name, role, vehicle, company: { id, name }, companyId }
    next()
  }
}

// penjaga role: dipasang setelah requireSession. Driver dan CS hanya boleh ke /api/live; konsol dispatcher
// (data order, keputusan, pengaturan, agen) tertutup untuk mereka.
export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user?.role)) throw httpError(403, 'Akun ini tidak punya akses ke data tersebut')
  next()
}
