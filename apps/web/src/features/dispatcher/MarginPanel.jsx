import { Calculator } from 'lucide-react'
import { useApp, FoldCard } from '../../shared/components/ui.jsx'
import { fmtRp } from '@lacakin/core/data'
import { fmtPct } from '../../shared/utils/util.js'

export default function MarginPanel() {
  const { plan, margins, marginSum: s, fillSampleTariffs, clearTariffs, tariffs, go } = useApp()
  if (!plan) return null
  const neg = plan.rows.filter((r) => margins[r.order.id]?.state === 'negative').sort((a, b) => margins[a.order.id].margin - margins[b.order.id].margin)
  return (
    <FoldCard id="margin" className="margin" icon={Calculator} eyebrow="Margin = tarif klien − biaya" title="Margin per order" defaultOpen={s.negative > 0}
      meta={<>{tariffs.simulated && <span className="pill gray">SIMULASI</span>} {s.known ? `${s.known} dari ${s.total} order bertarif${s.negative ? ` · ${s.negative} negatif` : ''}` : 'Tarif klien belum diisi'}</>}>
      <dl className="mg-sum">
        <div><dt>Order dengan tarif klien</dt><dd>{s.known}<small> dari {s.total}</small></dd></div>
        <div className={s.negative ? 'bad' : ''}><dt>Margin negatif</dt><dd>{s.known ? s.negative : '—'}</dd></div>
        <div><dt>Total margin</dt><dd>{s.known ? fmtRp(s.margin) : '—'}</dd></div>
        <div><dt>Margin terhadap tarif</dt><dd>{s.marginPct == null ? '—' : fmtPct(s.marginPct * 100).replace('+', '')}</dd></div>
      </dl>
      {s.unknown > 0 && <p className="mg-note">{s.unknown} order belum punya tarif klien, jadi tidak dihitung (tidak ditebak). Isi lewat kolom <span className="mono">tarif_klien</span> saat impor order, atau di kolom Margin pada Pusat Keputusan.</p>}
      <div className="mg-act">
        <button className="btn" onClick={fillSampleTariffs}>Isi tarif klien contoh (simulasi)</button>
        {s.known > 0 && <button className="btn" onClick={clearTariffs}>Kosongkan tarif klien</button>}
        <button className="btn" onClick={() => go('command')}>Lihat kolom Margin</button>
      </div>
      {neg.length > 0 && (
        <div className="mg-neg" role="group" aria-label="Order margin negatif">
          <b>Margin negatif ({neg.length})</b>
          {neg.slice(0, 6).map((r) => { const m = margins[r.order.id]; return <span key={r.order.id} className="mg-chip"><span className="mono">{r.order.id}</span> {fmtRp(m.margin)}</span> })}
          {neg.length > 6 && <span className="sm">dan {neg.length - 6} lainnya</span>}
        </div>
      )}
      <p className="mg-note">Biaya armada sendiri memakai asumsi di <button className="linkbtn" onClick={() => go('settings')}>Pengaturan</button>.</p>
    </FoldCard>
  )
}
