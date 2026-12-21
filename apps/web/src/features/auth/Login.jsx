import { useState } from 'react'
import { KeyRound, Scale, Radar, UserCheck } from 'lucide-react'
import { Logo } from '../../shared/components/ui.jsx'
import { login as serverLogin } from '../../shared/server/api.js'

const POINTS = [
  [Scale, 'Alokasi yang bisa diperiksa', 'Biaya, SLA, dan estimasi emisi per skenario, dihitung solver.'],
  [Radar, 'Pelacakan langsung', 'Posisi armada dan driver di peta, lengkap dengan CCTV di sekitar hub.'],
  [UserCheck, 'Manusia tetap memutuskan', 'Tidak ada dispatch otomatis; semua rencana menunggu persetujuan.'],
]

// Semua role (dispatcher, driver, Customer Service) masuk dengan akun di server: nama pengguna dan kata sandi.
// Akun dispatcher dibuat admin (CLI); akun driver dan CS dibuat dispatcher di halaman Pengemudi.
export default function Login({ onServerLogin }) {
  const [user, setUser] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try { onServerLogin(await serverLogin(user.trim().toLowerCase(), pw)) } catch (x) {
      setErr(x.status === 401 ? 'Nama pengguna atau kata sandi salah.' : x.status === 429 ? x.message : x.status ? `Server: ${x.message}` : 'Server tidak bisa dihubungi.')
    } finally { setBusy(false) }
  }
  return (
    <div className="auth">
      <section className="auth-brand">
        <div className="auth-logo"><Logo size={36} /><b>Lacakin</b></div>
        <div className="auth-pitch">
          <span className="auth-eyebrow">Konsol dispatcher 3PL</span>
          <h1>Armada sendiri atau vendor? <em>Putuskan dengan angka.</em></h1>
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
          <div className="auth-title"><h2>Masuk</h2><p>Dispatcher, driver, dan Customer Service memakai akun dari perusahaan.</p></div>
          <label>Nama pengguna
            <input value={user} onChange={(e) => { setUser(e.target.value); setErr('') }} autoCapitalize="none" autoComplete="username" autoFocus placeholder="mis. dispatcher" />
          </label>
          <label>Kata sandi
            <input value={pw} onChange={(e) => { setPw(e.target.value); setErr('') }} type="password" autoComplete="current-password" />
          </label>
          {err && <div className="auth-err" role="alert">{err}</div>}
          <button className="auth-btn" type="submit" disabled={busy}><KeyRound size={16} /> {busy ? 'Memeriksa…' : 'Masuk'}</button>

        </form>
        <p className="auth-hint">Belum punya akun atau lupa kata sandi? Driver dan CS: minta ke dispatcher. Dispatcher: minta ke admin.</p>
        </div>
      </section>
    </div>
  )
}
