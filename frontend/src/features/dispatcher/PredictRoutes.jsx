import { useEffect, useMemo, useRef, useState } from 'react'
import { Sparkles, CloudRain, ChevronDown, ChevronUp, RefreshCw, TriangleAlert } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { useWeather } from '../../shared/hooks/useWeather.js'
import { useVision } from '../../shared/hooks/useVision.js'
import { useTraffic } from '../../shared/hooks/useTraffic.js'
import { predictRoutes, toBrief, fmtH } from '@lacakin/core/predict.js'
import { fmtJam } from '@lacakin/core/data.js'
import { analyseRoutes } from '@lacakin/core/predictAgent.js'

const RISK = { tinggi: ['Tinggi', '#DC2626'], sedang: ['Mepet', '#B45309'], rendah: ['Aman', '#15803D'] }

// Prediksi rute: hitungan kode tampil seketika; analisis AI menyusul di latar belakang.
// Tidak ada bagian di sini yang menghalangi persetujuan rencana atau interaksi lain.
export default function PredictRoutes() {
  const { plan } = useApp()
  const wx0 = useWeather()
  const cv = useVision()
  const tf = useTraffic()
  const wx = useMemo(() => ({ ...wx0, vision: cv.items, traffic: tf.items }), [wx0, cv.items, tf.items])
  const [open, setOpen] = useState(true)
  const [exp, setExp] = useState(null)
  const [ai, setAi] = useState({ state: 'idle', data: null, err: null })
  const [nonce, setNonce] = useState(0)

  const preds = useMemo(() => predictRoutes(plan, wx), [plan, wx])
  const wet = wx.rain.filter((r) => r.level)
  const weatherSummary = wx.loading ? 'data cuaca belum dimuat' : `${wet.length} dari ${wx.rain.length} titik hujan${wet.length ? ' (' + wet.slice(0, 4).map((r) => `${r.name}: ${r.level.label}`).join(', ') + ')' : ''}; ${wx.floods.length} laporan banjir 24 jam${cv.flagged.length ? '; CCTV: ' + cv.flagged.slice(0, 3).map((v) => `${v.name} ${v.info.headline}`).join(', ') : ''}`
  const brief = useMemo(() => toBrief(preds), [preds])
  const sig = useMemo(() => JSON.stringify(brief) + weatherSummary, [brief, weatherSummary])
  const lastSig = useRef(null)

  useEffect(() => {
    if (wx.loading || !brief.length) return
    if (lastSig.current === sig + nonce) return
    const ac = new AbortController()
    setAi((a) => ({ ...a, state: 'loading', err: null }))
    const t = setTimeout(() => { // tunda agar geseran bobot tidak memicu panggilan berulang
      analyseRoutes(brief, weatherSummary, ac.signal)
        .then((data) => { lastSig.current = sig + nonce; setAi({ state: 'done', data, err: null }) })
        .catch((e) => { if (!ac.signal.aborted) setAi((a) => ({ ...a, state: 'error', err: e.message })) })
    }, 900)
    return () => { clearTimeout(t); ac.abort() }
  }, [sig, nonce, wx.loading]) // eslint-disable-line

  if (!plan) return null
  const nHigh = preds.filter((p) => p.risk === 'tinggi').length, nWx = preds.filter((p) => p.weatherHit).length

  return (
    <div className="pred">
      <div className="fp-sec"><span><Sparkles size={12} style={{ verticalAlign: -1 }} /> Prediksi rute <span className="pill gray">estimasi</span></span>
        <button className="iconbtn" style={{ width: 24, height: 24 }} onClick={() => setOpen(!open)} aria-label="Lipat">{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button></div>
      {open && <>
        <div className="pred-sum">
          <span><CloudRain size={12} /> {wx.loading ? 'memuat cuaca…' : `${wet.length} titik hujan · ${wx.floods.length} laporan banjir`}</span>
          <span>{preds.length} rute · {nHigh} berisiko tinggi · {nWx} terkena cuaca</span>
        </div>
        <div className="pred-ai">
          {ai.state === 'loading' && <><i className="shim" /> Agen menganalisis rute… <small>(rencana tetap bisa disetujui)</small></>}
          {ai.state === 'done' && <><Sparkles size={12} /> {ai.data.overview ?? 'Analisis AI tersedia per rute.'}<button className="rf" onClick={() => { lastSig.current = null; setNonce((n) => n + 1) }} title="Analisis ulang"><RefreshCw size={11} /></button></>}
          {ai.state === 'error' && <><TriangleAlert size={12} /> Analisis AI belum tersedia ({ai.err}). Perhitungan di bawah tetap berlaku. <button className="rf" onClick={() => setNonce((n) => n + 1)}><RefreshCw size={11} /></button></>}
        </div>
        <table className="pred-t">
          <thead><tr><th>Rute</th><th>Tiba terakhir</th><th>Sisa</th><th>Risiko</th></tr></thead>
          <tbody>
            {preds.map((p) => {
              const last = p.stops.at(-1), worst = p.stops.reduce((a, s) => (s.slack < a.slack ? s : a))
              const n = ai.data?.byId?.[p.id], [rl, rc] = RISK[p.risk], isOpen = exp === p.key
              return [
                <tr key={p.key} className={`pr ${isOpen ? 'on' : ''}`} onClick={() => setExp(isOpen ? null : p.key)}>
                  <td><b className={p.own ? 'code' : ''}>{p.id}</b>{p.weatherHit && <CloudRain size={11} color="#0072BC" style={{ marginLeft: 4, verticalAlign: -1 }} />}</td>
                  <td className="mono">{fmtH(last.arriveWx)}{p.delayMin >= 1 && <small> +{Math.round(p.delayMin)}m</small>}</td>
                  <td className="mono" style={{ color: worst.slack < 0 ? '#DC2626' : undefined }}>{worst.slack.toFixed(1)} j</td>
                  <td><span className="rk" style={{ color: rc }}><i style={{ background: rc }} />{rl}</span></td>
                </tr>,
                isOpen && <tr key={p.key + 'd'} className="pd"><td colSpan={4}>
                  {p.stops.map((s, i) => <div className="pst" key={s.order.id}><span>{i + 1}. {s.order.dest}</span><span className="mono">{fmtH(s.arriveBase)}{s.delayMin >= 1 ? ` → ${fmtH(s.arriveWx)}` : ''} / batas {fmtJam(s.order.deadline)}</span>{(s.cond.rain || s.cond.flood || s.cond.cctv || s.cond.traffic) && <em>{[s.cond.flood ? 'banjir dilaporkan' : s.cond.rain?.label, s.cond.traffic ? `Lalu lintas: ${s.cond.traffic.label}` : null, s.cond.cctv ? `CCTV: ${s.cond.cctv.label}${s.cond.cctv.simulated ? ' (simulasi)' : ''}` : null].filter(Boolean).join(' · ')}</em>}</div>)}
                  <div className="pnote">{n?.note ? <><Sparkles size={11} /> {n.note}{n.action && <b> Usulan: {n.action}</b>}</> : ai.state === 'loading' ? <span className="faint">Agen sedang menulis catatan…</span> : <span className="faint">{n?.dropped ? 'Catatan AI dibuang karena memuat angka di luar data.' : 'Tidak ada catatan AI untuk rute ini.'}</span>}</div>
                </td></tr>,
              ]
            })}
          </tbody>
        </table>
        <p className="fine">Dihitung kode: ETA = jadwal solver, kecepatan dikalikan faktor cuaca (ringan ×0,95 · sedang ×0,85 · lebat ×0,7 · sangat lebat ×0,55 · banjir ×0,5). kamera CCTV bermasalah dalam radius 3 km: macet ×0,5 · padat ×0,8 · dugaan kecelakaan ×0,4 · pekerjaan jalan ×0,8). Faktor adalah <b>asumsi tim</b>, belum dikalibrasi. Cuaca saat ini diasumsikan berlaku sepanjang rute. Teks AI hanya menafsirkan angka itu; usulan tidak mengubah rencana.</p>
      </>}
    </div>
  )
}
