import { Moon, TrendingDown, TrendingUp, Info, Download } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { fmtJt, fmtN } from '@lacakin/core/data.js'
import { daySummary, ordersCsv, summaryCsv, dayStamp, download } from '@lacakin/core/dayEnd.js'

export default function DayEnd() {
  const S = useApp()
  const d = daySummary(S)
  if (!d) return null
  const hemat = d.diff >= 0
  const Icon = hemat ? TrendingDown : TrendingUp
  return (
    <section className="card dayend" aria-labelledby="dayend-t">
      <div className="ch"><Moon size={16} color="#64748B" /><div><div className="eyebrow">Penutup hari · simulasi</div><div id="dayend-t" className="ttl">Kesimpulan perjalanan hari ini</div></div></div>

      <div className={`de-verdict ${hemat ? 'good' : 'crit'}`}>
        <Icon size={20} aria-hidden="true" />
        <div>
          <b>{hemat ? 'Untung' : 'Rugi'} {fmtJt(Math.abs(d.diff))} dibanding rencana manual</b>
          <span>Skenario {d.label}: biaya realisasi {fmtJt(d.today.actual)} (rencana {fmtJt(d.today.plan)} + jam tambahan {fmtJt(d.today.extraCost)}). Manual: {fmtJt(d.base.actual)}. {d.today.late} order terlambat{d.today.late ? ` (${d.today.lateIds.slice(0, 4).join(', ')}${d.today.lateIds.length > 4 ? '…' : ''})` : ''}.</span>
        </div>
      </div>

      <div className="de-table" role="table" aria-label="Perbandingan skenario">
        <div role="row" className="h"><span role="columnheader">Skenario</span><span role="columnheader">Biaya realisasi</span><span role="columnheader">Emisi (kg CO₂e)</span><span role="columnheader">Terlambat</span></div>
        {d.alts.map((a) => (
          <div role="row" key={a.key} className={`${a.current ? 'me' : ''} ${a.key === d.best.key ? 'best' : ''}`}>
            <span role="cell">{a.label}{(a.current || a.key === d.best.key) && <em>{[a.current && 'dipakai hari ini', a.key === d.best.key && 'terbaik'].filter(Boolean).join(' · ')}</em>}</span>
            <span role="cell" className="mono">{fmtJt(a.actual)}</span><span role="cell" className="mono">{fmtN(a.co2)}</span><span role="cell" className="mono">{a.late}</span>
          </div>
        ))}
      </div>

      <div className="de-next">
        <b>Usulan awal untuk besok: skenario {d.best.label}</b>
        <p>{d.bestIsToday
          ? `Skenario hari ini sudah yang termurah di antara tiga skenario (${fmtJt(d.best.actual)}).`
          : `Skenario ini ${fmtJt(d.today.actual - d.best.actual)} lebih murah daripada ${d.label} jika kondisinya sama dengan hari ini.`}
          {' '}Ini bukan keputusan. Besok pagi solver dihitung ulang dengan cuaca, kemacetan CCTV, dan armada yang tersedia, lalu dispatcher yang menyetujui.</p>
      </div>
      <div className="de-export">
        <button className="btn" onClick={() => download(`order-${dayStamp()}.csv`, ordersCsv(S, d))}><Download size={14} /> Unduh CSV per order ({S.plan.rows.length})</button>
        <button className="btn" onClick={() => download(`ringkasan-${dayStamp()}.csv`, summaryCsv(d, dayStamp()))}><Download size={14} /> Unduh CSV ringkasan</button>
      </div>
      <p className="fine"><Info size={10} style={{ verticalAlign: -1 }} /> Pendapatan per order belum ada di data, jadi "untung/rugi" berarti selisih biaya terhadap rencana manual, bukan margin. Realisasi disimulasikan dari kecepatan kendaraan yang sama dengan peta Pelacakan Armada.</p>
    </section>
  )
}
