import { FileBarChart, ShieldAlert, Info } from 'lucide-react'
import { useApp, Compare, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp, fmtN } from '@lacakin/core/data'
import { PRESETS } from '@lacakin/core/planning'
import { fmtPct, pct } from '../../shared/utils/util.js'
import DayEnd from './DayEnd.jsx'
import AuditTrail from './AuditTrail.jsx'
import SavingsReport from './SavingsReport.jsx'
import SolverBench from './SolverBench.jsx'

export default function Report() {
  const { plan, manual, scenario } = useApp()
  if (!plan || !manual) return <div className="card" style={{ padding: 24 }}>Solver sedang menghitung…</div>
  const t = plan.totals, m = manual.totals
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label

  return (
    <>
      <div className="banner rp-b"><ShieldAlert size={16} /><span><b>SIMULASI · keluaran prototipe, bukan hasil lapangan.</b> Bukti dengan keputusan nyata ada di Mode Bayangan.
        <HowTo label="Selengkapnya">Target penghematan 5–10% per pengiriman adalah hipotesis; ukur pada data nyata. Rencana manual di sini adalah asumsi dispatcher berpengalaman, bukan data pelanggan.</HowTo></span></div>

      <DayEnd />

      <div className="page-title2"><FileBarChart size={16} color="#64748B" /><div><div className="eyebrow">Laporan selisih · skenario {label}</div><div className="ttl">Solver vs rencana manual</div></div></div>
      <div className="grid4">
        <Compare label="Biaya total (operasional + penalti risiko)" manual={m.total} solver={t.total} fmt={fmtJt} />
        <Compare label="Jarak tanpa muatan (armada sendiri)" manual={m.ownEmptyKm} solver={t.ownEmptyKm} fmt={(n) => fmtN(n)} unit=" km" />
        <Compare label="Utilisasi muatan (rata-rata)" manual={m.utilisation * 100} solver={t.utilisation * 100} fmt={(n) => fmtN(n)} unit="%" lowerIsBetter={false} />
        <Compare label="Estimasi emisi" manual={m.co2} solver={t.co2} fmt={(n) => fmtN(n)} unit=" kg CO₂e" />
      </div>

      <div className="rp-more">Detail</div>
      <FoldCard id="rincian" icon={Info} eyebrow="Rincian selisih" title="Dari mana selisihnya" meta={`Biaya per order ${fmtPct(pct(t.total / plan.rows.length, m.total / plan.rows.length))} vs manual`}>
        <div className="gr h" style={{ gridTemplateColumns: '1.4fr 1fr 1fr 1fr' }}><span>Komponen</span><span style={{ textAlign: 'right' }}>Manual</span><span style={{ textAlign: 'right' }}>Solver</span><span style={{ textAlign: 'right' }}>Selisih</span></div>
        {[['Biaya operasional', m.cost, t.cost, fmtJt], ['Penalti SLA (nilai harapan)', m.pen, t.pen, fmtJt], ['Biaya per order', m.total / plan.rows.length, t.total / plan.rows.length, fmtRp], ['Order ke vendor', m.nVendor, t.nVendor, (n) => n], ['Jam kendaraan', m.hours, t.hours, (n) => `${fmtN(n, 1)} jam`], ['Pelanggaran constraint', m.violations, t.violations, (n) => n]].map(([k, a, b, f]) => (
          <div className="gr" key={k} style={{ gridTemplateColumns: '1.4fr 1fr 1fr 1fr' }}>
            <span>{k}</span><span className="mono" style={{ textAlign: 'right' }}>{f(a)}</span><span className="mono" style={{ textAlign: 'right' }}>{f(b)}</span>
            <span className={`mono ${b <= a ? 'good' : 'crit'}`} style={{ textAlign: 'right' }}>{a ? fmtPct(pct(b, a)) : '—'}</span>
          </div>
        ))}
        <div className="gr" style={{ gridTemplateColumns: '1.4fr 3fr' }}><span>Waktu planning</span><span className="sm">Belum diukur — dibandingkan sebelum dan sesudah pada pilot (dispatcher manual vs peninjauan solver).</span></div>
      </FoldCard>
      <SavingsReport />
      <AuditTrail />
      <SolverBench />
    </>
  )
}
