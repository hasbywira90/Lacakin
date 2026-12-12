import { Truck, Building2 } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { HUBS, RATE_STALE_DAYS, fmtRp, fmtN } from '@lacakin/core/data.js'
import { K } from '@lacakin/core/solver.js'
import TarifBook from './TarifBook.jsx'
import VendorScore from './VendorScore.jsx'
import MarginPanel from './MarginPanel.jsx'

const hubName = (id) => HUBS.find((h) => h.id === id)?.short ?? id

export default function Resources() {
  const { plan, broken, toggleBroken, vendors, vehicles: VEHICLES } = useApp()
  if (!plan) return <div className="card" style={{ padding: 24 }}>Solver sedang menghitung…</div>
  const route = (id) => plan.routes.find((r) => r.id === id)
  const used = (id) => plan.rows.filter((r) => r.resId === id).length

  return (
    <>
      <div className="card">
        <div className="ch"><Truck size={16} color="#64748B" /><div><div className="eyebrow">Armada sendiri</div><div className="ttl">Utilisasi menurut rencana aktif</div></div><span className="mono-sm right">{VEHICLES.length - broken.length}/{VEHICLES.length} tersedia</span></div>
        <div className="gr h" style={{ gridTemplateColumns: '120px 70px 110px 1fr 1fr 110px 110px 120px' }}><span>Kendaraan</span><span>Tipe</span><span>Hub</span><span>Muatan</span><span>Jam kerja</span><span style={{ textAlign: 'right' }}>km (kosong)</span><span style={{ textAlign: 'right' }}>Order</span><span /></div>
        {VEHICLES.map((v) => {
          const r = route(v.id), down = broken.includes(v.id)
          const load = r?.load ?? 0, hours = r?.hours ?? 0
          return (
            <div className="gr" key={v.id} style={{ gridTemplateColumns: '120px 70px 110px 1fr 1fr 110px 110px 120px', opacity: down ? 0.55 : 1 }}>
              <span className="code">{v.id}</span><span>{v.type}</span><span>{hubName(v.hub)}</span>
              <div><div className="bar"><i style={{ width: `${Math.min(100, (load / v.capKg) * 100)}%`, background: load > v.capKg ? '#DC2626' : '#0072BC' }} /></div><span className="sm mono">{fmtN(load)} / {fmtN(v.capKg)} kg</span></div>
              <div><div className="bar"><i style={{ width: `${Math.min(100, (hours / K.shiftMaxH) * 100)}%`, background: hours > K.shiftMaxH ? '#DC2626' : '#15803D' }} /></div><span className="sm mono">{hours.toFixed(1)} / {K.shiftMaxH} jam</span></div>
              <span className="mono" style={{ textAlign: 'right' }}>{r ? `${fmtN(r.km)} (${fmtN(r.emptyKm)})` : '—'}</span>
              <span className="mono" style={{ textAlign: 'right' }}>{down ? 'rusak' : used(v.id)}</span>
              <span style={{ textAlign: 'right' }}><button className="btn" onClick={() => toggleBroken(v.id)}>{down ? 'Pulihkan' : 'Tandai rusak'}</button></span>
            </div>
          )
        })}
        <p className="fine pad">Kendaraan yang ditandai rusak dikeluarkan dan solver menghitung ulang; hasilnya masuk kotak masuk sebagai usulan, bukan tindakan otomatis.</p>
      </div>

      <div className="card">
        <div className="ch"><Building2 size={16} color="#64748B" /><div><div className="eyebrow">Vendor</div><div className="ttl">Kartu tarif (nama dan tarif fiktif)</div></div></div>
        <div className="gr h" style={{ gridTemplateColumns: '180px 110px 100px 90px 110px 100px 100px 90px 1fr' }}><span>Vendor</span><span>Tarif dasar</span><span>per km</span><span>per kg</span><span>Min. order</span><span>Keandalan</span><span>Maks muatan</span><span>Slot</span><span>Umur tarif</span></div>
        {vendors.map((x) => (
          <div className="gr" key={x.id} style={{ gridTemplateColumns: '180px 110px 100px 90px 110px 100px 100px 90px 1fr' }}>
            <span style={{ fontWeight: 600 }}>{x.name}</span><span className="mono">{fmtRp(x.base)}</span><span className="mono">{fmtRp(x.perKm)}</span><span className="mono">{fmtRp(x.perKg)}</span><span className="mono">{fmtRp(x.min)}</span>
            <span className="mono">{Math.round(x.reliability * 100)}%</span><span className="mono">{fmtN(x.maxKg)} kg</span><span className="mono" style={{ color: used(x.id) > x.slots ? '#DC2626' : undefined }}>{used(x.id)}/{x.slots}</span>
            <span><span className={`pill ${x.rateAgeDays > RATE_STALE_DAYS ? 'warn' : 'good'}`}>{x.rateAgeDays} hari{x.rateAgeDays > RATE_STALE_DAYS ? ' · usang' : ''}</span></span>
          </div>
        ))}
        <p className="fine pad">Harga per order = maks(minimum, dasar + per km × jarak + per kg × muatan). Lacakin tidak menjual truk dan tidak menghubungi atau menawar vendor; peringkat memakai biaya total dan SLA, bukan komisi.</p>
      </div>
      <MarginPanel />
      <VendorScore />
      <TarifBook />
    </>
  )
}
