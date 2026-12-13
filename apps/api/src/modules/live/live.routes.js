// /api/live: data lapangan untuk semua role (disaring di live.service.js) dan aliran perubahan waktu nyata (SSE).
import { Router } from 'express'
import { json, small } from '../../middleware/body.js'
import { companyOf, handle, httpError } from '../../lib/http.js'
import { readCookie, sessionUser } from '../auth/auth.service.js'
import { subscribe } from './live.bus.js'
import * as live from './live.service.js'

const HEARTBEAT_MS = 25000     // komentar kosong agar proxy tidak memutus koneksi; sekalian memeriksa sesi
const MAX_STREAMS_PER_USER = 5 // tab atau perangkat sekaligus

const streams = new Map() // userId -> jumlah koneksi terbuka

export function liveRoutes(db) {
  const r = Router()

  // semua bagian sekaligus (?only=tickets untuk satu bagian)
  r.get('/', handle((req) => live.liveState(db, companyOf(req), req.user, req.query.only ? String(req.query.only) : null)))

  // aliran SSE: hanya nama bagian yang berubah dikirim; klien mengambil ulang bagian itu lewat GET /api/live?only=
  r.get('/stream', async (req, res) => {
    const user = req.user, co = companyOf(req)
    if ((streams.get(user.id) ?? 0) >= MAX_STREAMS_PER_USER) throw httpError(429, 'Terlalu banyak koneksi terbuka untuk akun ini')
    streams.set(user.id, (streams.get(user.id) ?? 0) + 1)
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.write('retry: 3000\n\n')
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    send('ready', { at: Date.now() })
    const off = subscribe(co, (change) => { if (live.relevant(change, user)) send('change', { name: change.name }) })
    const token = readCookie(req)
    const beat = setInterval(async () => {
      // sesi dicabut (keluar, kata sandi diganti, akun dinonaktifkan) -> aliran ditutup
      const still = await sessionUser(db, token).catch(() => null)
      if (!still) { send('logout', {}); res.end(); return }
      res.write(': ping\n\n')
    }, HEARTBEAT_MS)
    req.on('close', () => {
      clearInterval(beat); off()
      const n = (streams.get(user.id) ?? 1) - 1
      if (n > 0) streams.set(user.id, n); else streams.delete(user.id)
    })
  })

  r.put('/plan', json, handle((req) => live.setPlan(db, companyOf(req), req.user, req.body?.plan)))
  r.put('/status', small, handle((req) => live.postStatus(db, companyOf(req), req.user, req.body)))
  r.delete('/status', handle((req) => live.clearStatus(db, companyOf(req), req.user)))
  r.post('/scans', small, handle((req) => live.postScan(db, companyOf(req), req.user, req.body)))
  r.post('/chats/:driver', small, handle((req) => live.postChat(db, companyOf(req), req.user, req.params.driver, req.body)))
  r.post('/tickets', small, handle((req) => live.createTicket(db, companyOf(req), req.user, req.body)))
  r.patch('/tickets/:id', small, handle((req) => live.updateTicket(db, companyOf(req), req.user, req.params.id, req.body)))
  r.post('/tickets/:id/messages', small, handle((req) => live.addTicketMessage(db, companyOf(req), req.user, req.params.id, req.body)))
  r.put('/ack', small, handle((req) => live.setAck(db, companyOf(req), req.user, req.body?.rev)))

  return r
}
