import { Calculator } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { fmtRp, fmtN } from '@lacakin/core/data.js'
import { ASSUMPTION_FIELDS, defaultAssumptions } from '@lacakin/core/margin.js'
import { fmtPct } from '../../shared/utils/util.js'

export default function MarginPanel() {
  const { plan, margins, marginSum: s, assump, setAssump, resetAssump, fillSampleTariffs, clearTariffs, tariffs, go } = useApp()
  if (!plan) return null
  const neg = plan.rows.filter((r) => margins[r.order.id]?.state === 'negative').sort((a, b) => margins[a.order.id].margin - margins[b.order.id].margin)
  const def = defaultAssumptions()
  const setF = (k, v) => setAssump({ ...assump, [k]: v })
  const setFixed = (t, v) => setAssump({ ...assump, fixedPerDay: { ...assump.fixedPerDay, [t]: v } })
  return (
    <section className="card margin" aria-labelledby="mg-t">
      <div className="ch"><Calculator size={16} color="#64748B" /><div><div className="eyebrow">Margin = tarif klien − biaya</div><div id="mg-t" className="ttl">Margin per order dan asumsi biaya</div></div>
        {tariffs.simulated && <span className="pill gray right">SIMULASI</span>}</div>
      <dl className="mg-sum">
        <div><dt>Order dengan tarif klien</dt><dd>{s.known}<small> dari {s.total}</small></dd></div>
        <div className={s.negative ? 'bad' : ''}><dt>Margin negatif</dt><dd>{s.known ? s.negative : '—'}</dd></div>
        <div><dt>Total margin</dt><dd>{s.known ? fmtRp(s.margin) : '—'}</dd></div>
        <div><dt>Margin terhadap tarif</dt><dd>{s.marginPct == null ? '—' : fmtPct(s.marginPct * 100).replace('+', '')}</dd></div>
      </dl>
      {s.unknown > 0 && <p className="mg-note">{s.unknown} order: <b>tarif klien belum diisi</b>, tidak dihitung dan tidak ditebak. Isi lewat kolom <span className="mono">tarif_klien</span> di CSV order, atau langsung di kolom Margin pada Pusat Keputusan.</p>}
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
      <div className="mg-as">
        <b>Asumsi biaya armada sendiri</b>
        <p className="mg-note">Biaya satu rute = liter solar × harga solar + km × tol dan perawatan + jam × sopir + biaya tetap per hari (penyusutan, gaji, asuransi). Km sudah termasuk perjalanan pulang kosong ke hub. Biaya rute dibagi ke order menurut kg. Biaya vendor = tarif vendor terpilih.</p>
        <div className="mg-fields">
          {ASSUMPTION_FIELDS.map(([k, l, u]) => (
            <label key={k}>{l} <small>({u})</small><input type="number" min="0" value={assump[k]} onChange={(e) => setF(k, e.target.value)} aria-describedby="mg-def" /></label>
          ))}
          {Object.keys(assump.fixedPerDay).map((t) => (
            <label key={t}>Biaya tetap {t} <small>(Rp/hari)</small><input type="number" min="0" value={assump.fixedPerDay[t]} onChange={(e) => setFixed(t, e.target.value)} /></label>
          ))}
        </div>
        <p id="mg-def" className="mg-note">Bawaan: solar {fmtRp(def.fuelPrice)}/L, tol dan perawatan {fmtRp(def.maintPerKm)}/km, sopir {fmtRp(def.driverPerHour)}/jam. Angka ini asumsi tim, bukan data perusahaan; ganti dengan biaya nyata. Asumsi yang sama dipakai solver: mengubahnya menyusun ulang alokasi dan margin.
          {' '}<button className="btn" onClick={resetAssump}>Kembalikan bawaan</button></p>
        {(() => { const e = plan.routes.filter((r) => r.seq.length); const km = e.reduce((a, r) => a + r.km, 0), em = e.reduce((a, r) => a + r.emptyKm, 0); return km ? <p className="mg-note">Rencana aktif: {fmtN(km)} km armada sendiri, {fmtN(em)} km ({fmtPct((em / km) * 100).replace('+', '')}) di antaranya pulang kosong.</p> : null })()}
      </div>
    </section>
  )
}
