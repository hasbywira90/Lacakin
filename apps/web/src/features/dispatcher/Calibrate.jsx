import { useMemo, useState } from 'react'
import { SlidersHorizontal, Check, Info } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { fmtRp } from '@lacakin/core/data'
import { costCalibration, thresholdCalibration, CAL, NOT_YET } from '@lacakin/core/pilot'

const pct = (x) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1).replace('.', ',')}%`)
const pct0 = (x) => `${Math.round(x * 100)}%`
const STATUS = { 'kurang-data': ['gray', 'data belum cukup'], sesuai: ['good', 'model sudah sesuai'], usul: ['warn', 'ada usulan'] }

// satu baris usulan: bukti (n, rasio) + tombol terapkan dua langkah
function Row({ title, g, need, detail, onApply }) {
  const [ask, setAsk] = useState(false)
  const [t, l] = STATUS[g.status]
  return (
    <div className="cb-row">
      <div className="cb-h"><b>{title}</b><span className={`pill ${t}`}>{l}</span></div>
      <div className="cb-ev">
        {g.n != null && <span><b className="mono">{g.n}</b> / {need} data nyata</span>}
        {g.status !== 'kurang-data' && g.ratio != null && <span>aktual vs model <b className="mono">{pct(g.ratio - 1)}</b></span>}
        {g.status !== 'kurang-data' && g.wape != null && <span>rata-rata meleset <b className="mono">{pct0(g.wape)}</b></span>}
      </div>
      {detail && <div className="cb-d">{detail}</div>}
      {g.status === 'usul' && onApply && (ask
        ? <div className="cb-act"><span>Terapkan usulan ini? Rencana dihitung ulang dan perubahan dicatat di jejak audit.</span><button className="btn primary" onClick={() => { onApply(); setAsk(false) }}><Check size={13} /> Ya, terapkan</button><button className="btn" onClick={() => setAsk(false)}>Batal</button></div>
        : <div className="cb-act"><button className="btn" onClick={() => setAsk(true)}>Terapkan usulan…</button></div>)}
    </div>
  )
}

export default function Calibrate() {
  const { decisions, vendors, assump, setAssump, updateVendor, quotes, threshold, setThreshold, addLog } = useApp()
  const cost = useMemo(() => costCalibration(decisions, { vendors, assumptions: assump }), [decisions, vendors, assump])
  const thr = useMemo(() => thresholdCalibration(quotes, threshold), [quotes, threshold])
  const own = cost.own
  return (
    <section className="card cb" aria-labelledby="cb-t">
      <div className="ch"><SlidersHorizontal size={16} color="#64748B" /><div><div className="eyebrow">Setelah pilot berjalan</div><div id="cb-t" className="ttl">Kalibrasi dari data nyata</div></div></div>
      <p className="cb-note">Kode membandingkan perkiraan model dengan data nyata yang tercatat selama pilot, lalu menghitung usulan. Data simulasi tidak dipakai. Usulan baru muncul bila datanya cukup dan selisihnya lebih dari ±{CAL.DEADBAND * 100}%. <b>Tidak ada yang berubah sampai Anda menerapkannya.</b></p>

      <Row title="Biaya armada sendiri" g={own} need={CAL.MIN_OWN}
        detail={own.status === 'usul' ? <>Usulan: tol + perawatan {fmtRp(assump.maintPerKm)} → <b>{fmtRp(own.proposal.maintPerKm)}</b>/km, sopir {fmtRp(assump.driverPerHour)} → <b>{fmtRp(own.proposal.driverPerHour)}</b>/jam, biaya tetap harian ikut disesuaikan. Harga solar tidak diubah; periksa dulu harga solar nyata di Asumsi biaya.</> : own.status === 'kurang-data' ? 'Butuh order armada sendiri dengan biaya aktual (tagihan) yang diisi di Mode Bayangan.' : null}
        onApply={() => { setAssump({ ...assump, ...own.proposal }); addLog(`Kalibrasi diterapkan: biaya armada sendiri ${pct(own.ratio - 1)} dari ${own.n} order nyata`) }} />

      {vendors.map((v) => {
        const g = cost.vendors[v.id]
        return <Row key={v.id} title={`Tarif ${v.name}`} g={g} need={CAL.MIN_VENDOR}
          detail={g.status === 'usul' ? <>Usulan tarif: dasar {fmtRp(v.base)} → <b>{fmtRp(g.proposal.base)}</b>, per km {fmtRp(v.perKm)} → <b>{fmtRp(g.proposal.perKm)}</b>, minimum {fmtRp(v.min)} → <b>{fmtRp(g.proposal.min)}</b>. Lebih baik lagi: minta tarif tertulis terbaru dari vendor.</> : null}
          onApply={() => { updateVendor(v.id, g.proposal); addLog(`Kalibrasi diterapkan: tarif ${v.name} ${pct(g.ratio - 1)} dari ${g.n} order nyata`) }} />
      })}

      <Row title="Ambang peringatan tarif naik" g={{ ...thr, ratio: null, wape: null }} need={CAL.MIN_CHANGES}
        detail={thr.status === 'kurang-data' ? 'Butuh tarif nyata di Buku tarif yang bisa dibandingkan dengan minimal 3 catatan sebelumnya dari vendor yang sama.'
          : <>Sekarang {pct0(threshold)}: {pct0(thr.flaggedNow)} tarif nyata ditandai. {thr.status === 'usul' && <>Usulan <b>{pct0(thr.proposal)}</b>: {pct0(thr.flaggedProposal)} ditandai, yaitu hanya kenaikan yang lebih besar dari 90% kenaikan biasa.</>}</>}
        onApply={() => { setThreshold(thr.proposal); addLog(`Kalibrasi diterapkan: ambang tarif ${pct0(threshold)} → ${pct0(thr.proposal)} dari ${thr.n} tarif nyata`) }} />

      <details className="cb-not">
        <summary><Info size={12} /> Belum bisa dikalibrasi</summary>
        <ul>{NOT_YET.map((x) => <li key={x.id}><b>{x.label}.</b> {x.why}</li>)}</ul>
      </details>
    </section>
  )
}
