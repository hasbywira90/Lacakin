import { useMemo, useRef, useState } from 'react'
import { ShieldCheck, Upload, Trash2, TriangleAlert } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { COMPONENT_LABEL, MIN_DELIVERIES, REPLY_FAST_MIN, STABILITY_CV_ZERO, eventCounts, EVENT_COLUMNS } from '@lacakin/core/pricing'
import { PRESETS } from '@lacakin/core/planning'
import { templateSpecs } from '@lacakin/core/ingest'
import { TemplateButtons, UploadNote, useTableUpload } from '../../shared/components/TableFile.jsx'
import { TABLE_ACCEPT } from '../../shared/utils/sheet.js'

export default function VendorScore() {
  const { vendors, vendorScores, vendorEvents, importVendorEvents, clearSimEvents } = useApp()
  const file = useRef(null)
  const [res, setRes] = useState(null)
  const counts = eventCounts(vendorEvents)
  const sim = Object.values(vendorScores).some((s) => s.simulated)
  const up = useTableUpload((text, name) => setRes(importVendorEvents(text, name)))
  const onFile = up.read
  const tplSpec = useMemo(() => templateSpecs({ vendors }).kejadian, [vendors])
  const bad = res?.rows?.filter((x) => x.level === 'error') ?? []
  const nScored = vendors.filter((v) => vendorScores[v.id]?.score != null).length
  return (
    <FoldCard id="vscore" className="vscore" icon={ShieldCheck} eyebrow="Kinerja nyata, bukan harga saja" title="Skor keandalan vendor"
      meta={<>{sim ? <span className="pill gray">SIMULASI</span> : <span className="pill good">Data nyata</span>} {nScored ? `${nScored} dari ${vendors.length} vendor punya skor` : 'Skor belum cukup data'}</>}>
      <div className="vs-src">
        <span><b>{counts.real}</b> kejadian nyata · <b>{counts.simulated}</b> contoh simulasi{counts.real > 0 && counts.simulated > 0 ? ' (diabaikan karena sudah ada data nyata)' : ''}</span>
        <input ref={file} type="file" accept={TABLE_ACCEPT} hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
        <button className="btn" onClick={() => file.current?.click()}><Upload size={13} /> Unggah kejadian vendor</button>
        <TemplateButtons spec={tplSpec} label="Template" />
        {counts.simulated > 0 && <button className="btn" onClick={clearSimEvents}><Trash2 size={13} /> Hapus contoh simulasi</button>}
      </div>
      <UploadNote note={up.note} />
      {res?.fatal && <div className="banner vs-b" role="alert"><TriangleAlert size={16} /><span>{res.fatal}</span></div>}
      {res && !res.fatal && <div className="banner ok vs-b" role="status"><ShieldCheck size={16} /><span>{res.counts.deliveries} pengiriman dan {res.counts.quotes} permintaan tarif masuk.{bad.length ? ` ${bad.length} baris ditolak: ${bad.slice(0, 3).map((x) => `baris ${x.line} (${x.issue})`).join('; ')}${bad.length > 3 ? '; …' : ''}` : ''}</span></div>}
      {sim && <p className="vs-note"><b>Skor di bawah dari contoh simulasi</b> dan <b>tidak dipakai solver</b> sampai ada data nyata.</p>}
      <div className="vs-grid">
        {vendors.map((v) => {
          const s = vendorScores[v.id]
          return (
            <div className="vs-card" key={v.id}>
              <div className="vs-h"><b>{v.name}</b>{s?.score != null ? <span className={`vs-n ${s.score >= 80 ? 'good' : s.score >= 60 ? 'mid' : 'crit'}`}>{s.score}</span> : <span className="pill gray">data belum cukup</span>}</div>
              {s?.score == null ? <p className="vs-small">{s?.deliveries ?? 0} dari {MIN_DELIVERIES} pengiriman yang dibutuhkan. Penalti keandalan belum diterapkan pada vendor ini.</p> : <>
                {Object.entries(s.comp).map(([k, c]) => c && (
                  <div className="vs-row" key={k}>
                    <span>{COMPONENT_LABEL[k]}{s.weakest === k && <em> · terlemah</em>}</span>
                    <div className="bar" role="img" aria-label={`${COMPONENT_LABEL[k]} ${Math.round(c.value)} dari 100`}><i style={{ width: `${c.value}%`, background: c.value >= 80 ? '#15803D' : c.value >= 60 ? '#B45309' : '#B42318' }} /></div>
                    <b className="mono">{Math.round(c.value)}</b>
                    <small>{c.detail}</small>
                  </div>
                ))}
              </>}
            </div>
          )
        })}
      </div>
      <HowTo label="Bagaimana skor ini dihitung" className="vs-how">
        <p>Skor 0–100 dari ketepatan waktu, kecepatan membalas permintaan tarif, dan kestabilan tarif. Skor hanya tampil bila vendor punya minimal {MIN_DELIVERIES} pengiriman tercatat. Skenario <b>{PRESETS.seimbang.label}</b> dan <b>{PRESETS.emisi.label}</b> memakainya sebagai penalti biaya vendor; <b>{PRESETS.biaya.label}</b> tidak. Bobot komponen diatur di Pengaturan.</p>
        <ul>
          <li><b>Ketepatan waktu</b> = pengiriman tiba sebelum waktu dijanjikan ÷ semua pengiriman × 100.</li>
          <li><b>Kecepatan membalas</b>: tiap permintaan tarif bernilai 100 bila dibalas ≤ {REPLY_FAST_MIN} menit, turun linear ke 0 pada 24 jam, dan 0 bila tidak dibalas; skor = rata-rata.</li>
          <li><b>Kestabilan tarif</b> = 100 − (simpangan baku ÷ rata-rata harga acuan di Buku tarif) ÷ {STABILITY_CV_ZERO * 100}% × 100, dibatasi 0–100. Butuh minimal 3 catatan tarif; bila belum ada, komponen dilewati dan bobot sisanya dinormalkan.</li>
          <li><b>Skor</b> = jumlah (bobot × komponen) dengan bobot dinormalkan.</li>
          <li><b>Penalti di solver</b> = biaya tarif vendor × (100 − skor) ÷ 100 × bobot skenario ({PRESETS.seimbang.label} {PRESETS.seimbang.r}, {PRESETS.emisi.label} {PRESETS.emisi.r}, {PRESETS.biaya.label} 0). Penalti hanya memengaruhi pemilihan; biaya yang dilaporkan tetap tarif sebenarnya.</li>
        </ul>
        <p className="vs-small">Data nyata masuk lewat <b>Unggah kejadian vendor</b> (kolom <code>{EVENT_COLUMNS.join(',')}</code>, waktu seperti <code>2026-12-01 14:30</code>). Begitu ada satu kejadian nyata, contoh simulasi tidak dipakai lagi. Skor yang dasarnya simulasi tidak pernah dipakai solver.</p>
      </HowTo>
    </FoldCard>
  )
}
