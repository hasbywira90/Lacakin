import { useState } from 'react'
import { ArrowRight, ClipboardCheck, Package, Wallet, Leaf, X, Clock, CheckCircle2, Search, TriangleAlert, Truck, Sparkles, FileDown, Scale, CalendarClock } from 'lucide-react'
import { useApp, StatusPill } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp, fmtN, VENDORS } from '../../core/data.js'
import { PRESETS, K } from '../../core/solver.js'
import { downloadText, pct, fmtPct } from '../../shared/utils/util.js'

export default function Command() {
  const S = useApp()
  const { plan, manual, scenario, approved, approvePlan, go, decide, done, broken, log, tickets } = S
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  if (!plan || !manual) return <div className="card" style={{ padding: 24 }}>Solver sedang menghitung rencana…</div>

  const t = plan.totals, m = manual.totals
  const dCost = pct(t.total, m.total), dCo2 = pct(t.co2, m.co2)
  const bad = plan.rows.filter((r) => r.status === 'tidak-layak')
  const risky = plan.rows.filter((r) => r.status === 'berisiko')
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const vendorName = (id) => VENDORS.find((v) => v.id === id)?.name ?? id

  const rows = plan.rows
    .filter((r) => (filter === 'vendor' ? !r.own : filter === 'own' ? r.own : filter === 'attn' ? r.status !== 'layak' : true))
    .filter((r) => (r.order.id + r.order.dest + r.order.client).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ({ 'tidak-layak': 0, berisiko: 1, layak: 2 }[a.status] - { 'tidak-layak': 0, berisiko: 1, layak: 2 }[b.status]) || b.cost - a.cost)

  const exportPlan = () => downloadText('rencana-lacakin.csv',
    ['order_id,klien,tujuan,kg,dialokasikan_ke,jenis,biaya_rp,status',
      ...plan.rows.map((r) => [r.order.id, r.order.client, r.order.dest, r.order.kg, r.own ? r.resId : vendorName(r.resId), r.own ? 'armada sendiri' : 'vendor', Math.round(r.cost), r.status].join(','))].join('\n'))

  // ---- kotak masuk keputusan ----
  const cards = []
  if (!approved) cards.push({ id: 'plan', sev: 'warn', icon: Scale, title: `Rencana alokasi harian · ${label}`, sub: `${t.nOwn} order armada sendiri · ${t.nVendor} order vendor`,
    kv: [['Biaya total', fmtJt(t.total), ''], ['Vs rencana manual', fmtPct(dCost), 'g']], cta: 'Setujui rencana', onCta: approvePlan, cta2: 'Tinjau skenario', on2: () => go('plan'), tag: 'Wajib persetujuan Anda' })
  broken.forEach((b) => !done.includes('b-' + b) && cards.push({ id: 'b-' + b, sev: 'crit', icon: Truck, title: `Kendaraan ${b} rusak`, sub: 'Solver menghitung ulang tanpa kendaraan ini',
    kv: [['Order armada sendiri', `${t.nOwn}`, ''], ['Biaya total baru', fmtJt(t.total), 'g']], cta: 'Terima rencana baru', onCta: () => decide('b-' + b, `Rencana baru diterima setelah ${b} rusak`), cta2: 'Tinjau di peta', on2: () => go('plan'), tag: 'Agent hanya mengusulkan' }))
  if (bad.length && !done.includes('bad')) cards.push({ id: 'bad', sev: 'crit', icon: TriangleAlert, title: `${bad.length} order tidak layak`, sub: bad.slice(0, 3).map((r) => r.order.id).join(', ') + (bad.length > 3 ? ' …' : ''),
    kv: [['Alasan', [...new Set(bad.flatMap((r) => r.reasons))].join(', ') || '—', '']], cta: 'Putuskan manual', onCta: () => go('plan'), tag: 'Tidak dioptimasi diam-diam' })
  const staleUsed = VENDORS.filter((v) => v.rateAgeDays > 14 && plan.rows.some((r) => r.resId === v.id))
  staleUsed.forEach((v) => !done.includes('s-' + v.id) && cards.push({ id: 's-' + v.id, sev: 'warn', icon: CalendarClock, title: `Tarif ${v.name} usang`, sub: `Berumur ${v.rateAgeDays} hari (batas 14)`,
    kv: [['Umur tarif', `${v.rateAgeDays} hari`, '']], cta: 'Tandai: perbarui tarif', onCta: () => decide('s-' + v.id, `Tarif ${v.name} ditandai untuk diperbarui (konfirmasi ke vendor dilakukan manusia)`), tag: 'Agent tidak menghubungi vendor' }))
  // laporan driver ditangani Layanan Pelanggan; di sini hanya pengingat bila ada yang mendesak
  const urgentTk = (tickets ?? []).filter((t) => t.status !== 'selesai' && t.priority === 'tinggi')
  if (urgentTk.length && !done.includes('tk-urgent')) {
    cards.push({ id: 'tk-urgent', sev: 'crit', icon: TriangleAlert, title: `${urgentTk.length} laporan driver mendesak`, sub: urgentTk.slice(0, 3).map((t) => `${t.vehicle} · ${t.category}`).join(', '),
      kv: [['Ditangani oleh', 'Layanan Pelanggan', ''], ['Tiket', urgentTk.slice(0, 2).map((t) => t.id).join(', '), '']], cta: 'Buka Layanan Pelanggan', onCta: () => go('tickets'), tag: 'Dialihkan ke Layanan Pelanggan' })
  }
  const pending = cards.length

  return (
    <>
      <div className="sum">
        <div className="sumcard amber"><h4>Butuh keputusan Anda</h4><div className="num" style={{ color: '#B45309' }}>{pending}<small>item</small></div><div className="note">Menunggu Anda di sebelah kanan</div><ClipboardCheck className="ic" size={44} color="#60a5fa" /></div>
        <div className="sumcard green"><h4>Order hari ini</h4><div className="num" style={{ color: '#15803D' }}>{plan.rows.length}<small>order</small></div><div className="note">{t.nOwn} armada sendiri · {t.nVendor} vendor</div><Package className="ic" size={42} color="#2563eb" /></div>
        <div className="sumcard amber"><h4>Selisih biaya vs manual (simulasi)</h4><div className="num" style={{ color: dCost <= 0 ? '#15803D' : '#DC2626' }}>{fmtPct(dCost)}</div><div className="note">{fmtJt(t.total)} vs {fmtJt(m.total)} · simulasi</div><Wallet className="ic" size={40} color="#f59e0b" /></div>
        <div className="sumcard green"><h4>Estimasi emisi</h4><div className="num" style={{ color: '#15803D' }}>{fmtN(t.co2)}<small>kg CO₂e</small></div><div className="note">estimasi, bukan pengukuran · {fmtPct(dCo2)} vs manual</div><Leaf className="ic" size={40} color="#16a34a" /></div>
      </div>
      <div className="cmd">
        <div className="cmdL">
          <div className="card list">
            <div className="head">
              <Truck size={18} color="#64748B" />
              <div><div className="eyebrow">Alokasi hari ini · {label}</div><div style={{ fontWeight: 600, fontSize: 14 }}>Siapa mengantar apa</div></div>
              <div className="seg">
                {[['all', 'Semua'], ['attn', 'Perlu perhatian'], ['own', 'Sendiri'], ['vendor', 'Vendor']].map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}
              </div>
              <label className="search"><Search size={14} /><input placeholder="Cari order atau tujuan…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            </div>
            <div className="tbl">
              <div className="gr h" style={{ gridTemplateColumns: '210px 130px 1fr 120px 110px' }}><span>Order · Klien</span><span>Tujuan</span><span>Dialokasikan ke</span><span style={{ textAlign: 'right' }}>Biaya</span><span>Status</span></div>
              {rows.map((r) => (
                <div className={`gr ${r.status === 'tidak-layak' ? 'bad' : ''}`} key={r.order.id} style={{ gridTemplateColumns: '210px 130px 1fr 120px 110px' }}>
                  <div><div className="id">{r.order.id}</div><div className="sm">{r.order.client} · {fmtN(r.order.kg)} kg</div></div>
                  <div>{r.order.dest}<div className="sm">batas {r.order.deadline}:00</div></div>
                  <div className="alloc"><i className={`adot ${r.own ? 'own' : 'vendor'}`} /><div><div className={r.own ? 'code' : 'aname'}>{r.own ? r.resId : vendorName(r.resId).replace(/^Vendor /, '')}</div><div className="sm">{r.own ? 'Armada sendiri' : 'Vendor'}{r.vendorStale && <span className="stale"> · tarif usang</span>}</div></div></div>
                  <div className="mono" style={{ textAlign: 'right' }}>{fmtRp(r.cost)}</div>
                  <div><StatusPill s={r.status} /></div>
                </div>
              ))}
              {!rows.length && <div style={{ padding: 24, color: 'var(--muted)' }}>Tidak ada order yang cocok.</div>}
            </div>
          </div>
          <div className="fuel">
            <div className="leaf"><Leaf size={36} /></div>
            <div>
              <div style={{ fontWeight: 600 }}>Estimasi emisi hari ini <span className="pill gray" style={{ marginLeft: 6 }}>estimasi</span></div>
              <div className="big">{fmtN(t.co2)} <small>kg CO₂e</small></div>
              <div style={{ fontSize: 13, color: '#475569' }}>Sekitar <b>{fmtN(t.co2 / K.co2PerLiter)} liter</b> solar × {K.co2PerLiter.toString().replace('.', ',')} kg/L (faktor solar CN 51 dari ESDM; perlakuan biodiesel belum dicek). {dCo2 <= 0 ? 'Lebih rendah' : 'Lebih tinggi'} {fmtPct(Math.abs(dCo2)).replace('+', '')} dari rencana manual.</div>
            </div>
          </div>
        </div>

        <div className="inbox">
          <div className="ch">
            <Sparkles size={18} color="#64748B" />
            <div><div className="eyebrow">Kotak masuk Anda</div><div className="ttl">Butuh keputusan Anda</div></div>
            <span className="pill blue right" style={{ fontSize: 11 }}>● {pending} menunggu</span>
          </div>
          <div className="scroll">
            {approved && (
              <div className="icard ok">
                <div className="top"><div className="ico ok"><CheckCircle2 size={26} color="#15803D" /></div>
                  <div><div className="tt">Rencana disetujui</div><div className="ss">{label} · dicatat di log keputusan</div></div></div>
                <button className="btn primary wide" style={{ marginTop: 12 }} onClick={exportPlan}><FileDown size={14} /> Ekspor rencana (CSV)</button>
                <div className="tagline"><span className="pill good" style={{ marginTop: 10 }}>Dispatch dilakukan manusia di sistem Anda</span></div>
              </div>
            )}
            {cards.map((c) => (
              <div className={`icard ${c.sev === 'warn' ? 'warn' : ''}`} key={c.id}>
                <div className="top">
                  <div className={`ico ${c.sev === 'warn' ? 'warn' : ''}`}><c.icon size={26} color={c.sev === 'warn' ? '#B45309' : '#DC2626'} /></div>
                  <div><div className="tt">{c.title}</div><div className="ss">{c.sub}</div></div>
                  {c.id !== 'plan' && <button className="x" onClick={() => decide(c.id, `${c.title}: ditunda`)}><X size={14} /></button>}
                </div>
                <div className="kv" style={c.kv.length === 1 ? { gridTemplateColumns: '1fr' } : {}}>
                  {c.kv.map(([k, v, cls]) => <div className={cls} key={k}><span><Clock size={11} /> {k}</span><b>{v}</b></div>)}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn primary wide" onClick={c.onCta}>{c.cta} <ArrowRight size={13} /></button>
                  {c.cta2 && <button className="btn wide" onClick={c.on2}>{c.cta2}</button>}
                </div>
                <div className="tagline"><span className="pill warn" style={{ marginTop: 10 }}>{c.tag}</span></div>
              </div>
            ))}
            {!pending && !approved && <div style={{ padding: 16, color: 'var(--muted)', fontSize: 13 }}>Tidak ada keputusan yang menunggu.</div>}
            <div className="logbox">
              <div className="eyebrow" style={{ marginBottom: 8 }}>Log keputusan</div>
              {log.length ? log.slice(0, 5).map((l, i) => <div key={i} className="logrow"><span className="mono">{l.t}</span>{l.text}</div>) : <div className="logrow" style={{ color: 'var(--faint)' }}>Belum ada keputusan hari ini.</div>}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
