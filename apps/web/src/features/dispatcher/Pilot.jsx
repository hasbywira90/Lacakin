// Pilot bayangan (Tahap 3): langkah harian dispatcher, kartu nilai hipotesis dari data nyata, dan putusan menurut aturan
// keputusan. Semua angka dari @lacakin/core/pilot; halaman ini hanya menampilkan dan mencatat status manual H4/H5.
import { useMemo, useState } from 'react'
import { ClipboardCheck, CircleCheck, Circle, ChevronRight, Download, ShieldAlert, Flag, Scale } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { fmtJt, fmtN } from '@lacakin/core/data'
import { PILOT, BT, H_LABEL, RULES, MANUAL_STATUS, pilotSummary, dayProgress, todayChecklist, pilotDays, pilotCsv, download, dayStamp } from '@lacakin/core/pilot'

const pct = (x, d = 1) => (x == null ? '—' : `${fmtN(x * 100, d)}%`)
const tone = (code) => ({ lolos: 'good', gagal: 'crit', melanggar: 'crit', 'abu-abu': 'warn', 'belum-kalibrasi': 'warn' }[code] ?? 'gray')
const dateTxt = (day) => new Date(day + 'T00:00').toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' })
const DAY_STATUS = { lengkap: ['good', 'Lengkap'], sebagian: ['warn', 'Sebagian'], kosong: ['crit', 'Tanpa data'], 'hari-ini': ['blue', 'Hari ini'], nanti: ['gray', 'Nanti'] }

function StartPilot({ pilot, today, onSave, onCancel }) {
  const [start, setStart] = useState(pilot?.start ?? today)
  const [weeks, setWeeks] = useState(pilot?.weeks ?? 4)
  return (
    <div className="pl-form">
      <label>Mulai <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <label>Lama
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{PILOT.WEEKS.map((w) => <option key={w} value={w}>{w} minggu</option>)}</select>
      </label>
      <button className="btn primary" disabled={!start} onClick={() => onSave({ ...(pilot ?? {}), start, weeks }, pilot ? `Periode pilot diubah: mulai ${start}, ${weeks} minggu` : `Pilot bayangan dimulai ${start}, ${weeks} minggu`)}>
        <Flag size={14} /> {pilot ? 'Simpan periode' : 'Mulai pilot'}
      </button>
      {onCancel && <button className="btn" onClick={onCancel}>Batal</button>}
    </div>
  )
}

function ManualH({ id, title, test, value, onSave }) {
  const [status, setStatus] = useState(value.status)
  const [note, setNote] = useState(value.note)
  const dirty = status !== value.status || note !== value.note
  return (
    <div className={`pl-h ${tone(value.status)}`}>
      <div className="pl-h-top"><b>{id}. {title}</b><span className={`pill ${tone(value.status)}`}>{H_LABEL[value.status]}</span></div>
      <HowTo label="Syarat lolos" className="pl-test">{test} Tidak bisa diukur aplikasi; dicatat tim setelah percakapan dengan pelanggan.</HowTo>
      <div className="pl-manual">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={`Status ${id}`}>{MANUAL_STATUS.map((s) => <option key={s} value={s}>{H_LABEL[s]}</option>)}</select>
        <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Bukti singkat (siapa, kapan, apa katanya)" aria-label={`Catatan ${id}`} />
        <button className="btn" disabled={!dirty} onClick={() => onSave({ status, note })}>Simpan</button>
      </div>
    </div>
  )
}

export default function Pilot() {
  const { decisions, pilot, savePilot, today, source, frozen, actual, go, vendors } = useApp()
  const [editing, setEditing] = useState(false)
  const [sim, setSim] = useState(false)
  const nameOf = (id) => vendors.find((v) => v.id === id)?.name.replace(/^Vendor /, '') ?? id ?? '—'
  const steps = useMemo(() => todayChecklist({ day: today, source, proposal: frozen, actual, records: decisions }), [today, source, frozen, actual, decisions])
  const sum = useMemo(() => (pilot ? pilotSummary(decisions, pilot, { today, includeSimulated: sim }) : null), [decisions, pilot, today, sim])
  const days = useMemo(() => (pilot ? dayProgress(decisions, pilot, { today, includeSimulated: sim }) : []), [decisions, pilot, today, sim])

  if (!pilot || editing) {
    return (
      <section className="card">
        <div className="ch"><ClipboardCheck size={16} color="#64748B" /><div><div className="eyebrow">Tahap 3</div><div className="ttl">Pilot bayangan</div></div></div>
        <div className="sh-body">
          <p>Selama {PILOT.WEEKS[0]}–{PILOT.WEEKS.at(-1)} minggu dispatcher membuka Lacakin tiap pagi, menyetujui usulan (dibekukan), lalu <b>tetap memutuskan sendiri</b>. Sore hari keputusan nyata dan biaya aktualnya diunggah di Mode Bayangan, dan order yang berbeda diberi alasan.</p>
          <p>Hasilnya menilai hipotesis H1–H5 hanya dari data nyata dalam periode ini, lalu memilih satu dari empat aturan keputusan yang sudah ditetapkan sejak awal.</p>
          <StartPilot pilot={pilot} today={today} onSave={(p, text) => { savePilot(p, text); setEditing(false) }} onCancel={pilot ? () => setEditing(false) : null} />
        </div>
      </section>
    )
  }

  const all = pilotDays(pilot), dayNo = all.filter((d) => d <= today).length
  const s = sum, o = s.outcome
  const outTone = { lanjut: 'good', 'sumber-uang': 'warn', proses: 'warn', produk: 'crit' }[o.id] ?? 'warn'

  return (
    <>
      <section className="card">
        <div className="ch"><ClipboardCheck size={16} color="#64748B" /><div><div className="eyebrow">Pilot bayangan · {dateTxt(pilot.start)} s.d. {dateTxt(s.end)}</div><div className="ttl">{s.over ? 'Periode pilot selesai' : today < pilot.start ? 'Pilot belum mulai' : `Hari kerja ${dayNo} dari ${all.length}`}</div></div>
          <div className="right pl-head-act">
            <label className="pl-sim"><input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} /> Pratinjau dengan data simulasi</label>
            <button className="btn" onClick={() => setEditing(true)}>Ubah periode</button>
            <button className="btn" disabled={!s.n} onClick={() => download(`pilot-${dayStamp()}.csv`, pilotCsv(s, nameOf))}><Download size={14} /> Unduh laporan</button>
          </div>
        </div>
        {s.simulated && <div className="banner pl-b"><ShieldAlert size={16} /><span><b>Pratinjau berisi data simulasi.</b> Putusan di bawah hanya untuk mencoba halaman ini; matikan pratinjau untuk melihat hasil pilot yang sebenarnya.</span></div>}
        {sim && !s.simulated && <div className="banner pl-b"><ShieldAlert size={16} /><span>Belum ada catatan simulasi dalam periode ini. Pakai <b>Isi contoh simulasi</b> di Mode Bayangan untuk mencoba halaman ini.</span></div>}

        <div className="pl-today">
          <b>Langkah hari ini · {dateTxt(today)}</b>
          <ol>
            {steps.map((st) => (
              <li key={st.id} className={st.done ? 'done' : ''}>
                {st.done ? <CircleCheck size={16} className="good" aria-label="sudah" /> : <Circle size={16} aria-label="belum" />}
                <span><b>{st.label}</b><small>{st.detail}</small></span>
                {!st.done && <button className="btn" onClick={() => go(st.tab)}>Buka <ChevronRight size={13} /></button>}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="card">
        <div className="ch"><Scale size={16} color="#64748B" /><div><div className="eyebrow">Aturan keputusan · {fmtN(s.n)} order dibandingkan dalam {s.days.length} hari</div><div className="ttl">Putusan saat ini</div></div></div>
        <div className={`de-verdict ${outTone} pl-verdict`}><Flag size={20} aria-hidden="true" /><div><b>{s.simulated ? 'SIMULASI · ' : ''}{o.label}</b><span>{o.when}</span></div></div>
        <HowTo label="Arti keempat putusan" className="pl-howto"><div className="pl-rules">{RULES.map((r) => <div key={r.id} className={o.id === r.id ? 'on' : ''}><b>{r.label}</b><span>{r.when}</span></div>)}</div></HowTo>
      </section>

      <section className="card">
        <div className="ch"><div><div className="eyebrow">Hipotesis · hanya data nyata dalam periode pilot{sim ? ' (pratinjau: termasuk simulasi)' : ''}</div><div className="ttl">Kartu nilai</div></div></div>
        <div className="pl-hs">
          <div className={`pl-h ${tone(s.h1.code)}`}>
            <div className="pl-h-top"><b>H1. Data dispatch nyata masuk</b><span className={`pill ${tone(s.h1.code)}`}>{H_LABEL[s.h1.code]}</span></div>
            <HowTo label="Syarat lolos" className="pl-test">Lolos bila minimal {BT.MIN_DAYS} hari kerja punya keputusan nyata yang dibandingkan.</HowTo>
            <div className="pl-big">{s.h1.days}<small> / {BT.MIN_DAYS} hari</small></div>
          </div>

          <div className={`pl-h ${tone(s.h2.code)}`}>
            <div className="pl-h-top"><b>H2. Usulan lebih murah</b><span className={`pill ${tone(s.h2.code)}`}>{H_LABEL[s.h2.code]}</span></div>
            <HowTo label="Syarat lolos" className="pl-test">Lolos bila biaya per order turun ≥ {BT.PASS * 100}%, gagal bila &lt; {BT.FAIL * 100}%; tidak sah bila usulan menambah order telat; model harus meleset ≤ ±{BT.CALIB_MAX_BIAS * 100}% dari biaya aktual (minimal {BT.MIN_CALIB} order).</HowTo>
            <div className={`pl-big ${s.h2.saving >= 0 ? 'good' : 'crit'}`}>{pct(s.h2.savingPct)}<small> {s.h2.saving >= 0 ? 'lebih hemat' : 'lebih mahal'} · {fmtJt(Math.abs(s.h2.saving))}</small></div>
            <dl className="pl-dl">
              <div><dt>Order dibandingkan</dt><dd>{fmtN(s.n)} / {BT.MIN_ORDERS}</dd></div>
              <div><dt>Telat: usulan vs nyata</dt><dd>{s.h2.late.rec} vs {s.h2.late.base}</dd></div>
              <div><dt>Order dengan biaya aktual</dt><dd>{s.h2.calib.n} / {BT.MIN_CALIB}</dd></div>
              <div title="Plus berarti model biaya lebih mahal dari tagihan nyata, minus berarti lebih murah"><dt>Model vs biaya aktual (+ = model lebih mahal)</dt><dd>{s.h2.calib.bias == null ? '—' : `${s.h2.calib.bias >= 0 ? '+' : ''}${pct(s.h2.calib.bias)}`}</dd></div>
            </dl>
            {s.h2.reasons.map((r) => <p className="pl-why" key={r}>{r}</p>)}
          </div>

          <div className={`pl-h ${tone(s.h3.code)}`}>
            <div className="pl-h-top"><b>H3. Dispatcher menyetujui usulan</b><span className={`pill ${tone(s.h3.code)}`}>{H_LABEL[s.h3.code]}</span></div>
            <HowTo label="Syarat lolos" className="pl-test">Disetujui = keputusan nyata sama dengan usulan, atau berbeda tetapi dispatcher menilai usulannya masuk akal. Lolos ≥ {PILOT.H3_PASS * 100}%, gagal &lt; {PILOT.H3_FAIL * 100}%, dinilai setelah {PILOT.MIN_JUDGED} order (ambang jumlah ini asumsi tim).</HowTo>
            <div className="pl-big">{pct(s.h3.rate, 0)}<small> {s.h3.accepted} dari {s.h3.judged} order dinilai</small></div>
            <dl className="pl-dl">
              <div><dt>Sama persis</dt><dd>{s.h3.same}</dd></div>
              <div><dt>Berbeda</dt><dd>{s.h3.differing}</dd></div>
              <div><dt>Belum diberi alasan</dt><dd className={s.h3.pending ? 'warn' : ''}>{s.h3.pending}</dd></div>
            </dl>
            {s.h3.reasons.length > 0 && (
              <div className="pl-reasons" aria-label="Alasan keputusan berbeda">
                {s.h3.reasons.map((r) => (
                  <div key={r.id}><span>{r.label}</span><i style={{ width: `${(r.n / s.h3.differing) * 100}%` }} aria-hidden="true" /><b>{r.n}</b></div>
                ))}
              </div>
            )}
            {s.h3.pending > 0 && <button className="btn" onClick={() => go('shadow')}>Beri alasan di Mode Bayangan <ChevronRight size={13} /></button>}
          </div>

          <ManualH id="H4" title="Pelanggan mau membayar" test="Lolos bila pelanggan bersedia membayar dengan tarif mendekati tarif impas setelah melihat laporan selisih." value={s.h4} onSave={(v) => savePilot({ ...pilot, h4: v }, `H4 dicatat: ${H_LABEL[v.status]}${v.note ? ` (${v.note})` : ''}`)} key={`h4-${s.h4.status}-${s.h4.note}`} />
          <ManualH id="H5" title="Penjelasan AI berguna" test="Lolos bila minimal 4 dari 5 dispatcher menyebut penjelasan rekomendasi membantu. Tidak ikut aturan keputusan." value={s.h5} onSave={(v) => savePilot({ ...pilot, h5: v }, `H5 dicatat: ${H_LABEL[v.status]}${v.note ? ` (${v.note})` : ''}`)} key={`h5-${s.h5.status}-${s.h5.note}`} />
        </div>
      </section>

      <FoldCard id="pilotdays" eyebrow="Per hari kerja" title="Kelengkapan data pilot" meta={`${days.filter((d) => d.status === 'lengkap').length} lengkap · ${days.filter((d) => d.status === 'sebagian').length} sebagian · ${days.filter((d) => d.status === 'kosong').length} tanpa data`}>
        <div className="sh-table pl-days" role="table" aria-label="Kelengkapan data per hari">
          <div className="pl-d h" role="row"><span role="columnheader">Hari</span><span role="columnheader">Status</span><span role="columnheader">Order</span><span role="columnheader">Sama</span><span role="columnheader">Selisih</span><span role="columnheader">Biaya aktual</span><span role="columnheader">Alasan</span></div>
          {days.map((d) => {
            const [t, l] = DAY_STATUS[d.status]
            return (
              <div className={`pl-d ${d.status === 'nanti' ? 'later' : ''}`} role="row" key={d.day}>
                <span role="cell">{dateTxt(d.day)}{d.n > 0 && !d.frozen && <small>usulan tidak dibekukan</small>}</span>
                <span role="cell"><span className={`pill ${t}`}>{l}</span></span>
                <span role="cell" className="mono">{d.n || '—'}</span>
                <span role="cell" className="mono">{d.n ? d.same : '—'}</span>
                <span role="cell" className={`mono ${d.saving >= 0 ? 'good' : 'crit'}`}>{d.n ? pct(d.baseline ? d.saving / d.baseline : 0) : '—'}</span>
                <span role="cell" className="mono">{d.n ? `${d.withCost}/${d.n}` : '—'}</span>
                <span role="cell" className="mono">{d.differing ? `${d.judged}/${d.differing}` : d.n ? '—' : ''}</span>
              </div>
            )
          })}
        </div>
        <HowTo>Selisih = biaya model keputusan nyata dikurangi biaya model usulan, dibagi biaya model keputusan nyata. Hari tanpa data tidak ikut dihitung; hari Minggu tidak termasuk.</HowTo>
      </FoldCard>

    </>
  )
}
