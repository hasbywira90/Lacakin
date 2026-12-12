import { Send, Sparkles, CheckCircle2, TriangleAlert, Loader } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { fmtRp } from '@lacakin/core/data.js'
import { parseReply } from '@lacakin/core/tarifAgent.js'
import { assess, refPrice, statusText } from '@lacakin/core/tarifBook.js'

const FIELDS = [['base', 'Tarif dasar'], ['perKm', 'per km'], ['perKg', 'per kg'], ['min', 'Minimum order']]

// Alur tarif vendor di dalam percakapan LAKA. State disimpan di useLaka (bukan di sini), jadi aman bila pindah tab.
export default function TarifFlow({ msg }) {
  const { vendors, recordQuote, quotes, threshold, decide, laka } = useApp()
  const vendor = vendors.find((v) => v.id === msg.vendorId)
  const f = msg.flow, set = (p) => laka.patchFlow(msg.id, p)
  if (!vendor) return null
  const changed = f.res ? FIELDS.filter(([k]) => f.res.rates[k] != null && f.res.rates[k] !== vendor[k]) : []

  const read = async () => {
    set({ busy: true, err: null })
    try { set({ res: await parseReply(vendor, f.reply), step: 'result', busy: false, vendorBefore: { base: vendor.base, perKm: vendor.perKm, perKg: vendor.perKg, min: vendor.min } }) } catch (e) { set({ busy: false, err: e.message }) }
  }
  const approve = () => {
    recordQuote(vendor.id, f.res.rates, 'agent_reply', { note: `Balasan dibaca LAKA (simulasi)${f.res.effective ? `; berlaku ${f.res.effective}` : ''}`, simulated: true })
    decide('s-' + vendor.id, `Tarif ${vendor.name} diperbarui atas persetujuan dispatcher: ${changed.map(([k, l]) => `${l} ${fmtRp(vendor[k])} → ${fmtRp(f.res.rates[k])}`).join('; ')}${f.res.effective ? ` (berlaku: ${f.res.effective})` : ''}. Balasan vendor: SIMULASI`)
    set({ step: 'done', summary: changed.map(([k, l]) => `${l} ${fmtRp(vendor[k])} → ${fmtRp(f.res.rates[k])}`).join('; '), effective: f.res.effective })
  }
  const before = f.vendorBefore ?? vendor
  const verdict = f.res && f.step === 'result' ? assess(quotes, vendor.id, refPrice({ ...vendor, ...f.res.rates }), threshold) : null // tarif sebelum pembaruan (setelah disetujui, `vendor` sudah berisi tarif baru)

  return (
    <div className="gk-flow">
      <div className="gk-flow-h"><Sparkles size={13} /> Permintaan tarif · <b>{vendor.name}</b><ol><li className={f.step === 'draft' ? 'on' : 'ok'}>Pesan</li><li className={f.step === 'reply' ? 'on' : f.step === 'draft' ? '' : 'ok'}>Balasan</li><li className={f.step === 'result' ? 'on' : f.step === 'done' ? 'ok' : ''}>Persetujuan</li></ol></div>

      {f.step === 'draft' && <>
        <label>Pesan untuk vendor (disusun LAKA, boleh Anda ubah)</label>
        <textarea rows={6} value={f.busy && !f.msg ? 'LAKA sedang menyusun pesan…' : f.msg} onChange={(e) => set({ msg: e.target.value })} disabled={f.busy && !f.msg} />
        <small>LAKA tidak menawar harga dan tidak memesan kendaraan. Pesan dikirim hanya setelah Anda menyetujuinya.</small>
        <div className="gk-act"><button className="btn primary" disabled={!f.msg || f.busy} onClick={() => set({ step: 'reply' })}><Send size={13} /> Setujui &amp; kirim (simulasi)</button></div>
      </>}

      {f.step === 'reply' && <>
        <div className="gk-b out">{f.msg}</div>
        <label>Balasan vendor <span className="pill gray">SIMULASI</span> <em>Ubah untuk menguji balasan yang tidak jelas</em></label>
        <textarea rows={3} value={f.reply} onChange={(e) => set({ reply: e.target.value })} />
        <div className="gk-act"><button className="btn" onClick={() => set({ step: 'draft' })}>Kembali</button>
          <button className="btn primary" disabled={f.busy || !f.reply.trim()} onClick={read}>{f.busy ? <Loader size={13} className="spin" /> : <Sparkles size={13} />} Baca balasan</button></div>
      </>}

      {(f.step === 'result' || f.step === 'done') && f.res && <>
        <label>Balasan asli vendor <span className="pill gray">SIMULASI</span></label>
        <div className="gk-b in">{f.reply}</div>
        <small><b>Dibaca LAKA:</b> {f.res.summary || '—'}{f.res.effective && <> · Berlaku: <b>{f.res.effective}</b></>}</small>
        <table className="gk-t"><thead><tr><th>Komponen</th><th>Sebelum</th><th>Usulan</th></tr></thead><tbody>
          {FIELDS.map(([k, l]) => <tr key={k} className={f.res.rates[k] != null && f.res.rates[k] !== before[k] ? 'chg' : ''}><td>{l}</td><td className="mono">{fmtRp(before[k])}</td><td className="mono">{f.res.rates[k] != null ? fmtRp(f.res.rates[k]) : <span className="faint">tidak disebut</span>}</td></tr>)}
        </tbody></table>
        {f.res.rejected.length > 0 && <div className="gk-warn"><TriangleAlert size={13} /> LAKA menyebut angka yang tidak ada di balasan ({f.res.rejected.join(', ')}); angka itu dibuang.</div>}
        {verdict && verdict.status === 'high' && <div className="gk-warn"><TriangleAlert size={13} /> Tarif lebih tinggi dari biasanya: harga acuan {fmtRp(refPrice({ ...vendor, ...f.res.rates }))} {statusText(verdict)} (median {verdict.n} catatan {fmtRp(verdict.median)}). Pertimbangkan menanyakan alasannya sebelum menyetujui.</div>}
        {verdict && verdict.status === 'nohistory' && <small className="faint">Riwayat tarif vendor ini belum cukup ({verdict.n} catatan) untuk menilai kewajaran.</small>}
        {f.res.unclear && <div className="gk-warn"><TriangleAlert size={13} /> Balasan kurang jelas.{f.res.question ? ` Pertanyaan lanjutan (perlu persetujuan Anda sebelum dikirim): “${f.res.question}”` : ''}</div>}
        {f.step === 'result' && <div className="gk-act"><button className="btn" onClick={() => set({ step: 'reply' })}>Ubah balasan</button>
          <button className="btn primary" disabled={!changed.length} onClick={approve}><CheckCircle2 size={13} /> Setujui pembaruan tarif</button></div>}
        {f.step === 'done' && <div className="gk-ok"><CheckCircle2 size={14} /> Tarif diperbarui: {f.summary}. Solver menghitung ulang; rencana baru masih perlu Anda setujui.</div>}
      </>}
      {f.err && <div className="gk-warn err"><TriangleAlert size={13} /> {f.err}</div>}
    </div>
  )
}
