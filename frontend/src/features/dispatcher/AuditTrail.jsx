import { ScrollText, Download } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { auditCsv } from '@lacakin/core/shadow.js'
import { dayStamp, download } from '@lacakin/core/dayEnd.js'

export default function AuditTrail() {
  const { log } = useApp()
  return (
    <section className="card audit" aria-labelledby="audit-t">
      <div className="ch"><ScrollText size={16} color="#64748B" /><div><div className="eyebrow">Audit</div><div id="audit-t" className="ttl">Jejak keputusan</div></div>
        <button className="btn right" disabled={!log.length} onClick={() => download(`jejak-keputusan-${dayStamp()}.csv`, auditCsv(log))}><Download size={14} /> Unduh CSV</button></div>
      <p className="au-note">Siapa menyetujui apa, di skenario mana, dan alasannya. Tersimpan di server per perusahaan dan hanya bisa ditambah, tidak bisa diubah atau dihapus (tampil 500 catatan terakhir). Bila AI keliru, di sini terlihat siapa yang memutuskan.</p>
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
    </section>
  )
}
