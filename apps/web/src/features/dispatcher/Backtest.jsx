import { useMemo, useRef, useState } from 'react'
import { History, FileUp, FileDown, Play, Square, TriangleAlert, ShieldCheck, Info, Trash2 } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp, fmtN } from '@lacakin/core/data'
import { PRESETS, routePoints, fetchRoadKm } from '@lacakin/core/planning'
import { parseHistory, backtestDay, summarizeBacktest, backtestCsv, sampleHistoryCsv, VERDICT, BT, dayStamp } from '@lacakin/core/pilot'
import { downloadText } from '../../shared/utils/util.js'
import { templateSpecs } from '@lacakin/core/ingest'
import { TemplateButtons, UploadNote, useTableUpload } from '../../shared/components/TableFile.jsx'
import { TABLE_ACCEPT } from '../../shared/utils/sheet.js'

// hasil terakhir disimpan di modul agar tidak hilang saat pindah layar (tidak disimpan ke penyimpanan browser)
let last = { hist: null, run: null }
const pct = (x) => `${fmtN(x * 100, 1)}%`

export default function Backtest() {
  const { vehicles, vendors, P, locations, roads } = useApp()
  const fileRef = useRef(null), stop = useRef(false)
  const [hist, setHist0] = useState(last.hist) // { name, simulated, parsed }
  const [run, setRun0] = useState(last.run)    // { status, done, total, results, summary, roadDays, estDays, error }
  const setHist = (h) => { last.hist = h; setHist0(h) }
  const setRun = (r) => { last.run = r; setRun0(r) }
  const name = (id) => vendors.find((v) => v.id === id)?.name.replace(/^Vendor /, '') ?? id

  const load = (text, nm, simulated) => {
    const parsed = parseHistory(text, { locations: locations.items, vehicles, vendors })
    setHist({ name: nm, simulated, parsed }); setRun(null)
  }
  const up = useTableUpload((text, nm) => load(text, nm, false))
  const onFile = up.read
  const tplSpec = useMemo(() => templateSpecs({ vehicles, vendors }).riwayat, [vehicles, vendors])

  const start = async () => {
    const days = Object.keys(hist.parsed.days).sort()
    stop.current = false
    const env = { vehicles, vendors, cost: P.ctx.cost, relFrac: P.ctx.relFrac, weights: PRESETS.biaya }
    const results = []
    let roadDays = 0, estDays = 0, error = null
    setRun({ status: 'jalan', done: 0, total: days.length, results })
    for (const d of days) {
      if (stop.current) { setRun({ status: 'berhenti', done: results.length, total: days.length, results, summary: summarizeBacktest(results), roadDays, estDays }); return }
      const items = hist.parsed.days[d]
      let km
      if (roads.mode !== 'mati' && !error) { // jarak jalan bila mesin rute aktif; bila gagal, sisa hari memakai garis lurus x 1,3
        try { km = (await fetchRoadKm(routePoints(items.map((x) => x.order)))).km } catch (e) { error = e.message }
      }
      km ? roadDays++ : estDays++
      results.push(backtestDay(d, items, { ...env, km }))
      setRun({ status: 'jalan', done: results.length, total: days.length, results: [...results] })
      await new Promise((r) => setTimeout(r, 0)) // beri kesempatan layar bergerak di antara hari
    }
    setRun({ status: 'selesai', done: results.length, total: days.length, results, summary: summarizeBacktest(results), roadDays, estDays, error })
  }

  const p = hist?.parsed, errs = p?.rows.filter((r) => r.level === 'error') ?? [], warns = p?.rows.filter((r) => r.level === 'warn') ?? []
  const s = run?.summary, v = s && VERDICT[s.verdict.code]
  const nDays = p ? Object.keys(p.days).length : 0

  return (
    <FoldCard id="backtest" className="bt-card" icon={History} eyebrow="Sebelum pilot · opsional" title="Uji mundur dengan riwayat"
      meta={run?.status === 'selesai' && v ? v.label : hist ? hist.name : 'Belum dijalankan'} defaultOpen={!!hist}>
      <div className="sh-body">
        <p>Jalankan Lacakin pada riwayat beberapa minggu dan bandingkan dengan keputusan nyata tiap hari.</p>
        <div className="sh-act">
          <button className="btn primary" onClick={() => fileRef.current?.click()} disabled={run?.status === 'jalan'}><FileUp size={14} /> Unggah riwayat</button>
          <input ref={fileRef} type="file" accept={TABLE_ACCEPT} hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = '' }} />
          <TemplateButtons spec={tplSpec} />
          <button className="btn" onClick={() => load(sampleHistoryCsv({ vehicles, vendors }), 'Riwayat contoh 20 hari kerja', true)} disabled={run?.status === 'jalan'}>Isi riwayat contoh (simulasi)</button>
          {hist && run?.status !== 'jalan' && <button className="btn" onClick={() => { setHist(null); setRun(null) }}><Trash2 size={14} /> Hapus</button>}
        </div>
        <UploadNote note={up.note} />
        <HowTo label="Syarat lolos dan kolom berkas">
          <p>Jalankan Lacakin pada riwayat beberapa minggu, lalu bandingkan usulannya dengan <b>keputusan nyata</b> tiap hari. Hipotesis lolos bila biaya per order turun minimal {BT.PASS * 100}% <b>tanpa</b> menambah order telat atau pelanggaran batas, dan model biaya cocok dengan biaya aktual (selisih paling besar ±{BT.CALIB_MAX_BIAS * 100}%).</p>
          <p>Kolom (Excel atau CSV): <code>tanggal</code>, kolom order seperti unggahan biasa (<code>tujuan</code>, <code>kode_lokasi</code>, atau <code>tujuan_lat</code>/<code>tujuan_lng</code>), <code>pelaksana</code>, dan <code>biaya_aktual</code> (Rupiah; boleh kosong, tetapi tanpa itu model biaya tidak bisa dicek).</p>
        </HowTo>
        {hist && <p className="sh-src"><b>{hist.name}</b> · {nDays} hari · {fmtN(p.counts.ok - p.counts.noExecutor)} order dibandingkan · {fmtN(p.counts.withCost)} dengan biaya aktual{hist.simulated && <span className="pill gray">SIMULASI</span>}</p>}
        {p?.fatal && <div className="banner"><TriangleAlert size={16} /><span>{p.fatal}</span></div>}
        {errs.length > 0 && <div className="banner"><TriangleAlert size={16} /><span><b>{errs.length} baris ditolak</b>: {errs.slice(0, 4).map((e) => `baris ${e.line} (${e.issues[0]})`).join('; ')}{errs.length > 4 ? '…' : ''}</span></div>}
        {warns.length > 0 && <p className="fine"><Info size={10} style={{ verticalAlign: -1 }} /> {warns.length} baris dengan catatan: {warns.slice(0, 3).map((e) => `baris ${e.line} (${e.issues.at(-1)})`).join('; ')}{warns.length > 3 ? '…' : ''}</p>}
        {hist?.simulated && <p className="fine"><Info size={10} style={{ verticalAlign: -1 }} /> Riwayat contoh dibuat dari rencana manual dengan sebagian order dialihkan ke vendor, dan biaya aktualnya dibuat dari model ditambah derau. Karena itu kalibrasinya pasti terlihat cocok: <b>hasil ini hanya menguji alatnya, bukan bukti penghematan.</b></p>}
        {nDays > 0 && (
          <div className="sh-act">
            {run?.status === 'jalan'
              ? <button className="btn" onClick={() => { stop.current = true }}><Square size={14} /> Hentikan ({run.done}/{run.total} hari)</button>
              : <button className="btn primary" onClick={start}><Play size={14} /> Jalankan uji mundur ({nDays} hari)</button>}
            <span className="sh-state">Jarak: {roads.mode === 'mati' ? 'garis lurus × 1,3 (ROUTING_URL belum diisi)' : roads.mode === 'galat' ? 'garis lurus × 1,3 (mesin rute gagal)' : `jalan (OSRM${roads.host ? ` · ${roads.host}` : ''})`} · usulan memakai skenario Biaya terendah</span>
          </div>
        )}
      </div>

      {run && run.results.length > 0 && (
        <>
          {s && (
            <div className={`de-verdict ${v.tone === 'good' ? 'good' : v.tone === 'crit' ? 'crit' : 'warn'} sh-verdict`}>
              {v.tone === 'good' ? <ShieldCheck size={20} aria-hidden="true" /> : <TriangleAlert size={20} aria-hidden="true" />}
              <div>
                <b>{v.title(s)}{hist.simulated ? ' · SIMULASI' : ''}</b>
                <span>{s.days} hari, {fmtN(s.n)} order; {fmtN(s.same)} order sama persis dengan keputusan nyata.{run.status === 'berhenti' ? ' Dihentikan sebelum semua hari selesai.' : ''}</span>
                {s.verdict.reasons.map((r) => <span key={r}>{r}</span>)}
                {run.estDays > 0 && roads.mode !== 'mati' && <span>{run.estDays} hari memakai garis lurus × 1,3{run.error ? ` (${run.error})` : ''}.</span>}
              </div>
            </div>
          )}
          {!s && <div className="sh-empty">Menghitung hari {run.done} dari {run.total}…</div>}
          {s && (
            <>
              <div className="sh-table" role="table" aria-label="Ringkasan uji mundur">
                <div className="sh-row h" role="row"><span role="columnheader">Ukuran (menurut model)</span><span role="columnheader">Keputusan nyata</span><span role="columnheader">Usulan Lacakin</span><span role="columnheader">Selisih</span></div>
                <Row k="Biaya operasional" a={s.act.cost} b={s.prop.cost} f={fmtJt} />
                <Row k="Biaya per order" a={s.perOrderAct} b={s.perOrderProp} f={fmtRp} />
                <Row k="Order terlambat" a={s.act.late} b={s.prop.late} f={(n) => n} />
                <Row k="Pelanggaran batas keras" a={s.act.violations} b={s.prop.violations} f={(n) => n} />
                <Row k="Order ke vendor" a={s.act.nVendor} b={s.prop.nVendor} f={(n) => n} neutral />
                <Row k="Jarak kosong armada sendiri (km)" a={s.act.emptyKm} b={s.prop.emptyKm} f={(n) => fmtN(n)} />
              </div>
              <div className="sh-diffh"><b>Kalibrasi model biaya</b><span className="sh-state">order dengan biaya aktual, dihitung pada keputusan nyata</span></div>
              <div className="sh-table" role="table" aria-label="Kalibrasi model biaya">
                <div className="sh-row h" role="row"><span role="columnheader">Kelompok</span><span role="columnheader">Biaya aktual</span><span role="columnheader">Biaya model</span><span role="columnheader">Selisih rata (galat per order)</span></div>
                {[['Semua', s.calib], ['Armada sendiri', s.calib.own], ['Vendor', s.calib.vendor]].map(([k, c]) => (
                  <div className="sh-row" role="row" key={k}>
                    <span role="cell">{k} <small className="bt-n">· {fmtN(c.n)} order</small></span>
                    <span role="cell" className="mono">{c.n ? fmtJt(c.actual) : '–'}</span>
                    <span role="cell" className="mono">{c.n ? fmtJt(c.model) : '–'}</span>
                    <span role="cell" className={`mono ${c.bias != null && Math.abs(c.bias) > BT.CALIB_MAX_BIAS ? 'crit' : ''}`}>{c.bias == null ? '–' : `${c.bias > 0 ? '+' : ''}${pct(c.bias)} (${pct(c.wape)})`}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="sh-diffh">
            <b>Per hari</b>
            {s && <button className="btn" onClick={() => downloadText(`uji-mundur-${dayStamp()}.csv`, backtestCsv(run.results, name))}><FileDown size={14} /> Unduh CSV per order</button>}
          </div>
          <div className="sh-table" role="table" aria-label="Hasil per hari">
            <div className="sh-d h" role="row"><span role="columnheader">Tanggal</span><span role="columnheader">Biaya nyata → usulan</span><span role="columnheader">Hemat</span><span role="columnheader">Telat nyata → usulan</span></div>
            {run.results.map((r) => {
              const sv = r.act.cost ? (r.act.cost - r.prop.cost) / r.act.cost : 0
              return (
                <div className="sh-d" role="row" key={r.day}>
                  <span role="cell"><b>{r.day}</b><small>{r.n} order</small></span>
                  <span role="cell" className="mono">{fmtJt(r.act.cost)} → {fmtJt(r.prop.cost)}</span>
                  <span role="cell" className={`mono ${sv > 0 ? 'good' : sv < 0 ? 'crit' : ''}`}>{pct(sv)}</span>
                  <span role="cell" className={`mono ${r.prop.late > r.act.late ? 'crit' : ''}`}>{r.act.late} → {r.prop.late}</span>
                </div>
              )
            })}
          </div>
          <p className="fine" style={{ margin: '10px 16px 16px' }}><Info size={10} style={{ verticalAlign: -1 }} /> Keputusan nyata dan usulan dihitung dengan model biaya, tarif vendor, asumsi biaya, dan jarak yang sama, jadi selisihnya adil tetapi tetap perkiraan. Angka penghematan baru layak dipakai bila kalibrasi lolos: model biaya cocok dengan tagihan dan biaya armada yang sebenarnya.</p>
        </>
      )}
    </FoldCard>
  )
}

function Row({ k, a, b, f, low = true, neutral = false }) {
  const better = low ? b <= a : b >= a
  return (
    <div className="sh-row" role="row"><span role="cell">{k}</span><span role="cell" className="mono">{f(a)}</span><span role="cell" className="mono">{f(b)}</span>
      <span role="cell" className={`mono ${a === b || neutral ? '' : better ? 'good' : 'crit'}`}>{Math.round(a) === Math.round(b) ? 'sama' : `${b - a > 0 ? '+' : '−'}${f(Math.abs(b - a))}`}</span></div>
  )
}
