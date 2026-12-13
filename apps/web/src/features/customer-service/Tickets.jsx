import { useMemo, useState } from 'react'
import { Headset, Search, Inbox, Loader, CheckCircle2, Timer, MapPin, Truck, User, Clock, RotateCcw } from 'lucide-react'
import { updateTicket, addMessage } from '../../shared/server/live.js'
import { useShared } from '../../shared/hooks/useShared.js'
import Thread, { fmtWhen } from '../../shared/components/Thread.jsx'

const ST = { baru: ['crit', 'Baru'], diproses: ['warn', 'Diproses'], selesai: ['good', 'Selesai'] }
const PR = { tinggi: ['crit', 'Tinggi'], sedang: ['warn', 'Sedang'], rendah: ['gray', 'Rendah'] }
const PR_RANK = { tinggi: 0, sedang: 1, rendah: 2 }

// Section Layanan Pelanggan: semua laporan driver masuk ke sini. Dipakai akun Customer Service dan konsol dispatcher.
export default function Tickets({ staff, go }) {
  const tickets = useShared('tickets')
  const [filter, setFilter] = useState('open')
  const [pr, setPr] = useState('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(null)

  const rows = useMemo(() => tickets
    .filter((t) => (filter === 'all' ? true : filter === 'open' ? t.status !== 'selesai' : t.status === filter))
    .filter((t) => (pr === 'all' ? true : t.priority === pr))
    .filter((t) => `${t.id} ${t.driverName} ${t.vehicle} ${t.category} ${t.dest ?? ''} ${t.description ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === 'selesai') - (b.status === 'selesai') || PR_RANK[a.priority] - PR_RANK[b.priority] || b.ts - a.ts), [tickets, filter, pr, q])

  const cur = tickets.find((t) => t.id === sel) ?? rows[0] ?? null
  const count = (s) => tickets.filter((t) => t.status === s).length
  const replied = tickets.filter((t) => t.firstReplyTs)
  const avgResp = replied.length ? Math.round(replied.reduce((a, t) => a + (t.firstReplyTs - t.ts), 0) / replied.length / 60000) : null

  return (
    <>
      <div className="kpis">
        <div className="kpi"><div className="ic"><Inbox size={18} /></div><div><small>Baru</small><b>{count('baru')}</b><div className="sub">belum ditangani</div></div></div>
        <div className="kpi"><div className="ic"><Loader size={18} /></div><div><small>Diproses</small><b>{count('diproses')}</b><div className="sub">sedang ditangani</div></div></div>
        <div className="kpi"><div className="ic"><CheckCircle2 size={18} /></div><div><small>Selesai</small><b>{count('selesai')}</b><div className="sub">dari {tickets.length} tiket</div></div></div>
        <div className="kpi"><div className="ic"><Timer size={18} /></div><div><small>Respons pertama</small><b>{avgResp == null ? '—' : avgResp}{avgResp != null && <i> menit</i>}</b><div className="sub">rata-rata, tiket yang sudah dibalas</div></div></div>
      </div>

      <div className="tk-grid">
        <div className="card tk-list">
          <div className="ch"><Headset size={16} color="#64748B" /><div><div className="eyebrow">Layanan Pelanggan</div><div className="ttl">Laporan dari driver</div></div></div>
          <div className="tk-filters">
            <div className="seg flat" style={{ margin: 0 }}>
              {[['open', 'Terbuka'], ['baru', 'Baru'], ['diproses', 'Diproses'], ['selesai', 'Selesai'], ['all', 'Semua']].map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}
            </div>
            <select className="sel" value={pr} onChange={(e) => setPr(e.target.value)} aria-label="Prioritas">
              <option value="all">Semua prioritas</option><option value="tinggi">Tinggi</option><option value="sedang">Sedang</option><option value="rendah">Rendah</option>
            </select>
          </div>
          <label className="search" style={{ margin: '0 16px 10px' }}><Search size={14} /><input placeholder="Cari tiket, driver, kendaraan…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="tk-rows">
            {rows.map((t) => (
              <button key={t.id} className={`tk-row ${cur?.id === t.id ? 'on' : ''}`} onClick={() => setSel(t.id)}>
                <div className="r1"><span className="code">{t.id}</span><span className={`pill ${ST[t.status][0]}`}>{ST[t.status][1]}</span></div>
                <div className="r2"><b>{t.category}</b><span className={`pill ${PR[t.priority][0]}`}>{PR[t.priority][1]}</span></div>
                <div className="r3">{t.driverName} · {t.vehicle}{t.dest ? ` · ${t.dest}` : ''} · {fmtWhen(t.ts)}</div>
              </button>
            ))}
            {!rows.length && <div className="fine" style={{ padding: 16 }}>{tickets.length ? 'Tidak ada tiket yang cocok dengan filter.' : 'Belum ada laporan. Laporan yang dikirim driver akan muncul di sini.'}</div>}
          </div>
        </div>

        <div className="card tk-detail">
          {!cur ? <div className="fine" style={{ padding: 24 }}>Pilih tiket untuk melihat detail.</div> : (
            <>
              <div className="ch" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="eyebrow"><span className="code">{cur.id}</span> · dilaporkan {fmtWhen(cur.ts)}</div>
                  <div className="ttl" style={{ fontSize: 16 }}>{cur.category}</div>
                </div>
                <div className="right tk-actions">
                  <span className={`pill ${ST[cur.status][0]}`}>{ST[cur.status][1]}</span>
                </div>
              </div>
              <div className="pad">
                <div className="tk-meta">
                  <span><User size={13} /> {cur.driverName}</span>
                  <span><Truck size={13} /> {cur.vehicle}</span>
                  {cur.dest && <span><MapPin size={13} /> Stop {cur.stopIdx + 1} · {cur.dest}{cur.orderId ? ` · ${cur.orderId}` : ''}</span>}
                  <span><Clock size={13} /> Prioritas
                    <select className="sel mini" value={cur.priority} onChange={(e) => updateTicket(cur.id, { priority: e.target.value })}>
                      <option value="tinggi">Tinggi</option><option value="sedang">Sedang</option><option value="rendah">Rendah</option>
                    </select>
                  </span>
                </div>
                <div className="tk-btns">
                  {cur.status !== 'diproses' && cur.status !== 'selesai' && <button className="btn" onClick={() => updateTicket(cur.id, { status: 'diproses' })}><Loader size={13} /> Tandai diproses</button>}
                  {cur.status !== 'selesai' && <button className="btn primary" onClick={() => { updateTicket(cur.id, { status: 'selesai', closedTs: Date.now() }); addMessage(cur.id, { from: 'cs', name: staff.name, text: 'Laporan ini ditandai selesai.' }) }}><CheckCircle2 size={13} /> Tandai selesai</button>}
                  {cur.status === 'selesai' && <button className="btn" onClick={() => updateTicket(cur.id, { status: 'diproses', closedTs: undefined })}><RotateCcw size={13} /> Buka kembali</button>}
                  {go && <button className="btn" onClick={() => go('track')}><MapPin size={13} /> Lihat di Pelacakan</button>}
                </div>

                <div className="eyebrow" style={{ margin: '16px 0 8px' }}>Percakapan dengan driver</div>
                <Thread messages={[{ from: 'driver', name: cur.driverName, ts: cur.ts, text: cur.description || `Melaporkan: ${cur.category}` }, ...cur.messages]} viewer="cs" name={staff.name}
                  onSend={(m) => addMessage(cur.id, m)} placeholder="Balas ke driver…" disabled={cur.status === 'selesai'} />
                {cur.status === 'selesai' && <div className="fine">Tiket selesai. Buka kembali untuk membalas.</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
