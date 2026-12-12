import { useEffect, useMemo, useRef, useState } from 'react'
import { Send, ArrowRight, X, RefreshCw, TriangleAlert, Trash2, FileText, Upload, ShieldAlert } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { useWeather } from '../../shared/hooks/useWeather.js'
import { useVision } from '../../shared/hooks/useVision.js'
import { predictRoutes, toBrief } from '@lacakin/core/predict.js'
import { COMPANY, activeCompanyId } from '@lacakin/core/data.js'
import { daySummary } from '@lacakin/core/dayEnd.js'
import { PRESETS } from '@lacakin/core/solver.js'
import { buildInboxCards } from './inboxCards.js'
import TarifFlow from './TarifFlow.jsx'
import DecisionCard from './DecisionCard.jsx'

const QUICK = ['Ringkas kondisi hari ini', 'Rute mana yang paling berisiko?', 'Apa risiko terbesar di proposal kita?', 'Apa saja dokumen yang kamu punya?']
const NAVMAP = { go_plan: 'plan', go_track: 'track', go_data: 'data', go_resources: 'resources' }

export function LakaAvatar({ size = 34, label = '' }) {
  return <img className="gk-av" src="/laka.png" alt={label} width={size} height={size} style={{ width: size, height: size }} />
}

// kutipan dokumen di bawah jawaban: klik untuk melihat potongan aslinya
function Sources({ items }) {
  const [open, setOpen] = useState(null)
  return (
    <div className="gk-src">
      <div className="gk-src-l"><FileText size={11} /> Sumber</div>
      {items.map((x) => (
        <div key={x.n}>
          <button className={open === x.n ? 'on' : ''} onClick={() => setOpen(open === x.n ? null : x.n)}>[{x.n}] {x.file.split('/').pop()} › {x.heading}</button>
          {open === x.n && <blockquote>{x.text}</blockquote>}
        </div>
      ))}
    </div>
  )
}

// kelola dokumen perusahaan yang boleh dibaca LAKA (disimpan di folder knowledge/ di server)
function DocsPanel({ onClose }) {
  const [docs, setDocs] = useState(null)
  const [err, setErr] = useState(null)
  const load = () => fetch(`/api/kb/list?co=${activeCompanyId()}`).then((r) => r.json()).then((j) => setDocs(j.docs ?? [])).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const call = async (path, body) => { const r = await fetch(`/api/kb/${path}?co=${activeCompanyId()}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Gagal (${r.status})`) }
  const upload = async (e) => {
    setErr(null)
    for (const f of [...e.target.files]) { try { await call('upload', { name: f.name, text: await f.text() }) } catch (x) { setErr(`${f.name}: ${x.message}`) } }
    e.target.value = ''; load()
  }
  const del = async (name) => { try { await call('delete', { name }); load() } catch (x) { setErr(x.message) } }
  const kb = (n) => (n > 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`)
  return (
    <aside className="gk-docs">
      <div className="gk-docs-h"><FileText size={15} /><b>Dokumen perusahaan</b><button className="iconbtn" onClick={onClose} aria-label="Tutup"><X size={15} /></button></div>
      <div className="gk-docs-warn"><ShieldAlert size={13} /> Saat Anda bertanya, potongan dokumen yang relevan dikirim ke penyedia LLM. Unggah hanya dokumen yang boleh dibagikan, dan anonimkan data klien.</div>
      <label className="btn primary gk-up"><Upload size={13} /> Unggah dokumen<input type="file" multiple accept=".md,.txt,.csv,.json,.html,.htm" onChange={upload} hidden /></label>
      <small>Format: md, txt, csv, json, html (maks 2 MB). PDF dan Word belum didukung.</small>
      {err && <div className="gk-warn err"><TriangleAlert size={13} /> {err}</div>}
      <div className="gk-docs-l">
        {!docs && !err && <small>Memuat…</small>}
        {docs?.map((d) => (
          <div className="gk-doc" key={d.name}>
            <FileText size={14} /><div><b>{d.name.split('/').pop()}</b><span>{d.tag === 'knowledge' ? 'Dokumen Anda' : d.tag === 'docs' ? 'Dokumentasi proyek' : 'README'} · {d.chunks} bagian · {kb(d.bytes)}</span></div>
            {d.deletable && <button className="iconbtn" title="Hapus" onClick={() => del(d.name.split('/').pop())}><Trash2 size={13} /></button>}
          </div>
        ))}
        {docs && !docs.length && <small>Belum ada dokumen.</small>}
      </div>
    </aside>
  )
}

export default function Laka() {
  const S = useApp()
  const { laka, plan, manual, scenario, approved, vendors, broken, log, go } = S
  const wx0 = useWeather()
  const cv = useVision()
  const wx = useMemo(() => ({ ...wx0, vision: cv.items }), [wx0, cv.items])
  const [text, setText] = useState('')
  const [showDocs, setShowDocs] = useState(false)
  const end = useRef(null)
  const busy = laka.chat.some((m) => m.loading)
  const cards = buildInboxCards(S)
  const dayInfo = daySummary(S)

  const ctx = useMemo(() => {
    const preds = predictRoutes(plan, wx)
    const wet = wx.rain.filter((r) => r.level)
    return {
      perusahaan: `${COMPANY.name} (${COMPANY.region})`,
      catatan: 'Semua data adalah simulasi; cuaca dari model prakiraan, bukan radar.',
      rencana: plan ? { skenario: scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label, disetujui: approved, order_armada_sendiri: plan.totals.nOwn, order_vendor: plan.totals.nVendor, biaya_total_rp: Math.round(plan.totals.total), biaya_manual_rp: manual ? Math.round(manual.totals.total) : null, emisi_kg_co2e: Math.round(plan.totals.co2) } : null,
      menunggu_keputusan: cards.map((c) => c.title),
      usulan_rencana_ulang: S.replan?.proposal ? { kondisi: S.replan.proposal.reasons, terlambat_sebelum: S.replan.proposal.before.late, terlambat_sesudah: S.replan.proposal.after.late, order_dipindah: S.replan.proposal.changes.length, driver_terdampak: S.replan.proposal.vehiclesTouched, catatan: 'usulan, menunggu persetujuan dispatcher' } : null,
      ringkasan_hari: dayInfo ? { skenario: dayInfo.label, selisih_vs_manual_rp: Math.round(dayInfo.diff), biaya_realisasi_rp: Math.round(dayInfo.today.actual), order_terlambat: dayInfo.today.late, usulan_besok: dayInfo.best.label, catatan: 'usulan awal, bukan keputusan; dihitung ulang besok dengan cuaca, macet, dan armada' } : null,
      kendaraan_rusak: broken,
      vendor: vendors.map((v) => ({ id: v.id, name: v.name, umur_tarif_hari: v.rateAgeDays, usang: v.rateAgeDays > 14, base: v.base, perKm: v.perKm, perKg: v.perKg, min: v.min, keandalan_persen: Math.round(v.reliability * 100) })),
      cuaca: wx.loading ? 'belum dimuat' : { titik_hujan: wet.map((r) => `${r.name}: ${r.level.label}`).slice(0, 6), laporan_banjir_24j: wx.floods.length, peringatan_bmkg: wx.alerts.slice(0, 2).map((a) => a.title) },
      cctv_ai: { catatan: cv.demo ? 'MODE DEMO: kejadian ini SIMULASI' : 'dugaan AI dari frame CCTV, belum tentu benar', kamera_terbaca: cv.items.length, bermasalah: cv.flagged.slice(0, 6).map((v) => ({ kamera: v.name, kondisi: v.info.headline, lalu_lintas: v.info.traffic, bukti: v.info.events[0]?.evidence ?? null })) },
      rute_berisiko: toBrief(preds).slice(0, 5).map((r) => ({ id: r.id, risiko: r.risiko, tambahan_menit: r.tambahan_menit, stop: r.stop.map((s) => `${s.tujuan} batas ${s.batas_jam}:00 tiba ${s.tiba_prakiraan} sisa ${s.sisa_waktu_jam} jam${s.hujan ? ', ' + s.hujan : ''}`) })),
    }
  }, [plan, manual, S.replan?.proposal, dayInfo?.best.key, dayInfo?.diff, wx, cv.flagged, cv.demo, cv.items.length, scenario, approved, vendors, broken, cards.length]) // eslint-disable-line

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [laka.chat.length, laka.chat.at(-1)?.loading, laka.chat.at(-1)?.flow?.step])

  const submit = (e) => { e?.preventDefault(); if (!text.trim() || busy) return; laka.send(text, ctx); setText('') }
  const act = (a) => (a.type === 'open_tarif' ? laka.openTarif(vendors.find((v) => v.id === a.vendorId)) : go(NAVMAP[a.type]))

  // aliran percakapan: avatar hanya di awal rangkaian pesan LAKA, tidak diulang di tiap kartu
  const items = [
    { key: 'hi', role: 'bot', node: <div className="gk-bub">{cards.length ? <>Ada <b>{cards.length} keputusan</b> menunggu Anda. Saya hanya mengusulkan; Anda yang memutuskan.</> : 'Tidak ada keputusan yang menunggu. Tanyakan soal rencana, tarif, rute, cuaca, atau isi dokumen perusahaan.'}</div> },
    ...cards.map((c) => ({ key: c.id, role: 'bot', node: <DecisionCard c={c} onDismiss={c.id !== 'plan' && c.id !== 'replan' ? () => S.decide(c.id, `${c.title}: ditunda`) : null} /> })),
    ...log.slice(0, 3).map((l, i) => ({ key: `log${i}`, role: 'sys', node: <><span className="mono">{l.t}</span> {l.text}</> })),
    ...laka.chat.map((m) => m.kind === 'tarif' ? { key: m.id, role: 'bot', node: <TarifFlow msg={m} /> }
      : m.role === 'user' ? { key: m.id, role: 'user', node: <div className="gk-bub">{m.text}</div> }
      : { key: m.id, role: 'bot', node: (
        <div className="gk-bub">
          {m.loading && <span className="gk-dots" role="status" aria-label="LAKA sedang menulis"><i /><i /><i /></span>}
          {m.text}
          {m.flagged && <div className="gk-flag"><TriangleAlert size={11} /> Memuat angka yang tidak ada di data konsol; cek ulang sebelum dipakai.</div>}
          {m.err && <div className="gk-flag err"><TriangleAlert size={11} /> {m.err}<button onClick={() => laka.send(m.retry, ctx)}><RefreshCw size={11} /> Coba lagi</button></div>}
          {m.sources?.length > 0 && <Sources items={m.sources} />}
          {m.actions?.length > 0 && <div className="gk-acts">{m.actions.map((a, i) => <button key={i} onClick={() => act(a)}>{a.label} <ArrowRight size={11} /></button>)}</div>}
        </div>) }),
  ]

  return (
    <div className="gk">
      <div className="gk-head">
        <LakaAvatar size={48} label="Maskot LAKA" />
        <div><h2>LAKA</h2><span>Menjawab dari data konsol dan dokumen perusahaan</span></div>
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setShowDocs(!showDocs)} aria-expanded={showDocs}><FileText size={13} /> Dokumen</button>
        {laka.chat.length > 0 && <button className="iconbtn" title="Hapus percakapan" aria-label="Hapus percakapan" onClick={laka.clear}><Trash2 size={15} /></button>}
      </div>

      {showDocs && <DocsPanel onClose={() => setShowDocs(false)} />}
      <div className="gk-body">
        {items.map((it, i) => it.role === 'sys'
          ? <div className="gk-sys" key={it.key}>{it.node}</div>
          : <div className={`gk-m ${it.role}`} key={it.key}>
              {it.role === 'bot' && (items[i - 1]?.role === 'bot' ? <span className="gk-gap" /> : <LakaAvatar size={28} />)}
              {it.node}
            </div>)}
        <div ref={end} />
      </div>

      <div className="gk-foot">
        <div className="gk-quick">{QUICK.map((q) => <button key={q} disabled={busy} onClick={() => laka.send(q, ctx)}>{q}</button>)}</div>
        <form onSubmit={submit}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Tanya LAKA tentang rencana, tarif, rute, cuaca, atau dokumen perusahaan…" />
          <button className="btn primary" disabled={!text.trim() || busy}><Send size={14} /></button>
        </form>
        <small>LAKA bisa keliru; keputusan tetap di tangan dispatcher. Data konsol adalah simulasi.</small>
      </div>
    </div>
  )
}
