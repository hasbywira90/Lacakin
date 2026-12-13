import { ScrollText, Download } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { auditCsv, dayStamp, download } from '@lacakin/core/pilot'

export default function AuditTrail() {
  const { log } = useApp()
  return (
    <FoldCard id="audit" className="audit" icon={ScrollText} eyebrow="Audit · hanya bisa ditambah" title="Jejak keputusan" meta={`${log.length} catatan`}
      actions={<button className="btn" disabled={!log.length} onClick={() => download(`jejak-keputusan-${dayStamp()}.csv`, auditCsv(log))}><Download size={14} /> Unduh CSV</button>}>
      <HowTo label="Tentang jejak ini" className="au-how">Siapa menyetujui apa, di skenario mana, dan alasannya. Tersimpan di server per perusahaan dan hanya bisa ditambah, tidak bisa diubah atau dihapus (tampil 500 catatan terakhir). Bila AI keliru, di sini terlihat siapa yang memutuskan.</HowTo>
      <div className="au-table" role="table" aria-label="Jejak keputusan">
        <div className="au-row h" role="row"><span role="columnheader">Waktu</span><span role="columnheader">Oleh · skenario</span><span role="columnheader">Keputusan</span></div>
        {log.slice(0, 30).map((l, i) => (
          <div className="au-row" role="row" key={i}>
            <span role="cell" className="mono">{l.ts ? new Date(l.ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) + ' ' : ''}{l.t}</span>
            <span role="cell">{l.who ?? '—'}<small>{l.scenario ?? ''}</small></span>
            <span role="cell">{l.text}{l.reason && <small className="rs">Alasan: {l.reason}</small>}</span>
          </div>
        ))}
        {!log.length && <div className="au-row"><span /><span /><span className="sm">Belum ada keputusan tercatat.</span></div>}
      </div>
    </FoldCard>
  )
}
