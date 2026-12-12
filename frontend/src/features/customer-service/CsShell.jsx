import { Menu, Headset, LogOut, ShieldCheck } from 'lucide-react'
import { Logo } from '../../shared/components/ui.jsx'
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
      <aside className="side shell-surface">
        <div className="brand"><Logo size={32} />Lacakin</div>
        <div className="sect">Layanan pelanggan</div>
        <nav>
          <button className="nav active"><Headset size={20} /><span><b>Tiket Laporan</b><small>Laporan driver · balasan</small></span>{open > 0 && <i className="nbadge">{open}</i>}</button>
        </nav>
        <div className="foot">
          <div className="live-box">
            <div className="r"><span>Tiket terbuka</span><span style={{ color: open ? 'var(--shell-warn)' : 'var(--shell-good)' }}>● {open}</span></div>
            <div className="fallback"><ShieldCheck size={13} />{urgent ? `${urgent} prioritas tinggi` : 'Tidak ada yang mendesak'}</div>
          </div>
          <button className="demo" onClick={onLogout}><LogOut size={14} /> Keluar · {me.name}</button>
        </div>
      </aside>
      <div className="nav-scrim" onClick={() => setNav(false)} />
      <div className="col">
        <header className="top shell-surface">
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
