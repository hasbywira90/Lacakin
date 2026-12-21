import { useState } from 'react'
import { Gauge, Play, Download, ShieldAlert } from 'lucide-react'
import { fmtN } from '@lacakin/core/data'
import { benchmark, PRESETS, MAX_ORDERS } from '@lacakin/core/planning'
import { FoldCard, HowTo, useApp } from '../../shared/components/ui.jsx'
import { dayStamp, download, toCsv } from '@lacakin/core/pilot'

const pctTxt = (x) => (x == null ? '—' : `${(Math.abs(x) < 5e-4 ? 0 : x * 100).toFixed(1).replace('.', ',')}%`) // -0,0% dari pembulatan ditampilkan 0,0%

// Uji solver vs solusi optimal pada kasus kecil: order acak di sekitar hub, dengan armada dan vendor perusahaan.
// Hitungan berjalan di browser (pencarian lengkap).
export default function SolverBench() {
  const { vehicles, vendors } = useApp()
  const [err, setErr] = useState(null)
  const [opt, setOpt] = useState({ cases: 12, n: 6, scen: 'seimbang' })
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    setTimeout(() => { // beri kesempatan layar menampilkan "menghitung" sebelum hitungan berat
      try { setErr(null); setRes(benchmark({ fleet: vehicles, vendorList: vendors, cases: opt.cases, n: opt.n, weights: PRESETS[opt.scen] })) } catch (e) { setErr(e.message) } finally { setBusy(false) }
    }, 30)
  }
  const s = res?.summary
  const csv = () => download(`uji-solver-${dayStamp()}.csv`, toCsv([
    ['kasus', 'order', 'alokasi_dicoba', 'z_solver', 'z_optimal', 'selisih_persen', 'selisih_alokasi_persen', 'selisih_urutan_persen', 'alokasi_sama', 'ms_solver', 'ms_optimal', 'data'],
    ...res.rows.map((r, i) => [i + 1, r.n, r.evaluated, Math.round(r.zSolver), Math.round(r.zOpt), r.gap == null ? '' : (r.gap * 100).toFixed(2), r.assignGap == null ? '' : (r.assignGap * 100).toFixed(2), r.seqGap == null ? '' : (r.seqGap * 100).toFixed(2), r.sameAssign ? 'ya' : 'tidak', r.msSolver, r.msExact, 'SIMULASI']),
  ]))

  return (
    <FoldCard id="solverbench" className="sb" icon={Gauge} eyebrow="Kualitas solver · untuk tim teknis" title="Uji solver vs solusi optimal"
      meta={s ? `${s.optimalHits} / ${s.compared} kasus optimal` : 'Belum dijalankan'}
      actions={res ? <button className="btn" onClick={csv}><Download size={14} /> Unduh CSV</button> : null}>
      <HowTo label="Cara kerja uji ini" className="sb-how">Solver memakai heuristik: alokasi awal greedy dan dari rencana manual, lalu diperbaiki dengan memindah atau menukar order, menggabungkan beberapa order ke satu kendaraan, dan menutup rute; urutan stop memakai tetangga terdekat. Di sini hasilnya dibandingkan dengan solusi <b>optimal</b> dari pencarian lengkap: semua alokasi order ke kendaraan dan vendor, dan semua urutan stop, dengan model biaya dan batasan yang sama. Pencarian lengkap hanya mungkin untuk kasus kecil (maks {MAX_ORDERS} order).</HowTo>
      <div className="sb-form">
        <label>Jumlah kasus<select value={opt.cases} onChange={(e) => setOpt({ ...opt, cases: Number(e.target.value) })}>{[6, 12, 24].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Order per kasus<select value={opt.n} onChange={(e) => setOpt({ ...opt, n: Number(e.target.value) })}>{[5, 6, 7].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Skenario<select value={opt.scen} onChange={(e) => setOpt({ ...opt, scen: e.target.value })}>{Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
        <button className="btn primary" onClick={run} disabled={busy}><Play size={14} /> {busy ? 'Menghitung…' : 'Jalankan uji'}</button>
        <span className="sm">3 kendaraan dari hub berbeda dan 2 vendor per kasus{opt.n === 7 ? '; 7 order bisa butuh beberapa detik' : ''}</span>
      </div>
      {err && <p className="imp-i error">{err}</p>}

      {s && (
        <>
          <div className="banner sb-b"><ShieldAlert size={16} /><span><b>SIMULASI.</b> Kasus berisi order acak di sekitar hub Anda (armada dan vendor Anda), bukan order nyata. Hasil pada kasus kecil belum tentu sama pada 50+ order per hari.</span></div>
          <div className="sb-stats">
            <div><small>Kasus optimal</small><b>{s.optimalHits} / {s.compared}</b></div>
            <div><small>Rata-rata selisih</small><b className={s.meanGap > 0.02 ? 'crit' : 'good'}>{pctTxt(s.meanGap)}</b></div>
            <div><small>Median · terburuk</small><b>{pctTxt(s.medianGap)} · {pctTxt(s.maxGap)}</b></div>
            <div><small>Dari alokasi · dari urutan stop</small><b>{pctTxt(s.meanAssignGap)} · {pctTxt(s.meanSeqGap)}</b></div>
          </div>
          <p className="sb-note"><b>Cara membaca:</b> selisih dari <b>alokasi</b> berarti order ditaruh di kendaraan atau vendor yang kurang tepat; selisih dari <b>urutan stop</b> berarti rutenya bisa disusun lebih pendek. Kasus dengan selisih besar biasanya butuh memindah seluruh rute ke kendaraan lain sekaligus, langkah yang tidak dicoba solver agar tetap cepat pada 30–60 order.</p>
          {s.infeasible > 0 && <p className="sb-note">{s.infeasible} kasus tidak punya solusi yang memenuhi semua batasan; tidak dihitung dalam selisih.</p>}
          <div className="sb-rows">
            <div className="sb-r h"><span>Kasus</span><span>Z solver</span><span>Z optimal</span><span>Selisih</span><span>Alokasi</span><span>Waktu</span></div>
            {res.rows.map((r, i) => (
              <div className="sb-r" key={i}>
                <span>#{i + 1} · {r.n} order</span>
                <span className="mono">{fmtN(Math.round(r.zSolver))}</span>
                <span className="mono">{fmtN(Math.round(r.zOpt))}</span>
                <span className={`mono ${r.gap > 0.02 ? 'crit' : 'good'}`}>{pctTxt(r.gap)}</span>
                <span>{r.sameAssign ? 'sama' : 'berbeda'}</span>
                <span className="mono sm">{r.msSolver} / {r.msExact} ms</span>
              </div>
            ))}
          </div>
          <p className="fine pad">Z = biaya tertimbang skenario dalam Rupiah-ekuivalen (biaya, waktu, emisi, penalti SLA, keandalan vendor), sama dengan yang diminimalkan solver. Waktu = solver / pencarian lengkap.</p>
        </>
      )}
    </FoldCard>
  )
}
