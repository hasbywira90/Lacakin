import { ShieldCheck, Info } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { COMPONENT_LABEL, DEFAULT_WEIGHTS, MIN_DELIVERIES, REPLY_FAST_MIN, STABILITY_CV_ZERO } from '@lacakin/core/vendorScore.js'
import { PRESETS } from '@lacakin/core/solver.js'

export default function VendorScore() {
  const { vendors, vendorScores, scoreWeights, setScoreWeights } = useApp()
  const total = Object.values(scoreWeights).reduce((s, x) => s + x, 0) || 1
  const setW = (k, v) => setScoreWeights({ ...scoreWeights, [k]: Math.max(0, Math.min(100, Number(v) || 0)) / 100 })
  return (
    <section className="card vscore" aria-labelledby="vs-t">
      <div className="ch"><ShieldCheck size={16} color="#64748B" /><div><div className="eyebrow">Kinerja nyata, bukan harga saja</div><div id="vs-t" className="ttl">Skor keandalan vendor</div></div>
        <span className="pill gray right">SIMULASI</span></div>
      <p className="vs-note">Skor 0–100 dari ketepatan waktu, kecepatan membalas permintaan tarif, dan kestabilan tarif. Skor hanya tampil bila vendor punya minimal {MIN_DELIVERIES} pengiriman tercatat. Skenario <b>{PRESETS.seimbang.label}</b> dan <b>{PRESETS.emisi.label}</b> memakainya sebagai penalti biaya vendor; <b>{PRESETS.biaya.label}</b> tidak.</p>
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
      <div className="vs-w">
        <b>Bobot skor</b>
        {[['ontime', 'Ketepatan waktu'], ['reply', 'Balas tarif'], ['stability', 'Kestabilan tarif']].map(([k, l]) => (
          <label key={k}>{l}<input type="number" min="0" max="100" value={Math.round((scoreWeights[k] ?? 0) * 100)} onChange={(e) => setW(k, e.target.value)} />%</label>
        ))}
        <button className="btn" onClick={() => setScoreWeights(DEFAULT_WEIGHTS)}>Bawaan 50/30/20</button>
        <small>Bobot dinormalkan (jumlah sekarang {Math.round(total * 100)}%). Mengubahnya langsung menghitung ulang skor dan rencana.</small>
      </div>
      <details className="vs-how">
        <summary><Info size={12} /> Bagaimana skor ini dihitung</summary>
        <ul>
          <li><b>Ketepatan waktu</b> = pengiriman tiba sebelum waktu dijanjikan ÷ semua pengiriman × 100.</li>
          <li><b>Kecepatan membalas</b>: tiap permintaan tarif bernilai 100 bila dibalas ≤ {REPLY_FAST_MIN} menit, turun linear ke 0 pada 24 jam, dan 0 bila tidak dibalas; skor = rata-rata.</li>
          <li><b>Kestabilan tarif</b> = 100 − (simpangan baku ÷ rata-rata harga acuan di Buku tarif) ÷ {STABILITY_CV_ZERO * 100}% × 100, dibatasi 0–100. Butuh minimal 3 catatan tarif; bila belum ada, komponen dilewati dan bobot sisanya dinormalkan.</li>
          <li><b>Skor</b> = jumlah (bobot × komponen) dengan bobot dinormalkan.</li>
          <li><b>Penalti di solver</b> = biaya tarif vendor × (100 − skor) ÷ 100 × bobot skenario ({PRESETS.seimbang.label} {PRESETS.seimbang.r}, {PRESETS.emisi.label} {PRESETS.emisi.r}, {PRESETS.biaya.label} 0). Penalti hanya memengaruhi pemilihan; biaya yang dilaporkan tetap tarif sebenarnya.</li>
        </ul>
        <p className="vs-small">Catatan pengiriman dan permintaan tarif di demo adalah simulasi. Belum ada saluran masuk untuk data pengiriman nyata.</p>
      </details>
    </section>
  )
}
