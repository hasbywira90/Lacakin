import { useState } from 'react'
import { BookOpen, TriangleAlert, Plus } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { fmtRp } from '@lacakin/core/data'
import { REF_KM, REF_KG, MIN_HISTORY, statusText } from '@lacakin/core/pricing'

const SRC = { agent_reply: 'Balasan vendor', manual: 'Input manual', csv: 'Impor CSV' }
const FIELDS = [['base', 'Tarif dasar'], ['perKm', 'per km'], ['perKg', 'per kg'], ['min', 'Minimum']]
const fmtDate = (t) => new Date(t).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' })

export default function TarifBook() {
  const { vendors, quotes, tarifFlags, threshold, recordQuote } = useApp()
  const nHigh = Object.values(tarifFlags).filter((f) => f?.status === 'high').length
  const [vid, setVid] = useState('all')
  const [form, setForm] = useState(null)
  const shown = vendors.filter((v) => vid === 'all' || v.id === vid)
  const open = (v) => setForm({ vendorId: v.id, base: v.base, perKm: v.perKm, perKg: v.perKg, min: v.min })
  const save = () => {
    const rates = Object.fromEntries(FIELDS.map(([k]) => [k, Number(form[k])]))
    if (FIELDS.some(([k]) => !Number.isFinite(rates[k]) || rates[k] < 0)) return
    recordQuote(form.vendorId, rates, 'manual', { note: 'Dimasukkan dispatcher' }); setForm(null)
  }
  return (
    <FoldCard id="tarifbook" className="tbook" icon={BookOpen} eyebrow="Riwayat tarif" title="Buku tarif vendor"
      meta={nHigh ? <span className="pill warn"><TriangleAlert size={11} /> {nHigh} tarif naik</span> : `${quotes.length} catatan tarif`}>
      <div className="tb-top">
        <label>Vendor <select value={vid} onChange={(e) => setVid(e.target.value)}><option value="all">Semua</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <HowTo>Tarif dibandingkan lewat <b>harga acuan</b>: biaya satu perjalanan standar {REF_KM} km dengan muatan {REF_KG.toLocaleString('id-ID')} kg. Peringatan muncul bila harga acuan terbaru lebih dari {Math.round(threshold * 100)}% di atas median riwayat vendor itu (ambang diatur di Pengaturan), dan hanya bila ada minimal {MIN_HISTORY} catatan sebelumnya. Riwayat di demo adalah simulasi.</HowTo>
      </div>
      {shown.map((v) => {
        const hist = quotes.filter((q) => q.vendorId === v.id).sort((a, b) => b.quotedAt - a.quotedAt)
        const fl = tarifFlags[v.id]
        return (
          <div className="tb-v" key={v.id}>
            <div className="tb-h">
              <b>{v.name}</b>
              {fl && <span className={`pill ${fl.status === 'high' ? 'warn' : fl.status === 'ok' ? 'good' : 'gray'}`}>{fl.status === 'high' && <TriangleAlert size={11} />} {statusText(fl)}</span>}
              <span className="sm">{hist.length} catatan{fl?.median ? ` · median acuan ${fmtRp(fl.median)}` : ''}</span>
              <button className="btn right" onClick={() => open(v)}><Plus size={13} /> Catat tarif</button>
            </div>
            {form?.vendorId === v.id && (
              <div className="tb-form">
                {FIELDS.map(([k, l]) => <label key={k}>{l}<input type="number" min="0" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
                <button className="btn primary" onClick={save}>Simpan dan pakai</button><button className="btn" onClick={() => setForm(null)}>Batal</button>
                <small>Menyimpan akan memperbarui kartu tarif vendor ini dan solver menghitung ulang; rencana baru tetap perlu Anda setujui.</small>
              </div>
            )}
            <div className="tb-table" role="table" aria-label={`Riwayat tarif ${v.name}`}>
              <div className="tb-r h" role="row"><span role="columnheader">Tanggal</span><span role="columnheader">Harga acuan</span><span role="columnheader">Dasar · per km · per kg · min</span><span role="columnheader">Sumber</span></div>
              {hist.slice(0, 6).map((q) => (
                <div className="tb-r" role="row" key={q.id}>
                  <span role="cell">{fmtDate(q.quotedAt)}</span><span role="cell" className="mono">{fmtRp(q.priceIdr)}</span>
                  <span role="cell" className="mono sm">{fmtRp(q.rates.base)} · {fmtRp(q.rates.perKm)} · {fmtRp(q.rates.perKg)} · {fmtRp(q.rates.min)}</span>
                  <span role="cell">{SRC[q.source]}{q.simulated && <span className="pill gray">SIMULASI</span>}</span>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </FoldCard>
  )
}
