import { useState } from 'react'
import { ClipboardList, Map, Activity, Bell, Moon, Sun, X, Check, ScanLine } from 'lucide-react'
import { fmtN, fmtJam } from '@lacakin/core/data.js'
import { fmtClock } from '@lacakin/core/tracking.js'
import { stepList } from '@lacakin/core/steps.js'
import Thread from '../../shared/components/Thread.jsx'

const TABS = [['tugas', 'Tugas', ClipboardList], ['rute', 'Rute', Map], ['metrik', 'Metrik', Activity], ['pesan', 'Pesan', Bell]]

// Pratinjau tampilan Aplikasi Driver untuk satu driver (hanya pantauan: pindai dilakukan driver di halamannya sendiri).
export default function DriverPreview({ d, onClose }) {
  const [tab, setTab] = useState('tugas')
  const [dark, setDark] = useState(false)
  const { driver, stops, online, u, scans, chat, risk, lateBy, km, hours, hubName } = d
  const cur = Math.min(online && u?.stopIdx != null ? u.stopIdx : 0, Math.max(stops.length - 1, 0))
  const stop = stops[cur]
  const doneN = stops.filter((_, i) => scans.some((x) => x.step === `Selesai bongkar stop ${i + 1}`)).length
  const steps = stepList(scans, cur, stops.length)
  const next = steps.findIndex((x) => !x.done)

  return (
    <div className="dp">
      <div className="dp-head">
        <span className="dp-who"><b>{driver.name}</b><small>{driver.vehicle}</small></span>
        <button className="iconbtn" onClick={() => setDark(!dark)} aria-label="Ganti tema pratinjau">{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
        <button className="iconbtn" onClick={onClose} aria-label="Tutup pratinjau"><X size={15} /></button>
      </div>

      <div className="dp-phone">
        <div className={`dp-screen ${dark ? 'dark' : ''}`}>
          <div className="dp-app shell-surface">
            <div><b>Lacakin Driver</b><small>{driver.name} · {driver.vehicle}</small></div>
            <span className={`dp-chip ${online ? 'on' : ''}`}>{online ? '● Terhubung' : 'Tidak aktif'}</span>
          </div>

          <div className="dp-body">
            {tab === 'tugas' && (!stop ? <div className="dp-card"><b>Tidak bertugas</b><p>Kendaraan ini belum dipakai pada rencana saat ini.</p></div> : (
              <>
                <div className="dp-card">
                  <small className="up">Tujuan</small>
                  <h3>{stop.order.dest}</h3>
                  <p>dari {hubName}</p>
                  <div className="dp-kv">
                    <div><small>Batas tiba</small><b>sebelum {fmtJam(stop.order.deadline)} WIB</b></div>
                    <div><small>Muatan</small><b>{fmtN(stop.order.kg)} kg</b></div>
                    <div><small>Perkiraan tiba</small><b>{fmtClock(stop.arrive)} WIB</b></div>
                    <div><small>Order</small><b>{stop.order.id}</b></div>
                  </div>
                  {lateBy > 0 && <div className="dp-warn">Kemungkinan terlambat sekitar {Math.round(lateBy)} menit. Dispatcher sudah diberi tahu.</div>}
                </div>
                <div className="dp-card">
                  <small className="up"><ScanLine size={11} style={{ verticalAlign: -1 }} /> Pindai status</small>
                  <div className="dp-steps">
                    {steps.map((x, i) => <div key={x.label} className={x.done ? 'done' : i === next ? 'next' : ''}>{x.done && <Check size={14} />}{x.label}</div>)}
                  </div>
                </div>
              </>
            ))}

            {tab === 'rute' && (
              <div className="dp-card">
                <small className="up">Urutan stop</small>
                {stops.map((st, i) => {
                  const done = scans.some((x) => x.step === `Selesai bongkar stop ${i + 1}`)
                  return (
                    <div key={st.order.id} className={`dp-stop ${done ? 'done' : i === cur ? 'now' : ''}`}>
                      <span>{done ? <Check size={12} /> : i + 1}</span>
                      <div><b>{st.order.dest}</b><small>Tiba {fmtClock(st.arrive)} · batas {fmtJam(st.order.deadline)} · {fmtN(st.order.kg)} kg</small></div>
                      {st.slack < 0 && <em>telat</em>}
                    </div>
                  )
                })}
                {!stops.length && <p>Tidak ada stop.</p>}
              </div>
            )}

            {tab === 'metrik' && (
              <div className="dp-tiles">
                <div><small>Stop selesai</small><b>{doneN}<i> / {stops.length}</i></b></div>
                <div><small>Jarak rute</small><b>{fmtN(km, 1)}<i> km</i></b></div>
                <div><small>Jam kerja</small><b>{fmtN(hours, 1)}<i> / 9 jam</i></b></div>
                <div><small>Risiko SLA</small><b>{Math.round(risk * 100)}<i>%</i></b></div>
                <div><small>Kecepatan</small><b>{online ? Math.round(u?.speed ?? 0) : '—'}<i> km/j</i></b></div>
                <div><small>Sumber lokasi</small><b style={{ fontSize: 13 }}>{online ? (u?.source === 'gps' ? 'GPS ponsel' : 'Simulasi') : '—'}</b></div>
              </div>
            )}

            {tab === 'pesan' && (
              <div className="dp-card"><small className="up">Pesan dengan dispatcher</small><Thread messages={chat} viewer="dispatcher" name="Dispatcher" readOnly /></div>
            )}
          </div>

          <nav className="dp-nav">
            {TABS.map(([k, l, Icon]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon size={18} />{l}</button>)}
          </nav>
        </div>
      </div>
    </div>
  )
}
