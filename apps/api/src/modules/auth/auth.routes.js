// /api/auth: login dan keluar (publik), data pengguna yang sedang login (butuh sesi).
import { Router } from 'express'
import { small } from '../../middleware/body.js'
import { requireSession } from './auth.middleware.js'
import { COOKIE, MAX_DAYS, cookieAttrs, login, logout, readCookie } from './auth.service.js'

export function authRoutes(db, env) {
  const r = Router()

  r.post('/login', small, async (req, res) => {
    const { token, user } = await login(db, { username: req.body?.username, password: req.body?.password, ip: req.ip ?? '' })
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; ${cookieAttrs(env, req)}; Max-Age=${MAX_DAYS * 86400}`)
    res.json({ user })
  })

  r.post('/logout', async (req, res) => {
    const token = readCookie(req)
    if (token) await logout(db, token)
    res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieAttrs(env, req)}; Max-Age=0`)
    res.json({ ok: true })
  })

  r.get('/me', requireSession(db), (req, res) => res.json({ user: { ...req.user, companyId: undefined } }))

  return r
}
