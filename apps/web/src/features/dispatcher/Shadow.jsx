import { Fragment, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, FileUp, FileDown, ShieldCheck, TriangleAlert, Trash2, Lock, Check } from 'lucide-react'
import { useApp, HowTo } from '../../shared/components/ui.jsx'
import { fmtJt, fmtRp, fmtN } from '@lacakin/core/data'
import { compareShadow, shadowCsv, dayStamp, FEEDBACK_REASONS, reasonLabel } from '@lacakin/core/pilot'
import { downloadText } from '../../shared/utils/util.js'
import { templateSpecs } from '@lacakin/core/ingest'
import { TemplateButtons, UploadNote, useTableUpload } from '../../shared/components/TableFile.jsx'
import { TABLE_ACCEPT } from '../../shared/utils/sheet.js'
import Backtest from './Backtest.jsx'

// penilaian dispatcher untuk satu order yang keputusannya berbeda dari usulan (ukuran H3 pilot)
function FeedbackRow({ rec, onSave }) {
  const fb = rec.feedback
  const [ok, setOk] = useState(fb ? fb.reasonable : null)
  const [reason, setReason] = useState(fb?.reason ?? '')
  const [note, setNote] = useState(fb?.note ?? '')
  const dirty = ok !== (fb ? fb.reasonable : null) || reason !== (fb?.reason ?? '') || note !== (fb?.note ?? '')
  const valid = ok !== null && reason && (reason !== 'lain' || note.trim())
  return (
    <div className="sh-fb" role="group" aria-label={`Penilaian usulan untuk ${rec.orderId}`}>
      <span className="sh-fb-q">Usulan Lacakin untuk order ini masuk akal?</span>
      <div className="seg flat">
        <button type="button" className={ok === true ? 'on' : ''} aria-pressed={ok === true} onClick={() => setOk(true)}>Masuk akal</button>
        <button type="button" className={ok === false ? 'on' : ''} aria-pressed={ok === false} onClick={() => setOk(false)}>Tidak</button>
      </div>
      <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Alasan keputusan nyata berbeda">
        <option value="">Kenapa memilih yang lain?</option>
        {FEEDBACK_REASONS.map((x) => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}
      </select>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={reason === 'lain' ? 'Catatan (wajib untuk Lainnya)' : 'Catatan (opsional)'} aria-label="Catatan" />
      <button type="button" className="btn" disabled={!valid || !dirty} onClick={() => onSave(rec, { reasonable: ok, reason, note })}><Check size={13} /> Simpan</button>
      {fb && !dirty && <small className="sh-fb-done">Dinilai {fb.by}: {fb.reasonable ? 'masuk akal' : 'tidak masuk akal'} · {reasonLabel(fb.reason)}</small>}
    </div>
  )
}

export default function Shadow() {
  const S = useApp()
  const { shadow, setShadow, actual, loadActual, clearActual, plan, orders, vehicles, vendors, today, frozen, compareAssign, decisions, setFeedback } = S
  const fileRef = useRef(null)
  const [res, setRes] = useState(null)
  const [only, setOnly] = useState(true)
  const name = (id) => vendors.find((v) => v.id === id)?.name.replace(/^Vendor /, '') ?? id
  const { cost, km } = S.P.ctx
  const cmp = useMemo(() => (compareAssign && actual ? compareShadow({ orders, fleet: vehicles, vendors, cost, km }, compareAssign, actual.assign) : null), [compareAssign, actual, orders, vehicles, vendors, cost, km])
  const recOf = useMemo(() => Object.fromEntries(decisions.filter((d) => d.day === today).map((d) => [d.orderId, d])), [decisions, today])
  const canJudge = actual && !actual.simulated // penilaian hanya untuk keputusan nyata, bukan contoh simulasi
  const up = useTableUpload((text, name) => setRes(loadActual(text, name)))
  const onFile = up.read
  const tplSpec = useMemo(() => templateSpecs({ vehicles, vendors, orders }).keputusan, [vehicles, vendors, orders])
  const errs = res?.rows.filter((r) => r.level === 'error') ?? []
  const warns = res?.rows.filter((r) => r.level === 'warn' && r.issue.startsWith('biaya_aktual')) ?? []
  const diffs = cmp ? cmp.diffs.filter((d) => !only || !d.same) : []
  const Row = ({ k, a, b, f, low = true }) => { const better = low ? b <= a : b >= a; return (
    <div className="sh-row" role="row"><span role="cell">{k}</span><span role="cell" className="mono">{f(a)}</span><span role="cell" className="mono">{f(b)}</span><span role="cell" className={`mono ${a === b ? '' : better ? 'good' : 'crit'}`}>{a === b ? 'sama' : `${b - a > 0 ? '+' : '−'}${f(Math.abs(b - a))}`}</span></div>) }

  return (
    <>
      <section className={`card shadow-card ${shadow ? 'on' : ''}`}>
        <div className="ch"><Eye size={16} color="#64748B" /><div><div className="eyebrow">Pilot tanpa risiko</div><div className="ttl">Mode bayangan</div></div></div>
        <div className="sh-body">
          <p>Lacakin menyusun usulan, tetapi <b>tidak mengubah operasional</b>: persetujuan hanya dicatat, tidak dikirim ke driver.</p>
          <button className={`btn ${shadow ? '' : 'primary'}`} onClick={() => setShadow(!shadow)} aria-pressed={shadow}>{shadow ? <><EyeOff size={14} /> Matikan mode bayangan</> : <><Eye size={14} /> Nyalakan mode bayangan</>}</button>
          <span className={`sh-state ${shadow ? 'on' : ''}`}><ShieldCheck size={13} /> {shadow ? 'Menyala: usulan tidak dikirim ke driver' : 'Mati: persetujuan diteruskan ke driver'}</span>
        </div>
      </section>

      <section className="card">
        <div className="ch"><FileUp size={16} color="#64748B" /><div><div className="eyebrow">Masuk data</div><div className="ttl">Keputusan nyata dispatcher</div></div></div>
        <div className="sh-body">
          <p>Unggah keputusan yang benar-benar dijalankan hari ini (siapa mengantar order apa, dan biayanya bila ada).</p>
          <div className="sh-act">
            <button className="btn primary" onClick={() => fileRef.current?.click()}><FileUp size={14} /> Unggah keputusan nyata</button>
            <input ref={fileRef} type="file" accept={TABLE_ACCEPT} hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = '' }} />
            <TemplateButtons spec={tplSpec} />
            {actual && <button className="btn" onClick={() => { clearActual(); setRes(null) }}><Trash2 size={14} /> Hapus</button>}
          </div>
          <UploadNote note={up.note} />
          <HowTo label="Cara mengisi">Unggah berkas Excel atau CSV berisi <code>order_id</code>, <code>pelaksana</code> (kode kendaraan, kode vendor, atau nama vendor), dan opsional <code>biaya_aktual</code> (tagihan atau biaya sebenarnya, rupiah). Order tanpa pelaksana dilewati. Biaya aktual dipakai untuk memeriksa apakah model biaya Lacakin cocok dengan tagihan.</HowTo>
          {actual && <p className="sh-src"><b>{actual.name}</b> · {Object.keys(actual.assign).length} order{Object.keys(actual.costs ?? {}).length ? ` · ${Object.keys(actual.costs).length} dengan biaya aktual` : ''}{actual.simulated && <span className="pill gray">SIMULASI</span>}</p>}
          {frozen
            ? <p className="sh-src"><Lock size={13} /> Dibandingkan dengan usulan yang disetujui {frozen.by} pukul {new Date(frozen.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} (skenario {frozen.scenario}); perubahan rencana sesudahnya tidak ikut dibandingkan.</p>
            : <p className="sh-src warn"><TriangleAlert size={13} /> Usulan hari ini belum disetujui, jadi dibandingkan dengan usulan terkini. Untuk pilot, setujui usulan di pagi hari agar dibekukan.</p>}
          {res?.fatal && <div className="banner"><TriangleAlert size={16} /><span>{res.fatal}</span></div>}
          {warns.length > 0 && <div className="banner"><TriangleAlert size={16} /><span><b>{warns.length} biaya aktual dilewati</b>: {warns.slice(0, 4).map((e) => `baris ${e.line}`).join(', ')}{warns.length > 4 ? '…' : ''}. Keputusannya tetap dihitung.</span></div>}
          {errs.length > 0 && <div className="banner"><TriangleAlert size={16} /><span><b>{errs.length} baris ditolak</b>: {errs.slice(0, 4).map((e) => `baris ${e.line} (${e.issue})`).join('; ')}{errs.length > 4 ? '…' : ''}</span></div>}
        </div>
      </section>

      {!cmp && <div className="card sh-empty">{actual ? 'Keputusan nyata yang diunggah tidak memuat satu pun order hari ini. Periksa order_id-nya, atau unggah order hari ini lebih dulu.' : 'Belum ada keputusan nyata. Unggah berkas Excel atau CSV, atau pakai contoh simulasi untuk melihat perbandingannya.'}</div>}
      {cmp && (
        <section className="card">
          <div className="ch"><Eye size={16} color="#64748B" /><div><div className="eyebrow">Usulan Lacakin vs keputusan nyata · {cmp.n} dari {cmp.nTotal} order</div><div className="ttl">Selisih biaya menurut model</div></div></div>
          <div className={`de-verdict ${cmp.saving >= 0 ? 'good' : 'crit'} sh-verdict`}>
            <ShieldCheck size={20} aria-hidden="true" />
            <div>
              <b>{cmp.saving >= 0 ? `Usulan Lacakin ${fmtJt(cmp.saving)} lebih hemat` : `Keputusan nyata ${fmtJt(-cmp.saving)} lebih hemat`}{cmp.act.total ? ` (${fmtN(Math.abs(cmp.savingPct) * 100, 1)}%)` : ''}</b>
              <span>{cmp.nSame} dari {cmp.n} order sama persis. {cmp.prop.late} order telat pada usulan, {cmp.act.late} pada keputusan nyata.{actual.simulated ? ' Keputusan nyata di sini adalah contoh simulasi, bukan data pelanggan.' : ''}</span>
            </div>
          </div>
          <div className="sh-table" role="table" aria-label="Perbandingan usulan dan keputusan nyata">
            <div className="sh-row h" role="row"><span role="columnheader">Ukuran</span><span role="columnheader">Keputusan nyata</span><span role="columnheader">Usulan Lacakin</span><span role="columnheader">Selisih</span></div>
            <Row k="Biaya total (operasional + penalti)" a={cmp.act.total} b={cmp.prop.total} f={fmtJt} />
            <Row k="Order terlambat" a={cmp.act.late} b={cmp.prop.late} f={(n) => n} />
            <Row k="Order ke vendor" a={cmp.act.nVendor} b={cmp.prop.nVendor} f={(n) => n} />
            <Row k="Jarak kosong armada sendiri (km)" a={cmp.act.emptyKm} b={cmp.prop.emptyKm} f={(n) => fmtN(n)} />
            <Row k="Pelanggaran constraint" a={cmp.act.violations} b={cmp.prop.violations} f={(n) => n} />
          </div>
          <div className="sh-diffh">
            <b>Order yang berbeda</b>
            <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Hanya yang berbeda ({cmp.n - cmp.nSame})</label>
            <button className="btn" onClick={() => downloadText(`bayangan-${dayStamp()}.csv`, shadowCsv(cmp, vendors))}><FileDown size={14} /> Unduh CSV</button>
          </div>
          <div className="sh-table" role="table" aria-label="Order yang berbeda">
            <div className="sh-d h" role="row"><span role="columnheader">Order</span><span role="columnheader">Nyata</span><span role="columnheader">Usulan</span><span role="columnheader">Biaya nyata → usulan</span></div>
            {diffs.slice(0, 40).map((d) => (
              <Fragment key={d.order.id}>
                <div className="sh-d" role="row">
                  <span role="cell"><b>{d.order.id}</b><small>{d.order.dest} · {fmtN(d.order.kg)} kg</small></span>
                  <span role="cell">{name(d.actual)}{d.lateActual && <em className="crit"> telat</em>}{actual.costs?.[d.order.id] != null && <small>aktual {fmtRp(actual.costs[d.order.id])}</small>}</span>
                  <span role="cell">{name(d.proposed)}{d.lateProposed && <em className="crit"> telat</em>}</span>
                  <span role="cell" className="mono">{fmtRp(d.costActual)} → {fmtRp(d.costProposed)}</span>
                </div>
                {canJudge && !d.same && recOf[d.order.id] && <FeedbackRow rec={recOf[d.order.id]} onSave={setFeedback} key={`${recOf[d.order.id].baselineDecision}|${recOf[d.order.id].feedback?.at ?? 0}`} />}
              </Fragment>
            ))}
            {!diffs.length && <div className="sh-empty">Semua keputusan sama dengan usulan.</div>}
            {diffs.length > 40 && <div className="sh-empty">Menampilkan 40 pertama; unduh CSV untuk semuanya.</div>}
          </div>
          <HowTo label="Seberapa akurat selisih ini">Kedua alokasi dihitung dengan model biaya dan tarif yang sama di konsol, jadi selisihnya adil tetapi tetap perkiraan, bukan tagihan. Bukti penghematan sebenarnya perlu biaya aktual dari pelanggan selama pilot.</HowTo>
        </section>
      )}
      <Backtest />
    </>
  )
}
