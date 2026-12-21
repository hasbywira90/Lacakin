// Pengaturan: semua angka yang mengatur cara Lacakin menghitung, dipisah dari halaman kerja harian.
// Mengubah apa pun di sini menghitung ulang rencana; rencana baru tetap perlu disetujui dispatcher.
import { useEffect, useState } from 'react'
import { Scale, Calculator, ShieldCheck, BookOpen, Clock3 } from 'lucide-react'
import { useApp, HowTo } from '../../shared/components/ui.jsx'
import { fmtRp, fmtN } from '@lacakin/core/data'
import { PRESETS, OPS_FIELDS, OPS_DEFAULTS } from '@lacakin/core/planning'
import { ASSUMPTION_FIELDS, defaultAssumptions, DEFAULT_WEIGHTS, REF_KM, REF_KG, MIN_HISTORY } from '@lacakin/core/pricing'
import { fmtPct } from '../../shared/utils/util.js'
import Calibrate from './Calibrate.jsx'

const W = [['a', 'α', 'Biaya'], ['b', 'β', 'Waktu'], ['g', 'γ', 'Emisi (estimasi)'], ['d', 'δ', 'Risiko SLA']]

function Head({ icon: I, eyebrow, title, right }) {
  return <div className="ch"><I size={16} color="#64748B" /><div><div className="eyebrow">{eyebrow}</div><div className="ttl">{title}</div></div>{right}</div>
}

function ScenarioWeights() {
  const { scenario, setScenario, custom, setCustom, P, go } = useApp()
  const base = scenario === 'kustom' ? custom : PRESETS[scenario]
  const setW = (k, v) => { setCustom({ ...base, [k]: v }); setScenario('kustom') }
  return (
    <section className="card st-card">
      <Head icon={Scale} eyebrow="Rencana & Skenario" title="Skenario kustom"
        right={scenario === 'kustom' ? <span className="pill blue right">Dipakai sekarang</span> : null} />
      <div className="st-body">
        <p className="st-lead">Tiga skenario bawaan biasanya cukup. Geser bobot di bawah bila ingin menimbang sendiri; rencana langsung memakai skenario kustom.</p>
        <div className="wbox st-w">
          {W.map(([k, , name]) => (
            <label className="wrow" key={k}>
              <span>{name}</span>
              <input type="range" min="0" max="10" step="0.1" value={base[k]} onChange={(e) => setW(k, Number(e.target.value))} aria-label={`Bobot ${name}`} />
              <span className="mono">{Number(base[k]).toFixed(1)}</span>
            </label>
          ))}
        </div>
        <div className="st-act">
          {scenario === 'kustom'
            ? <><span className="sm">{P.custom ? 'Rencana kustom sudah dihitung.' : 'Menghitung…'}</span>
              {Object.entries(PRESETS).map(([k, p]) => <button key={k} className="btn" onClick={() => setScenario(k)}>Kembali ke {p.label}</button>)}</>
            : <span className="sm">Sekarang memakai skenario <b>{PRESETS[scenario].label}</b>; bobot di atas adalah bobotnya.</span>}
          <button className="btn" onClick={() => go('plan')}>Lihat di Rencana</button>
        </div>
        <HowTo>
          <p>Solver memilih alokasi dengan nilai Z terkecil: Z = αC + βT + γE + δR, yaitu biaya (C), waktu (T), emisi (E), dan risiko terlambat SLA (R), semuanya dalam Rupiah-ekuivalen.</p>
          <p>Bobot bawaan: {Object.values(PRESETS).map((p) => `${p.label} α${p.a} β${p.b} γ${p.g} δ${p.d}`).join(' · ')}.</p>
        </HowTo>
      </div>
    </section>
  )
}

function CostAssumptions() {
  const { plan, assump, setAssump, resetAssump } = useApp()
  const def = defaultAssumptions()
  const setF = (k, v) => setAssump({ ...assump, [k]: v })
  const setFixed = (t, v) => setAssump({ ...assump, fixedPerDay: { ...assump.fixedPerDay, [t]: v } })
  const e = plan?.routes.filter((r) => r.seq.length) ?? []
  const km = e.reduce((a, r) => a + r.km, 0), em = e.reduce((a, r) => a + r.emptyKm, 0)
  return (
    <section className="card st-card">
      <Head icon={Calculator} eyebrow="Biaya & margin" title="Asumsi biaya armada sendiri" right={<button className="btn right" onClick={resetAssump}>Kembalikan bawaan</button>} />
      <div className="st-body">
        <p className="st-lead">Angka bawaan adalah asumsi tim, bukan data perusahaan. Ganti dengan biaya nyata Anda.</p>
        <div className="mg-fields">
          {ASSUMPTION_FIELDS.map(([k, l, u]) => (
            <label key={k}>{l} <small>({u})</small><input type="number" min="0" value={assump[k]} onChange={(ev) => setF(k, ev.target.value)} /></label>
          ))}
          {Object.keys(assump.fixedPerDay).map((t) => (
            <label key={t}>Biaya tetap {t} <small>(Rp/hari)</small><input type="number" min="0" value={assump.fixedPerDay[t]} onChange={(ev) => setFixed(t, ev.target.value)} /></label>
          ))}
        </div>
        {km > 0 && <p className="sm">Rencana aktif: {fmtN(km)} km armada sendiri, {fmtN(em)} km ({fmtPct((em / km) * 100).replace('+', '')}) di antaranya pulang kosong.</p>}
        <HowTo>
          <p>Biaya satu rute = liter solar × harga solar + km × tol dan perawatan + jam × sopir + biaya tetap per hari (penyusutan, gaji, asuransi). Km sudah termasuk perjalanan pulang kosong ke hub. Biaya rute dibagi ke order menurut kg. Biaya vendor = tarif vendor terpilih.</p>
          <p>Bawaan: solar {fmtRp(def.fuelPrice)}/L, tol dan perawatan {fmtRp(def.maintPerKm)}/km, sopir {fmtRp(def.driverPerHour)}/jam. Asumsi yang sama dipakai solver, jadi mengubahnya menyusun ulang alokasi dan margin.</p>
        </HowTo>
      </div>
    </section>
  )
}

function VendorWeights() {
  const { scoreWeights, setScoreWeights } = useApp()
  const total = Object.values(scoreWeights).reduce((s, x) => s + x, 0) || 1
  const setW = (k, v) => setScoreWeights({ ...scoreWeights, [k]: Math.max(0, Math.min(100, Number(v) || 0)) / 100 })
  return (
    <section className="card st-card">
      <Head icon={ShieldCheck} eyebrow="Armada & Vendor" title="Bobot skor keandalan vendor" right={<button className="btn right" onClick={() => setScoreWeights(DEFAULT_WEIGHTS)}>Bawaan 50/30/20</button>} />
      <div className="st-body">
        <div className="vs-w st-vw">
          {[['ontime', 'Ketepatan waktu'], ['reply', 'Balas tarif'], ['stability', 'Kestabilan tarif']].map(([k, l]) => (
            <label key={k}>{l}<input type="number" min="0" max="100" value={Math.round((scoreWeights[k] ?? 0) * 100)} onChange={(e) => setW(k, e.target.value)} />%</label>
          ))}
        </div>
        <p className="sm">Jumlah sekarang {Math.round(total * 100)}%; bobot dinormalkan otomatis. Mengubahnya langsung menghitung ulang skor dan rencana.</p>
      </div>
    </section>
  )
}

function TariffThreshold() {
  const { threshold, setThreshold } = useApp()
  return (
    <section className="card st-card">
      <Head icon={BookOpen} eyebrow="Buku tarif vendor" title="Ambang peringatan tarif naik" />
      <div className="st-body">
        <label className="st-inline">Beri peringatan bila tarif vendor naik lebih dari
          <input type="number" min="1" max="100" value={Math.round(threshold * 100)} onChange={(e) => setThreshold(Math.min(1, Math.max(0.01, Number(e.target.value) / 100 || 0.15)))} />%</label>
        <HowTo>
          <p>Tarif dibandingkan lewat harga acuan: biaya satu perjalanan standar {REF_KM} km dengan muatan {REF_KG.toLocaleString('id-ID')} kg. Peringatan muncul bila harga acuan terbaru lebih tinggi dari median riwayat vendor itu melebihi ambang ini, dan hanya bila ada minimal {MIN_HISTORY} catatan sebelumnya.</p>
        </HowTo>
      </div>
    </section>
  )
}

// ---- asumsi operasional: kecepatan, waktu bongkar, jam berangkat, batas kerja sopir ----
const toHHMM = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const fromHHMM = (t) => { const [h, m] = String(t).split(':').map(Number); return h + (m || 0) / 60 }
const shown = (f, v) => (f.time ? toHHMM(v) : f.scale ? Math.round(v * f.scale) : v)
const stored = (f, x) => (f.time ? fromHHMM(x) : f.scale ? Number(x) / f.scale : Number(x))

// isian disimpan saat selesai diketik (keluar dari kolom atau Enter), agar angka setengah jadi tidak menyusun ulang rencana
function OpsField({ f, value, onSave }) {
  const [draft, setDraft] = useState(shown(f, value))
  useEffect(() => setDraft(shown(f, value)), [f, value])
  const commit = () => {
    const v = stored(f, draft), lo = f.min / (f.scale ?? 1), hi = f.max / (f.scale ?? 1)
    if (Number.isFinite(v) && v >= lo && v <= hi) { if (v !== value) onSave(v) } else setDraft(shown(f, value))
  }
  const def = OPS_DEFAULTS[f.key]
  return (
    <label title={f.desc}>{f.label} <small>({f.unit})</small>
      <input type={f.time ? 'time' : 'number'} value={draft} min={f.time ? toHHMM(f.min) : f.min} max={f.time ? toHHMM(f.max) : f.max} step={f.time ? 900 : f.step}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <small className={value !== def ? 'st-changed' : ''}>{value !== def ? `bawaan ${f.key === 'defaultPenalty' ? fmtRp(def) : shown(f, def)}` : f.desc}</small>
    </label>
  )
}

function Operational() {
  const { ops, setOps, resetOps } = useApp()
  const changed = OPS_FIELDS.some((f) => ops[f.key] !== OPS_DEFAULTS[f.key])
  return (
    <section className="card st-card">
      <Head icon={Clock3} eyebrow="Operasional" title="Asumsi waktu dan jalan" right={changed ? <button className="btn right" onClick={resetOps}>Kembalikan bawaan</button> : null} />
      <div className="st-body">
        <p className="st-lead">Dipakai solver untuk menghitung jam tiba dan risiko telat. Isi sesuai kebiasaan armada Anda.</p>
        <div className="mg-fields">
          {OPS_FIELDS.map((f) => <OpsField key={f.key} f={f} value={ops[f.key]} onSave={(v) => setOps({ ...ops, [f.key]: v })} />)}
        </div>
      </div>
    </section>
  )
}

export default function Settings() {
  return (
    <>
      <p className="st-intro">Angka yang mengatur cara Lacakin menghitung. Semua perubahan menyusun ulang rencana, dan rencana baru tetap menunggu persetujuan Anda.</p>
      <ScenarioWeights />
      <Operational />
      <CostAssumptions />
      <div className="st-two">
        <VendorWeights />
        <TariffThreshold />
      </div>
      <Calibrate />
    </>
  )
}
