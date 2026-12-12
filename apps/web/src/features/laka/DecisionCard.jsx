import { X } from 'lucide-react'

// Kartu keputusan: satu komponen untuk Pusat Keputusan dan LAKA. Tingkat ditandai dengan label teks dan ikon di judul,
// bukan garis aksen di sisi; nilai ditata sebagai baris label-nilai, bukan kotak bersarang.
export default function DecisionCard({ c, onDismiss }) {
  const crit = c.sev === 'crit'
  return (
    <article className={`dcard ${crit ? 'crit' : ''}`}>
      <header>
        <span className="dlabel">{crit ? 'Kritis' : 'Perlu keputusan'}</span>
        {onDismiss && <button className="dx" onClick={onDismiss} aria-label={`Tunda: ${c.title}`}><X size={14} /></button>}
      </header>
      <h3><c.icon size={16} aria-hidden="true" />{c.title}</h3>
      <p className="dsub">{c.sub}</p>
      <dl>{c.kv.map(([k, v, cls]) => <div key={k}><dt>{k}</dt><dd className={cls}>{v}</dd></div>)}</dl>
      <div className="dacts">
        <button className="btn primary" onClick={c.onCta}>{c.cta}</button>
        {c.cta2 && <button className="btn" onClick={c.on2}>{c.cta2}</button>}
      </div>
      <p className="dtag">{c.tag}</p>
    </article>
  )
}
