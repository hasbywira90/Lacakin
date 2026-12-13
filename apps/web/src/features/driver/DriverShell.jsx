import { Menu, ClipboardList, LogOut, Radio, ShieldCheck } from 'lucide-react'
import { Logo } from '../../shared/components/ui.jsx'
import MyTasks from './MyTasks.jsx'
import { useState } from 'react'

// Shell yang sama dengan konsol dispatcher, dengan satu halaman: Tugas Saya.
export default function DriverShell({ me, onLogout }) {
  const [st, setSt] = useState({ sharing: false, source: null })
  const online = st.sharing
  const [nav, setNav] = useState(false)
  return (
    <div className={`app ${nav ? 'nav-open' : ''}`}>
      <aside className="side shell-surface">
        <div className="brand"><Logo size={32} />Lacakin</div>
        <div className="sect">Konsol driver</div>
        <nav>
          <button className="nav active"><ClipboardList size={20} /><span><b>Tugas Saya</b><small>Stop · lokasi · laporan</small></span></button>
        </nav>
        <div className="foot">
          <div className="live-box">
            <div className="r"><span><Radio size={11} style={{ verticalAlign: -1 }} /> Lokasi</span><span style={{ color: online ? 'var(--shell-good)' : 'var(--shell-muted)' }}>● {online ? (st.source === 'gps' ? 'GPS ponsel' : 'Simulasi') : 'Tidak dibagikan'}</span></div>
            <div className="fallback"><ShieldCheck size={13} />Dispatcher menyetujui rencana</div>
          </div>
          <button className="demo" onClick={onLogout}><LogOut size={14} /> Keluar · {me.name}</button>
        </div>
      </aside>
      <div className="nav-scrim" onClick={() => setNav(false)} />
      <div className="col">
        <header className="top shell-surface">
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
