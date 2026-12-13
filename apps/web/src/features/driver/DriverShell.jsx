import { Menu, ClipboardList, Radio, ShieldCheck } from 'lucide-react'
import { Logo, UserRow } from '../../shared/components/ui.jsx'
import MyTasks from './MyTasks.jsx'
import { useState } from 'react'

// Shell yang sama dengan konsol dispatcher, dengan satu halaman: Tugas Saya.
export default function DriverShell({ me, onLogout }) {
  const [st, setSt] = useState({ sharing: false, source: null })
  const online = st.sharing
  const [nav, setNav] = useState(false)
  return (
    <div className={`app ${nav ? 'nav-open' : ''}`}>
      <aside className="side">
        <div className="brand"><Logo size={32} />Lacakin</div>
        <nav aria-label="Menu driver">
          <div className="sect">Konsol driver</div>
          <button className="nav active" title="Stop · lokasi · laporan" aria-current="page"><ClipboardList size={17} /><span>Tugas Saya</span></button>
        </nav>
        <div className="foot">
          <div className="live-box">
            <div className="r"><span><Radio size={13} /> Lokasi</span><span className={`st ${online ? 'ok' : ''}`}>{online ? (st.source === 'gps' ? 'GPS ponsel' : 'Simulasi') : 'Tidak dibagikan'}</span></div>
            <div className="fallback"><ShieldCheck size={13} />Dispatcher menyetujui rencana</div>
          </div>
          <UserRow name={me.name} role="Driver" onLogout={onLogout} />
        </div>
      </aside>
      <div className="nav-scrim" onClick={() => setNav(false)} />
      <div className="col">
        <header className="top">
          <button className="menu-btn" onClick={() => setNav(true)} aria-label="Buka menu"><Menu size={20} /></button>
          <div>
            <h1>Tugas Saya <span className="livepill">Driver</span></h1>
            <div className="sub">Stop hari ini, berbagi lokasi, dan laporan kendala untuk {me.vehicle ?? 'kendaraan yang belum ditugaskan'}</div>
          </div>
          <div className="grow" />
          <div className={`sys ${online ? '' : 'warn'}`}>{online ? 'Online' : 'Offline'}</div>
          <div className="auto"><b>{me.name}</b> <em>{me.vehicle ?? 'tanpa kendaraan'}</em></div>
        </header>
        <div className="page page-in"><MyTasks me={me} onStatus={setSt} /></div>
      </div>
    </div>
  )
}
