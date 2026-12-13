import { Menu, Headset, ShieldCheck } from 'lucide-react'
import { Logo, UserRow } from '../../shared/components/ui.jsx'
import Tickets from './Tickets.jsx'
import { useState } from 'react'
import { useShared } from '../../shared/hooks/useShared.js'

// Shell akun Customer Service: satu halaman, Layanan Pelanggan.
export default function CsShell({ me, onLogout }) {
  const [nav, setNav] = useState(false)
  const tickets = useShared('tickets')
  const open = tickets.filter((t) => t.status !== 'selesai').length
  const urgent = tickets.filter((t) => t.status !== 'selesai' && t.priority === 'tinggi').length
  return (
    <div className={`app ${nav ? 'nav-open' : ''}`}>
      <aside className="side">
        <div className="brand"><Logo size={32} />Lacakin</div>
        <nav aria-label="Menu layanan pelanggan">
          <div className="sect">Layanan pelanggan</div>
          <button className="nav active" title="Laporan driver · balasan" aria-current="page"><Headset size={17} /><span>Tiket Laporan</span>{open > 0 && <i className="nbadge">{open}</i>}</button>
        </nav>
        <div className="foot">
          <div className="live-box">
            <div className="r"><span>Tiket terbuka</span><span className={`st ${open ? 'warn' : 'ok'}`}>{open}</span></div>
            <div className="fallback"><ShieldCheck size={13} />{urgent ? `${urgent} prioritas tinggi` : 'Tidak ada yang mendesak'}</div>
          </div>
          <UserRow name={me.name} role="Layanan pelanggan" onLogout={onLogout} />
        </div>
      </aside>
      <div className="nav-scrim" onClick={() => setNav(false)} />
      <div className="col">
        <header className="top">
          <button className="menu-btn" onClick={() => setNav(true)} aria-label="Buka menu"><Menu size={20} /></button>
          <div>
            <h1>Tiket Laporan <span className="livepill">Layanan pelanggan</span></h1>
            <div className="sub">Semua laporan driver masuk ke sini: tinjau, balas, dan tutup</div>
          </div>
          <div className="grow" />
          <div className="auto"><b>{me.name}</b></div>
        </header>
        <div className="page page-in"><Tickets staff={me} /></div>
      </div>
    </div>
  )
}
