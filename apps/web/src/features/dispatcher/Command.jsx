import { useState } from 'react'
import { CheckCircle2, Search, FileDown } from 'lucide-react'
import DayGuide from './DayGuide.jsx'
import { useApp, HowTo, StatusPill } from '../../shared/components/ui.jsx'
import { buildInboxCards } from '../laka/inboxCards.js'
import DecisionCard from '../laka/DecisionCard.jsx'
import { fmtJt, fmtRp, fmtN, fmtJam } from '@lacakin/core/data'
import { PRESETS, K } from '@lacakin/core/planning'
import { COMPONENT_LABEL } from '@lacakin/core/pricing'
import { downloadText, pct, fmtPct } from '../../shared/utils/util.js'

// kolom tabel alokasi: tujuan dan alokasi berbagi sisa lebar; angka dan status lebar tetap agar sejajar
const COLS = 'minmax(150px, .9fr) minmax(160px, 1.1fr) minmax(190px, 1.3fr) 104px 112px 96px'

function MarginCell({ m, id, onSet }) {
  const [edit, setEdit] = useState(false)
  const commit = (v) => { onSet(id, v); setEdit(false) }
  // tarif klien belum ada: cukup tautan kecil; kolom isian baru muncul saat diklik
  if ((!m || m.state === 'unknown') && !edit) {
    return <div className="mcell"><button className="madd" onClick={() => setEdit(true)} title="Isi tarif klien untuk menghitung margin order ini">+ tarif klien</button></div>
  }
  if (edit) {
    return (
      <div className="mcell">
        <input type="number" min="0" className="mi" aria-label={`Tarif klien ${id} (Rp)`} placeholder="Rp" defaultValue={m?.tariff ?? ''} autoFocus
          onBlur={(e) => (e.target.value ? commit(e.target.value) : setEdit(false))} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setEdit(false) }} />
      </div>
    )
  }
  const neg = m.state === 'negative'
  return (
    <div className={`mcell ${neg ? 'neg' : ''}`}>
      <button className="mv" onClick={() => setEdit(true)} title={`Tarif klien ${fmtRp(m.tariff)} − biaya ${fmtRp(m.cost)}. Klik untuk ubah tarif.`}>{neg ? '▼ ' : ''}{fmtRp(m.margin)}</button>
      <div className="sm">{neg ? 'negatif · ' : ''}{fmtPct(m.marginPct * 100).replace('+', '')}</div>
    </div>
  )
}

export default function Command() {
  const S = useApp()
  const { plan, manual, scenario, approved, approvePlan, go, decide, done, broken, log, tickets, vendors, tarifFlags, vendorScores, margins, marginSum, setTariff } = S
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  if (!plan || !manual) return <div className="card" style={{ padding: 24 }}>Solver sedang menghitung rencana…</div>

  const t = plan.totals, m = manual.totals
  const dCost = pct(t.total, m.total), dCo2 = pct(t.co2, m.co2)
  const bad = plan.rows.filter((r) => r.status === 'tidak-layak')
  const risky = plan.rows.filter((r) => r.status === 'berisiko')
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const vendorName = (id) => vendors.find((v) => v.id === id)?.name ?? id

  const rows = plan.rows
    .filter((r) => (filter === 'vendor' ? !r.own : filter === 'own' ? r.own : filter === 'attn' ? r.status !== 'layak' : true))
    .filter((r) => (r.order.id + r.order.dest + r.order.client).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ({ 'tidak-layak': 0, berisiko: 1, layak: 2 }[a.status] - { 'tidak-layak': 0, berisiko: 1, layak: 2 }[b.status]) || b.cost - a.cost)

  const exportPlan = () => downloadText('rencana-lacakin.csv',
    ['order_id,klien,tujuan,kg,dialokasikan_ke,jenis,biaya_rp,tarif_klien_rp,margin_rp,status',
      ...plan.rows.map((r) => [r.order.id, r.order.client, r.order.dest, r.order.kg, r.own ? r.resId : vendorName(r.resId), r.own ? 'armada sendiri' : 'vendor', Math.round(margins[r.order.id]?.cost ?? r.cost), margins[r.order.id]?.state === 'unknown' ? '' : Math.round(margins[r.order.id].tariff), margins[r.order.id]?.state === 'unknown' ? '' : Math.round(margins[r.order.id].margin), r.status].join(','))].join('\n'))

  // ---- kotak masuk keputusan (sumber bersama dengan LAKA) ----
  const cards = buildInboxCards(S)
  const pending = cards.length

  return (
    <>
      <DayGuide pending={pending} />
      <dl className="brief" role="status">
        <div className={pending ? 'hot' : ''}><dt>Menunggu keputusan</dt><dd>{pending}</dd><span>di kotak masuk</span></div>
        <div><dt>Order hari ini</dt><dd>{plan.rows.length}</dd><span>{t.nOwn} armada sendiri · {t.nVendor} vendor</span></div>
        <div><dt>Biaya total</dt><dd>{fmtJt(t.total)}</dd><span>{fmtPct(dCost)} vs rencana manual · simulasi</span></div>
        <div className={marginSum.negative ? 'hot' : ''}><dt>Margin negatif</dt><dd>{marginSum.known ? marginSum.negative : '—'}</dd><span>{marginSum.known ? `dari ${marginSum.known} order bertarif` : 'tarif klien belum diisi'}</span></div>
        <div><dt>Emisi</dt><dd>{fmtN(t.co2)}<small>kg CO₂e</small></dd><span>estimasi, bukan pengukuran</span></div>
      </dl>
      <div className="cmd">
        <div className="cmdL">
          <div className="card list">
            <div className="head">
              <h2 className="lh">Siapa mengantar apa <span>skenario {label}</span></h2>
              <div className="seg">
                {[['all', 'Semua'], ['attn', 'Perlu perhatian'], ['own', 'Sendiri'], ['vendor', 'Vendor']].map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}
              </div>
              <label className="search"><Search size={14} /><input placeholder="Cari order atau tujuan…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            </div>
            <div className="tbl">
              <div className="gr h" style={{ gridTemplateColumns: COLS }}><span>Order · Klien</span><span>Tujuan</span><span>Dialokasikan ke</span><span style={{ textAlign: 'right' }}>Biaya</span><span style={{ textAlign: 'right' }}>Margin</span><span style={{ paddingLeft: 8 }}>Status</span></div>
              {rows.map((r) => (
                <div className={`gr ${r.status === 'tidak-layak' ? 'bad' : ''}`} key={r.order.id} style={{ gridTemplateColumns: COLS }}>
                  <div><div className="id">{r.order.id}</div><div className="sm">{r.order.client} · {fmtN(r.order.kg)} kg</div></div>
                  <div><div className="dest" title={r.order.dest}>{r.order.dest}</div><div className="sm">batas {fmtJam(r.order.deadline)}</div></div>
                  <div className="alloc"><i className={`adot ${r.own ? 'own' : 'vendor'}`} /><div><div className={r.own ? 'code' : 'aname'}>{r.own ? r.resId : vendorName(r.resId).replace(/^Vendor /, '')}</div><div className="sm" title={!r.own && vendorScores[r.resId]?.score != null ? `Skor ${vendorScores[r.resId].score}, terlemah: ${COMPONENT_LABEL[vendorScores[r.resId].weakest]}` : undefined}>{r.own ? 'Armada sendiri' : 'Vendor'}{!r.own && (vendorScores[r.resId]?.score != null ? <span> · skor {vendorScores[r.resId].score}, terlemah: {COMPONENT_LABEL[vendorScores[r.resId].weakest]}</span> : <span> · skor: data belum cukup</span>)}{r.vendorStale && <span className="stale"> · tarif usang</span>}{!r.own && tarifFlags[r.resId]?.status === 'high' && <span className="stale"> · tarif +{Math.round(tarifFlags[r.resId].pct * 100)}% dari biasanya</span>}</div></div></div>
                  <div className="mono" style={{ textAlign: 'right' }}>{fmtRp(margins[r.order.id]?.cost ?? r.cost)}</div>
                  <MarginCell m={margins[r.order.id]} id={r.order.id} onSet={setTariff} />
                  <div style={{ paddingLeft: 8 }}><StatusPill s={r.status} /></div>
                </div>
              ))}
              {!rows.length && <div style={{ padding: 24, color: 'var(--muted)' }}>Tidak ada order yang cocok.</div>}
            </div>
          </div>
          <HowTo label="Cara hitung emisi" className="note">Emisi: sekitar <b>{fmtN(t.co2 / K.co2PerLiter)} liter</b> solar × {K.co2PerLiter.toString().replace('.', ',')} kg/L (faktor solar CN 51 dari ESDM; perlakuan biodiesel belum dicek). {dCo2 <= 0 ? 'Lebih rendah' : 'Lebih tinggi'} {fmtPct(Math.abs(dCo2)).replace('+', '')} dari rencana manual.</HowTo>
        </div>

        <section className="inbox" aria-label="Keputusan menunggu">
          <h2 className="ih">Butuh keputusan Anda <span>{pending} menunggu</span></h2>
          <div className="scroll">
            {approved && (
              <article className="dcard ok">
                <header><span className="dlabel">Selesai</span></header>
                <h3><CheckCircle2 size={16} aria-hidden="true" /> Rencana disetujui</h3>
                <p className="dsub">{label} · dicatat di log keputusan</p>
                <div className="dacts"><button className="btn primary" onClick={exportPlan}><FileDown size={14} /> Ekspor rencana (CSV)</button></div>
                <p className="dtag">Dispatch dilakukan manusia di sistem Anda</p>
              </article>
            )}
            {cards.map((c) => <DecisionCard key={c.id} c={c} onDismiss={c.id !== 'plan' && c.id !== 'replan' ? () => decide(c.id, `${c.title}: ditunda`) : null} />)}
            {!pending && !approved && <p className="empty">Tidak ada keputusan yang menunggu.</p>}
            <div className="logbox">
              <h3>Log keputusan</h3>
              {log.length ? log.slice(0, 5).map((l, i) => <div key={i} className="logrow"><span className="mono">{l.t}</span>{l.text}</div>) : <div className="logrow" style={{ color: 'var(--muted)' }}>Belum ada keputusan hari ini.</div>}
            </div>
          </div>
        </section>
      </div>
    </>
  )
}
