import { useMemo, useState } from 'react'
import { PiggyBank, Download, ShieldAlert, ChevronRight, Trash2 } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp } from '@lacakin/core/data'
import { buckets, summarize, savingsCsv } from '@lacakin/core/pricing'
import { dayStamp, download } from '@lacakin/core/pilot'

const label = (k, kind) => kind === 'month' ? new Date(k + '-01T00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : 'Minggu ' + new Date(k + 'T00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
const signed = (n) => `${n >= 0 ? '' : '−'}${fmtJt(Math.abs(n))}`

export default function SavingsReport() {
  const { decisions, vendors, makeSampleHistory, clearDecisions, plan, shadow } = useApp()
  const [kind, setKind] = useState('week')
  const [sel, setSel] = useState(null)
  const nameOf = (id) => vendors.find((v) => v.id === id)?.name.replace(/^Vendor /, '') ?? id ?? '—'
  const rows = useMemo(() => buckets(decisions, kind), [decisions, kind])
  const all = useMemo(() => summarize(decisions), [decisions])
  const open = rows.find((b) => b.key === sel) ?? null
  const sim = all.simulated || decisions.some((d) => d.simulated)

  return (
    <FoldCard id="savings" className="savings" icon={PiggyBank} eyebrow={`Bukti nilai · ${shadow ? 'mode bayangan' : 'mode langsung'}`} title="Laporan penghematan"
      meta={<>{sim && <span className="pill gray">SIMULASI</span>} {decisions.length ? `${all.compared} order dibandingkan · ${signed(all.saving)}` : 'Belum ada catatan'}</>}
      actions={<button className="btn" disabled={!decisions.length} onClick={() => download(`penghematan-${dayStamp()}.csv`, savingsCsv(decisions, nameOf))}><Download size={14} /> Unduh CSV</button>}>
      {sim && <div className="banner sv-b"><ShieldAlert size={16} /><span><b>Data simulasi.</b> Bukan hasil lapangan; jangan dikutip sebagai penghematan nyata.</span></div>}
      <HowTo className="sv-how">Penghematan = biaya patokan (keputusan nyata dispatcher) dikurangi biaya rekomendasi, <b>hanya untuk order yang kedua nilainya tercatat</b>. Order tanpa patokan tidak dihitung. Patokan masuk dari tab Mode Bayangan.</HowTo>

      {!decisions.length && (
        <div className="sv-empty">Belum ada catatan. Setujui rencana atau unggah keputusan nyata di Mode Bayangan.
          <div><button className="btn" onClick={makeSampleHistory} disabled={!plan}>Buat riwayat contoh 4 minggu (simulasi)</button></div></div>
      )}

      {decisions.length > 0 && <>
        <dl className="sv-kpi">
          <div><dt>Order dibandingkan</dt><dd>{all.compared}</dd></div>
          <div><dt>Selisih biaya total</dt><dd className={all.saving >= 0 ? 'good' : 'crit'}>{signed(all.saving)}</dd><small>{all.saving >= 0 ? 'rekomendasi lebih hemat' : 'patokan lebih hemat'}</small></div>
          <div><dt>Tanpa patokan</dt><dd>{all.noBaseline}</dd><small>tidak dihitung</small></div>
          <div><dt>Rekomendasi disetujui</dt><dd>{all.approvedPct == null ? '—' : `${Math.round(all.approvedPct * 100)}%`}</dd></div>
        </dl>
        <div className="seg sv-seg">{[['week', 'Mingguan'], ['month', 'Bulanan']].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setSel(null) }}>{l}</button>)}</div>
        <div className="sv-table" role="table" aria-label="Penghematan per periode">
          <div className="sv-r h" role="row"><span role="columnheader">Periode</span><span role="columnheader">Dibandingkan</span><span role="columnheader">Selisih biaya</span><span role="columnheader">Tanpa patokan</span><span role="columnheader">Disetujui</span></div>
          {rows.map((b) => (
            <button className={`sv-r ${sel === b.key ? 'on' : ''}`} role="row" key={b.key} onClick={() => setSel(sel === b.key ? null : b.key)} aria-expanded={sel === b.key}>
              <span role="cell"><ChevronRight size={12} className="chev" /> {label(b.key, kind)}</span><span role="cell" className="mono">{b.compared}</span>
              <span role="cell" className={`mono ${b.saving >= 0 ? 'good' : 'crit'}`}>{b.compared ? signed(b.saving) : '—'}</span><span role="cell" className="mono">{b.noBaseline}</span><span role="cell" className="mono">{b.approvedPct == null ? '—' : `${Math.round(b.approvedPct * 100)}%`}</span>
            </button>
          ))}
        </div>
        {open && (
          <div className="sv-detail">
            <b>Rincian {label(open.key, kind)}</b>
            <p className="sv-note">Selisih terbesar dulu. Tiap baris menunjukkan order, skenario asal, dan kedua keputusan.</p>
            <div className="sv-table" role="table" aria-label="Rincian order">
              <div className="sv-d h" role="row"><span role="columnheader">Order · tanggal</span><span role="columnheader">Skenario · rekomendasi</span><span role="columnheader">Patokan</span><span role="columnheader">Selisih</span></div>
              {[...open.records].map((r) => ({ ...r, diff: r.baselineCostIdr == null ? null : r.baselineCostIdr - r.recommendedCostIdr })).sort((a, b) => Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0)).slice(0, 25).map((r) => (
                <div className="sv-d" role="row" key={r.id}>
                  <span role="cell"><b>{r.orderId}</b><small>{r.day} · {r.dest}</small></span>
                  <span role="cell">{r.recommendedScenario} → {nameOf(r.recommendedResource)}<small>{fmtRp(r.recommendedCostIdr)} · {r.approved ? 'disetujui' : 'belum disetujui'} · {r.mode === 'shadow' ? 'bayangan' : 'langsung'}</small></span>
                  <span role="cell">{r.baselineDecision ? nameOf(r.baselineDecision) : <em>tanpa patokan</em>}{r.baselineCostIdr != null && <small>{fmtRp(r.baselineCostIdr)}</small>}</span>
                  <span role="cell" className={`mono ${r.diff == null ? '' : r.diff >= 0 ? 'good' : 'crit'}`}>{r.diff == null ? '—' : `${r.diff >= 0 ? '+' : '−'}${fmtRp(Math.abs(r.diff))}`}</span>
                </div>
              ))}
              {open.records.length > 25 && <div className="sv-empty">Menampilkan 25 teratas; unduh CSV untuk semuanya.</div>}
            </div>
          </div>
        )}
        <div className="sv-foot">
          <button className="btn" onClick={makeSampleHistory} disabled={!plan}>Tambah riwayat contoh (simulasi)</button>
          <button className="btn" onClick={clearDecisions}><Trash2 size={13} /> Hapus riwayat simulasi</button>
        </div>
      </>}
    </FoldCard>
  )
}
