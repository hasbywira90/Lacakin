import { useMemo, useState } from 'react'
import { Eye, Send, MapPin, Users } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { HUBS } from '@lacakin/core/data'
import { K, legKm, buildTrack, trackAt, fmtClock } from '@lacakin/core/planning'
import { isFresh } from '@lacakin/core/store'
import { postChat } from '../../shared/server/live.js'
import { useShared } from '../../shared/hooks/useShared.js'
import { fmtWhen } from '../../shared/components/Thread.jsx'
import DriverPreview from './DriverPreview.jsx'
import TeamAccounts from './TeamAccounts.jsx'

const QUICK = ['Dok siap, silakan bongkar', 'Tahan di gerbang, dok belum siap', 'Hubungi dispatcher bila sempat', 'Rute dialihkan, ikuti navigasi terbaru', 'Terima kasih, laporan diterima']
const risk = (slackH) => 1 / (1 + Math.exp(3 * (slackH - 0.4))) // perkiraan: makin kecil margin jendela, makin tinggi risiko
const tone = (r) => (r >= 0.8 ? 'crit' : r >= 0.4 ? 'amber' : 'good')

// Tab Pengemudi: siapa yang aktif, apa yang dipindai, risiko SLA, pratinjau aplikasi driver, dan jalur pesan.
export default function Drivers() {
  const { plan, drivers } = useApp()
  const scansAll = useShared('scans')
  const chats = useShared('chats')
  const team = useShared('team')
  const [manage, setManage] = useState(false)
  const DRIVERS = useMemo(() => team.filter((m) => m.role === 'driver' && m.active).map((m) => ({ id: m.id, name: m.name, vehicle: m.vehicle ?? '—' })), [team])
  const [sel, setSel] = useState(null)
  const [text, setText] = useState('')
  const today = new Date().toDateString()

  const rows = useMemo(() => DRIVERS.map((driver) => {
    const route = plan?.routes.find((r) => r.id === driver.vehicle && r.seq.length) ?? null
    const tr = route ? buildTrack(route, {}, route.id) : null
    const stops = tr ? trackAt(tr, K.departH - 0.02).stops : []
    const km = route ? route.path.slice(1).reduce((a, p, i) => a + legKm(route.path[i], p), 0) : 0
    const hours = tr ? tr.actual.end - tr.actual.start : 0
    return { driver, route, stops, km, hours, hub: route ? HUBS.find((h) => h.id === route.hub)?.name : null }
  }), [plan, DRIVERS])

  const view = rows.map((r) => {
    const u = drivers?.[r.driver.id], online = isFresh(u)
    const scans = scansAll.filter((x) => x.driverId === r.driver.id && new Date(x.ts).toDateString() === today)
    const finished = online && (u.phase === 'return' || u.phase === 'done')
    const from = online && !finished ? Math.min(u.stopIdx ?? 0, r.stops.length) : 0
    const left = finished ? [] : r.stops.slice(from)
    const rk = left.length ? Math.max(...left.map((s) => risk(s.slack))) : 0
    const lateBy = left.length ? Math.max(0, -Math.min(...left.map((s) => s.slack))) * 60 : 0
    return { ...r, u, online, scans, risk: rk, lateBy, next: left[0], lastScan: scans[0], chat: chats[r.driver.id] ?? [], hubName: r.hub ?? '—' }
  })
  const onRoad = view.filter((v) => v.route).length
  const inApp = view.filter((v) => v.online).length
  const scanned = view.filter((v) => v.scans.length).length
  const cur = view.find((v) => v.driver.id === sel) ?? null

  const send = (msg) => {
    const v = msg.trim()
    if (!v || !cur) return
    postChat(cur.driver.id, { from: 'dispatcher', name: 'Dispatcher', text: v })
    setText('')
  }

  return (
    <>
      <div className="dr-top">
        <span><b>{inApp}</b> di aplikasi · <b>{onRoad}</b> di jalan · <b>{scanned}</b> sudah memindai</span>
        <button className={`btn ${manage ? 'primary' : ''}`} onClick={() => setManage(!manage)}><Users size={13} /> Kelola akun driver & CS</button>
      </div>

      {manage && <TeamAccounts onClose={() => setManage(false)} />}

      <div className={`dr-grid ${cur ? 'with' : ''}`}>
        <div className="card">
          <div className="ch"><div><div className="eyebrow">Daftar</div><div className="ttl">Pengemudi di jalan</div></div></div>
          <div className="gr h" style={{ gridTemplateColumns: 'minmax(150px,1.2fr) 100px minmax(150px,1.2fr) minmax(130px,1fr) 90px 120px' }}><span>Pengemudi</span><span>Aplikasi</span><span>Pindaian terakhir</span><span>Perkiraan tiba</span><span>Risiko SLA</span><span /></div>
          {!view.length && <p className="pad sm">Belum ada akun driver aktif. Tambahkan lewat <b>Kelola akun driver & CS</b>.</p>}
          {view.map((v) => (
            <div key={v.driver.id} className={`gr dr-row ${cur?.driver.id === v.driver.id ? 'on' : ''}`} style={{ gridTemplateColumns: 'minmax(150px,1.2fr) 100px minmax(150px,1.2fr) minmax(130px,1fr) 90px 120px' }}>
              <span><b>{v.driver.name}</b><div className="code sm">{v.driver.vehicle}</div></span>
              <span><span className={`pill ${v.online ? 'good' : 'gray'}`}>{v.online ? 'Aktif' : 'Tidak aktif'}</span></span>
              <span className="sm">{v.lastScan ? <><b style={{ color: 'var(--ink)', fontWeight: 500 }}>{v.lastScan.step}</b><div>{fmtWhen(v.lastScan.ts)}</div></> : '—'}</span>
              <span className="sm">{v.next ? <><b style={{ color: 'var(--ink)', fontWeight: 500 }}>{fmtClock(v.next.arrive)} WIB</b><div>{v.next.order.dest}</div></> : v.route ? 'Selesai' : 'Tidak bertugas'}</span>
              <span className={`mono ${tone(v.risk)}`}>{v.route ? `${Math.round(v.risk * 100)}%` : '—'}</span>
              <span style={{ textAlign: 'right' }}><button className="pv" onClick={() => setSel(cur?.driver.id === v.driver.id ? null : v.driver.id)}><Eye size={12} /> {cur?.driver.id === v.driver.id ? 'Ditampilkan' : 'Pratinjau'}</button></span>
            </div>
          ))}
          <p className="fine pad">Risiko SLA adalah perkiraan dari margin jendela waktu tiap stop yang tersisa (data simulasi). Pindaian diisi driver dari halaman Tugas Saya.</p>
        </div>

        {cur && (
          <div className="dr-side">
            <DriverPreview d={cur} onClose={() => setSel(null)} />
            <div className="dr-msg">
              <div className="dr-chips">{QUICK.map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}</div>
              <form onSubmit={(e) => { e.preventDefault(); send(text) }}>
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Pesan untuk ${cur.driver.name}…`} />
                <button className="send" type="submit" disabled={!text.trim()} aria-label="Kirim"><Send size={15} /></button>
              </form>
              <div className="fine" style={{ margin: 0 }}><MapPin size={11} style={{ verticalAlign: -1 }} /> Pesan muncul di halaman Tugas Saya milik {cur.driver.name.split(' ')[0]}.</div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
