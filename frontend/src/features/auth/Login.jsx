import { useState } from 'react'
import { KeyRound, ShieldCheck, ChevronDown, Scale, Radar, UserCheck } from 'lucide-react'
import { Logo } from '../../shared/components/ui.jsx'
import { COMPANIES } from '@lacakin/core/data.js'

// akun semua perusahaan demo; perusahaan ditentukan oleh akun yang dipakai masuk
const GROUPS = Object.entries(COMPANIES).map(([co, c]) => ({
  co, name: c.meta.name, region: c.meta.region,
  accounts: [
    { ...c.DISPATCHER, role: 'dispatcher', label: 'Dispatcher', sub: 'Konsol keputusan' },
    { ...c.CS_ACCOUNT, role: 'cs', label: 'Customer Service', sub: 'Tiket laporan driver' },
    ...c.DRIVERS.map((d) => ({ ...d, role: 'driver', label: d.name, sub: `Driver · ${d.vehicle}` })),
  ].map((a) => ({ ...a, co })),
}))
const ACCOUNTS = GROUPS.flatMap((g) => g.accounts)

const POINTS = [
  [Scale, 'Alokasi yang bisa diperiksa', 'Biaya, SLA, dan estimasi emisi per skenario, dihitung solver.'],
  [Radar, 'Pelacakan langsung', 'Posisi armada dan driver di peta, lengkap dengan CCTV di sekitar hub.'],
  [UserCheck, 'Manusia tetap memutuskan', 'Tidak ada dispatch otomatis; semua rencana menunggu persetujuan.'],
]

// Login demo: akun dan PIN ada di kode, bukan autentikasi yang aman.
export default function Login({ onLogin }) {
  const [user, setUser] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const a = ACCOUNTS.find((x) => x.id === user.trim().toLowerCase() && x.pin === pin)
    if (!a) { setErr('Nama pengguna atau PIN salah.'); return }
    onLogin({ role: a.role, id: a.id, co: a.co })
  }
  return (
    <div className="auth">
      <section className="auth-brand shell-surface">
        <div className="auth-logo"><Logo size={38} /><b>Lacakin</b></div>
        <div className="auth-pitch">
          <h1>Armada sendiri atau vendor? Putuskan dengan angka.</h1>
          <p>Konsol keputusan harian untuk dispatcher 3PL. Alokasi dihitung, dijelaskan, dan dipantau pelaksanaannya.</p>
          <ul>
            {POINTS.map(([Icon, t, d]) => (
              <li key={t}><span><Icon size={18} /></span><div><b>{t}</b><small>{d}</small></div></li>
            ))}
          </ul>
        </div>
        <div className="auth-foot">Prototipe · data simulasi · belum diuji di lapangan</div>
      </section>

      <section className="auth-form">
        <div className="auth-center">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-title"><h2>Masuk</h2><p>Gunakan akun dispatcher, customer service, atau driver.</p></div>
          <label>Nama pengguna
            <input value={user} onChange={(e) => { setUser(e.target.value); setErr('') }} autoCapitalize="none" autoComplete="username" autoFocus placeholder="mis. dispatcher" />
          </label>
          <label>PIN
            <input value={pin} onChange={(e) => { setPin(e.target.value); setErr('') }} type="password" inputMode="numeric" autoComplete="current-password" placeholder="4 digit" />
          </label>
          {err && <div className="auth-err" role="alert">{err}</div>}
          <button className="auth-btn" type="submit"><KeyRound size={16} /> Masuk</button>

          <details className="auth-demo">
            <summary>Akun demo <ChevronDown size={14} /></summary>
            <div className="auth-note"><ShieldCheck size={14} /><span><b>Hanya untuk demo, bukan autentikasi yang aman.</b> PIN tersimpan di kode aplikasi.</span></div>
            <div className="auth-accts">
              {GROUPS.map((g) => (
                <div className="auth-grp" key={g.co} role="group" aria-label={g.name}>
                  <div className="auth-co"><b>Perusahaan {g.co.toUpperCase()}</b><small>{g.name} · {g.region}</small></div>
                  {g.accounts.map((a) => (
                    <button type="button" key={a.id} onClick={() => { setUser(a.id); setPin(a.pin); setErr('') }}>
                      <span><b>{a.label}</b><small>{a.sub}</small></span>
                      <code>{a.id} · {a.pin}</code>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </details>
        </form>
        <p className="auth-hint">Dispatcher dan driver bisa masuk di tab berbeda pada browser yang sama.</p>
        </div>
      </section>
    </div>
  )
}
