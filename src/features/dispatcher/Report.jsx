import { FileBarChart, FlaskConical, ShieldAlert } from 'lucide-react'
import { useApp, Compare } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp, fmtN } from '../../core/data.js'
import { PRESETS } from '../../core/solver.js'
import { fmtPct, pct } from '../../shared/utils/util.js'

const HYP = [
  ['H1. 3PL mau memberi data dispatch', 'Wawancara 5 3PL, minta data anonim satu minggu', 'Minimal 3 dari 5 memberi data yang lolos validasi', 'Kurang dari 2 yang memberi'],
  ['H2. Solver lebih murah daripada rencana manual', 'Jalankan solver pada data H1, di atas kertas', 'Biaya total lebih rendah minimal 5% dan semua constraint terpenuhi pada 2 dari 3 dataset', 'Selisih di bawah 2% pada semua dataset'],
  ['H3. Dispatcher memakai rekomendasi', 'Pilot live 4 minggu di 1–2 3PL', 'Minimal 60% rekomendasi disetujui, dengan atau tanpa perubahan kecil', 'Di bawah 30% disetujui'],
  ['H4. 3PL mau membayar', 'Tanyakan tarif setelah laporan selisih ditunjukkan', 'Minimal 2 dari 3 bersedia dengan tarif mendekati tarif impas', 'Tidak ada yang bersedia'],
  ['H5. Penjelasan AI berguna', 'Tunjukkan 5 penjelasan rekomendasi ke 5 dispatcher', 'Minimal 4 dari 5 menyebutnya membantu', 'Satu atau tidak ada yang menyebutnya membantu'],
]
const RULES = [
  ['Lanjut', 'H1 sampai H4 lolos: buka tahap 2 di roadmap.'],
  ['Ubah sumber uang', 'H1–H3 lolos tetapi H4 gagal: cari pembayar lain atau model harga lain, jangan ubah produk.'],
  ['Ubah proses atau antarmuka', 'H2 lolos tetapi H3 gagal: solver menghemat tetapi dispatcher tidak memakainya.'],
  ['Ubah produk atau berhenti', 'H1 atau H2 gagal: tanpa data atau tanpa selisih biaya, tidak ada yang bisa dijual.'],
]

export default function Report() {
  const { plan, manual, scenario } = useApp()
  if (!plan || !manual) return <div className="card" style={{ padding: 24 }}>Solver sedang menghitung…</div>
  const t = plan.totals, m = manual.totals
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const d = pct(t.total, m.total)

  return (
    <>
      <div className="banner"><ShieldAlert size={16} /><span><b>Ini keluaran prototipe pada data simulasi, bukan hasil lapangan.</b> Target penghematan 5–10% per pengiriman adalah hipotesis; ukur pada data nyata. Rencana manual di sini adalah asumsi dispatcher berpengalaman, bukan data pelanggan.</span></div>

      <div className="page-title2"><FileBarChart size={16} color="#64748B" /><div><div className="eyebrow">Laporan selisih · skenario {label}</div><div className="ttl">Solver vs rencana manual</div></div></div>
      <div className="grid4">
        <Compare label="Biaya total (operasional + penalti risiko)" manual={m.total} solver={t.total} fmt={fmtJt} />
        <Compare label="Jarak tanpa muatan (armada sendiri)" manual={m.ownEmptyKm} solver={t.ownEmptyKm} fmt={(n) => fmtN(n)} unit=" km" />
        <Compare label="Utilisasi muatan (rata-rata)" manual={m.utilisation * 100} solver={t.utilisation * 100} fmt={(n) => fmtN(n)} unit="%" lowerIsBetter={false} />
        <Compare label="Estimasi emisi" manual={m.co2} solver={t.co2} fmt={(n) => fmtN(n)} unit=" kg CO₂e" />
      </div>

      <div className="card">
        <div className="ch"><div><div className="eyebrow">Rincian</div><div className="ttl">Dari mana selisihnya</div></div></div>
        <div className="gr h" style={{ gridTemplateColumns: '1.4fr 1fr 1fr 1fr' }}><span>Komponen</span><span style={{ textAlign: 'right' }}>Manual</span><span style={{ textAlign: 'right' }}>Solver</span><span style={{ textAlign: 'right' }}>Selisih</span></div>
        {[['Biaya operasional', m.cost, t.cost, fmtJt], ['Penalti SLA (nilai harapan)', m.pen, t.pen, fmtJt], ['Biaya per order', m.total / plan.rows.length, t.total / plan.rows.length, fmtRp], ['Order ke vendor', m.nVendor, t.nVendor, (n) => n], ['Jam kendaraan', m.hours, t.hours, (n) => `${fmtN(n, 1)} jam`], ['Pelanggaran constraint', m.violations, t.violations, (n) => n]].map(([k, a, b, f]) => (
          <div className="gr" key={k} style={{ gridTemplateColumns: '1.4fr 1fr 1fr 1fr' }}>
            <span>{k}</span><span className="mono" style={{ textAlign: 'right' }}>{f(a)}</span><span className="mono" style={{ textAlign: 'right' }}>{f(b)}</span>
            <span className={`mono ${b <= a ? 'good' : 'crit'}`} style={{ textAlign: 'right' }}>{a ? fmtPct(pct(b, a)) : '—'}</span>
          </div>
        ))}
        <div className="gr" style={{ gridTemplateColumns: '1.4fr 3fr' }}><span>Waktu planning</span><span className="sm">Belum diukur — dibandingkan sebelum dan sesudah pada pilot (dispatcher manual vs peninjauan solver).</span></div>
      </div>

      <div className="card">
        <div className="ch"><FlaskConical size={16} color="#64748B" /><div><div className="eyebrow">Hipotesis dan eksperimen</div><div className="ttl">Layak dibesarkan hanya jika keempatnya terbukti</div></div></div>
        <div className="gr h" style={{ gridTemplateColumns: '1.3fr 1.3fr 1.6fr 1.1fr 1.2fr' }}><span>Hipotesis</span><span>Eksperimen termurah</span><span>Lolos jika</span><span>Gagal jika</span><span>Status</span></div>
        {HYP.map(([h, e, ok, bad], i) => (
          <div className="gr" key={h} style={{ gridTemplateColumns: '1.3fr 1.3fr 1.6fr 1.1fr 1.2fr', alignItems: 'start' }}>
            <span style={{ fontWeight: 600 }}>{h}</span><span className="sm">{e}</span><span className="sm">{ok}</span><span className="sm">{bad}</span>
            <span>{i === 1
              ? <><span className="pill warn">Baru di atas kertas</span><div className="sm" style={{ marginTop: 4 }}>Data simulasi: {fmtPct(d)} vs manual (ambang −5%). Belum dihitung lolos: bukan data pelanggan.</div></>
              : <span className="pill gray">Belum diuji</span>}</span>
          </div>
        ))}
        <p className="fine pad">Semua ambang adalah usulan awal untuk disepakati tim.</p>
      </div>

      <div className="card">
        <div className="ch"><div><div className="eyebrow">Aturan keputusan yang diusulkan</div><div className="ttl">Apa yang dilakukan setelah hasil keluar</div></div></div>
        <div className="rules">{RULES.map(([k, v]) => <div key={k}><b>{k}</b><span>{v}</span></div>)}</div>
      </div>
    </>
  )
}
