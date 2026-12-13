import { useState } from 'react'
import { UserPlus, KeyRound, X, Copy, Check, Power, TriangleAlert } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { useShared } from '../../shared/hooks/useShared.js'
import { addMember, updateMember, resetMemberPassword } from '../../shared/server/live.js'
import { fmtWhen } from '../../shared/components/Thread.jsx'

const ROLE = { driver: 'Driver', cs: 'Customer Service' }
const EMPTY = { role: 'driver', name: '', username: '', vehicle: '', password: '' }

// Kata sandi yang dibuat server ditampilkan sekali saja; setelah ditutup tidak bisa dilihat lagi (hanya bisa diganti).
function Secret({ who, password, onDone }) {
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(password).then(() => setCopied(true)).catch(() => {})
  return (
    <div className="banner ta-secret" role="status">
      <KeyRound size={16} />
      <span>Kata sandi untuk <b>{who}</b>: <code>{password}</code><br /><small>Hanya ditampilkan sekali. Berikan langsung ke orangnya, jangan lewat grup chat.</small></span>
      <button className="btn" onClick={copy}>{copied ? <><Check size={13} /> Tersalin</> : <><Copy size={13} /> Salin</>}</button>
      <button className="btn" onClick={onDone}>Sudah dicatat</button>
    </div>
  )
}

// Akun driver dan Customer Service perusahaan ini. Akun dispatcher tidak tampil di sini (hanya lewat CLI admin).
export default function TeamAccounts({ onClose }) {
  const team = useShared('team')
  const { vehicles } = useApp()
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [secret, setSecret] = useState(null) // { who, password }
  const [confirm, setConfirm] = useState(null) // `${aksi}:${username}` menunggu konfirmasi
  const f = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErr(null) }
  const own = vehicles // armada sendiri (vendor punya daftar terpisah)

  const run = async (fn) => {
    setBusy(true); setErr(null)
    try { return await fn() } catch (x) { setErr(x.message); return null } finally { setBusy(false); setConfirm(null) }
  }
  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      const r = await addMember({ role: form.role, name: form.name.trim(), username: form.username.trim().toLowerCase(), vehicle: form.role === 'driver' ? form.vehicle || null : null, password: form.password || undefined })
      if (r.password) setSecret({ who: r.member.id, password: r.password })
      setForm(EMPTY)
    })
  }
  const reset = (m) => run(async () => { const r = await resetMemberPassword(m.id); if (r.password) setSecret({ who: m.id, password: r.password }) })
  const ask = (key, go) => (confirm === key ? go() : setConfirm(key))

  return (
    <section className="card ta">
      <div className="ch">
        <UserPlus size={16} color="#64748B" />
        <div><div className="eyebrow">Akun tim · hanya perusahaan ini</div><div className="ttl">Akun driver & Customer Service</div></div>
        <div className="right"><button className="iconbtn" onClick={onClose} aria-label="Tutup kelola akun"><X size={16} /></button></div>
      </div>

      {secret && <Secret {...secret} onDone={() => setSecret(null)} />}
      {err && <div className="banner ta-err" role="alert"><TriangleAlert size={16} /><span>{err}</span></div>}

      <form className="ta-form" onSubmit={submit}>
        <label>Jenis akun<select value={form.role} onChange={f('role')}><option value="driver">Driver</option><option value="cs">Customer Service</option></select></label>
        <label>Nama<input value={form.name} onChange={f('name')} required maxLength={80} placeholder="mis. Budi Santoso" /></label>
        <label>Nama pengguna<input value={form.username} onChange={f('username')} required pattern="[a-zA-Z0-9._\-]{3,40}" autoCapitalize="none" placeholder="mis. budi" title="3–40 huruf kecil, angka, titik, minus, garis bawah" /></label>
        {form.role === 'driver' && (
          <label>Kendaraan<select value={form.vehicle} onChange={f('vehicle')}><option value="">Belum ditugaskan</option>{own.map((v) => <option key={v.id} value={v.id}>{v.id}{v.type ? ` · ${v.type}` : ''}</option>)}</select></label>
        )}
        <label>Kata sandi<input value={form.password} onChange={f('password')} type="password" minLength={10} autoComplete="new-password" placeholder="kosongkan = dibuat acak" /></label>
        <button className="btn primary" type="submit" disabled={busy}><UserPlus size={14} /> Buat akun</button>
      </form>

      <div className="ta-list">
        <div className="ta-row h"><span>Nama</span><span>Jenis</span><span>Kendaraan</span><span>Status</span><span>Login terakhir</span><span /></div>
        {!team.length && <p className="pad sm">Belum ada akun driver atau Customer Service.</p>}
        {team.map((m) => (
          <div key={m.id} className={`ta-row ${m.active ? '' : 'off'}`}>
            <span><b>{m.name}</b><small className="code">{m.id}</small></span>
            <span>{ROLE[m.role]}</span>
            <span>{m.role === 'driver'
              ? <select className="sel mini" value={m.vehicle ?? ''} disabled={busy} aria-label={`Kendaraan ${m.name}`} onChange={(e) => run(() => updateMember(m.id, { vehicle: e.target.value || null }))}>
                  <option value="">Belum ditugaskan</option>
                  {[...new Set([...own.map((v) => v.id), ...(m.vehicle ? [m.vehicle] : [])])].map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              : '—'}</span>
            <span><span className={`pill ${m.active ? 'good' : 'gray'}`}>{m.active ? 'Aktif' : 'Nonaktif'}</span></span>
            <span className="sm">{m.lastLoginAt ? fmtWhen(m.lastLoginAt) : 'Belum pernah'}</span>
            <span className="ta-act">
              <button className="btn" disabled={busy || !m.active} onClick={() => ask(`reset:${m.id}`, () => reset(m))}>
                <KeyRound size={13} /> {confirm === `reset:${m.id}` ? 'Yakin ganti?' : 'Ganti kata sandi'}
              </button>
              <button className="btn" disabled={busy} onClick={() => ask(`active:${m.id}`, () => run(() => updateMember(m.id, { active: !m.active })))}>
                <Power size={13} /> {confirm === `active:${m.id}` ? 'Yakin?' : m.active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
            </span>
          </div>
        ))}
      </div>
      <p className="fine pad">Mengganti kata sandi atau menonaktifkan akun langsung mengeluarkan orang itu dari semua perangkatnya. Setiap perubahan tercatat di jejak keputusan. Akun dispatcher dibuat admin lewat <code>npm run admin</code>.</p>
    </section>
  )
}
