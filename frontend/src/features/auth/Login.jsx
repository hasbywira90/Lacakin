import { useState } from 'react'
import { KeyRound, ShieldCheck, ChevronDown, Scale, Radar, UserCheck } from 'lucide-react'
import { Logo } from '../../shared/components/ui.jsx'
import { COMPANIES } from '@lacakin/core/data.js'
import { login as serverLogin } from '../../shared/server/api.js'

// akun demo driver dan CS (PIN di kode) per perusahaan; dispatcher memakai akun di server
const GROUPS = Object.entries(COMPANIES).map(([co, c]) => ({
  co, name: c.meta.name, region: c.meta.region,
  accounts: [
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

// Dispatcher: akun di server (kata sandi). Driver dan CS: akun demo dengan PIN di kode (bukan autentikasi yang aman)
// sampai data mereka pindah ke server.
export default function Login({ onLogin, onServerLogin }) {
  const [user, setUser] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const id = user.trim().toLowerCase()
    const demo = ACCOUNTS.find((x) => x.id === id)
    if (demo) { if (demo.pin === pin) onLogin({ role: demo.role, id: demo.id, co: demo.co }); else setErr('Nama pengguna atau PIN salah.'); return }
    setBusy(true)
    try { onServerLogin(await serverLogin(id, pin)) } catch (x) {
      setErr(x.status === 401 ? 'Nama pengguna atau kata sandi salah.' : x.status === 429 ? x.message : x.status ? `Server: ${x.message}` : 'Server tidak bisa dihubungi.')
    } finally { setBusy(false) }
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
          <div className="auth-title"><h2>Masuk</h2><p>Dispatcher: akun dari admin. Driver dan CS: akun demo.</p></div>
          <label>Nama pengguna
            <input value={user} onChange={(e) => { setUser(e.target.value); setErr('') }} autoCapitalize="none" autoComplete="username" autoFocus placeholder="mis. dispatcher" />
          </label>
          <label>Kata sandi atau PIN
            <input value={pin} onChange={(e) => { setPin(e.target.value); setErr('') }} type="password" autoComplete="current-password" placeholder="kata sandi (dispatcher) atau PIN (driver, CS)" />
          </label>
          {err && <div className="auth-err" role="alert">{err}</div>}
          <button className="auth-btn" type="submit" disabled={busy}><KeyRound size={16} /> {busy ? 'Memeriksa…' : 'Masuk'}</button>

          <details className="auth-demo">
            <summary>Akun demo driver dan CS <ChevronDown size={14} /></summary>
            <div className="auth-note"><ShieldCheck size={14} /><span><b>Hanya untuk demo, bukan autentikasi yang aman.</b> PIN tersimpan di kode aplikasi. Akun dispatcher dibuat admin di server.</span></div>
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
