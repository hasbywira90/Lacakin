import { useEffect, useMemo, useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Scale, Lock, CheckCircle2, Info, Plus, Minus, Navigation, Box, Layers, Warehouse, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, TrafficCone } from 'lucide-react'
import { useApp, Logo } from '../../shared/components/ui.jsx'
import { COMPANY, HUBS, orderPos, fmtJt, fmtN, fmtJam } from '@lacakin/core/data'
import { PRESETS } from '@lacakin/core/planning'
import { fmtPct, pct } from '../../shared/utils/util.js'
import { useBasemap, maplibregl } from '../../shared/map/useBasemap.js'
import { roadsNote } from '../../shared/hooks/useRoads.js'
import { useTrafficLayer } from '../../shared/map/useTrafficLayer.js'
import CctvPanel from '../cctv/CctvPanel.jsx'
import PredictRoutes from './PredictRoutes.jsx'

const COLORS = ['#0072BC', '#0E7490', '#475569', '#15803D', '#1E40AF', '#64748B']
const HUBSVG = renderToStaticMarkup(<Warehouse size={14} color="#fff" />)
const lnglat = (p) => [p[1], p[0]]

export default function Plan() {
  const S = useApp()
  const { plan, manual, scenario, setScenario, custom, approved, approvePlan, P, planReason, setPlanReason, shadow } = S
  const wrap = useRef(null)
  const markers = useRef([])
  const [open, setOpen] = useState(true)
  const [whyOpen, setWhyOpen] = useState(false)
  const [routesOn, setRoutesOn] = useState(false) // semua rute sekaligus: ramai, jadi opsional
  const [selRoute, setSelRoute] = useState(null) // satu kendaraan yang disorot
  const [cctvHub, setCctvHub] = useState(null)
  const { mapRef, ready, threeD, setThreeD } = useBasemap(wrap, { center: COMPANY.center, zoom: COMPANY.zoom })
  const [trafficOn, setTrafficOn] = useState(false) // lalu lintas langsung (TomTom lewat server)
  useTrafficLayer(mapRef, ready, trafficOn, 'plan-vendor')

  const cur = plan || P.scen.seimbang || null
  const vehColor = useMemo(() => Object.fromEntries((cur?.routes ?? []).map((r, i) => [r.id, COLORS[i % COLORS.length]])), [cur])

  // layer rute (sekali)
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (map.getSource('plan-own')) return
    const empty = { type: 'FeatureCollection', features: [] }
    map.addSource('plan-own', { type: 'geojson', data: empty })
    map.addSource('plan-vendor', { type: 'geojson', data: empty })
    map.addLayer({ id: 'plan-vendor', type: 'line', source: 'plan-vendor', paint: { 'line-color': '#B45309', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.85 } })
    map.addLayer({ id: 'plan-own', type: 'line', source: 'plan-own', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 3.5, 'line-opacity': 0.9 } })
  }, [ready, mapRef])

  useEffect(() => {
    if (!ready || !cur) return
    const map = mapRef.current
    const shown = cur.routes.filter((r) => r.seq.length && (routesOn || r.id === selRoute))
    map.getSource('plan-own')?.setData({ type: 'FeatureCollection', features: shown.map((r) => ({ type: 'Feature', properties: { c: vehColor[r.id] }, geometry: { type: 'LineString', coordinates: r.path.map(lnglat) } })) })
    map.getSource('plan-vendor')?.setData({ type: 'FeatureCollection', features: (routesOn ? cur.vendorTrips : []).map((v) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: v.path.map(lnglat) } })) })
  }, [ready, cur, vehColor, routesOn, selRoute, mapRef])

  // marker order dan hub
  useEffect(() => {
    if (!ready || !cur) return
    markers.current.forEach((m) => m.remove())
    markers.current = []
    for (const h of HUBS) {
      const el = document.createElement('div'); el.className = 'gv hub'; el.innerHTML = HUBSVG; el.title = `${h.name} · klik untuk CCTV sekitar`; el.addEventListener('click', (e) => { e.stopPropagation(); setCctvHub(h.id) })
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(lnglat(h.pos)).addTo(mapRef.current))
    }
    const selR = selRoute ? cur.routes.find((x) => x.id === selRoute) : null
    for (const r of cur.rows) {
      if (selR && r.resId !== selRoute) continue // kendaraan lain disembunyikan agar urutan satu kendaraan terbaca
      const el = document.createElement('div')
      el.className = `gv dot ${r.own ? '' : 'vendor'} ${r.status !== 'layak' ? 'warn' : ''}`
      if (selR) { // nomor urut pengantaran
        el.textContent = selR.seq.findIndex((o) => o.id === r.order.id) + 1
        Object.assign(el.style, { width: '26px', height: '26px', display: 'grid', placeItems: 'center', color: '#fff', font: '700 13px/1 "IBM Plex Sans",sans-serif', zIndex: 2 })
      }
      el.style.setProperty('--c', r.status === 'tidak-layak' ? '#DC2626' : r.own ? vehColor[r.resId] || '#0072BC' : '#B45309')
      el.title = `${r.order.id} · ${r.order.dest}\n${fmtN(r.order.kg)} kg · batas ${fmtJam(r.order.deadline)}\n${r.own ? r.resId : S.vendors.find((v) => v.id === r.resId)?.name}\nmargin ${r.slack.toFixed(1)} jam`
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(lnglat(orderPos(r.order))).addTo(mapRef.current))
    }
  }, [ready, cur, vehColor, selRoute, mapRef])

  const fitted = useRef(false)
  useEffect(() => {
    if (!ready || fitted.current) return
    const b = new maplibregl.LngLatBounds()
    HUBS.forEach((h) => b.extend(lnglat(h.pos)))
    S.orders.forEach((o) => { const p = orderPos(o); if (p) b.extend(lnglat(p)) })
    if (b.isEmpty()) return // belum ada hub dan order: tetap di pusat bawaan (fitBounds gagal pada batas kosong)
    mapRef.current.fitBounds(b, { padding: { top: 60, bottom: 70, left: 410, right: 450 }, duration: 0, maxZoom: 11.5 })
    fitted.current = true
  }, [ready, S.orders, mapRef])

  const busy = !P.ready || !manual || !cur
  const t = cur?.totals, m = manual?.totals
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const wNow = scenario === 'kustom' ? custom : PRESETS[scenario]
  const sameAll = P.ready && new Set(Object.values(P.scen).map((p) => JSON.stringify(p.assign))).size === 1
  const tight = cur ? [...cur.rows].filter((r) => r.status !== 'tidak-layak').sort((a, b) => a.slack - b.slack).slice(0, 2) : []
  const staleUsed = cur ? S.vendors.filter((v) => v.rateAgeDays > 14 && cur.rows.some((r) => r.resId === v.id)) : []
  const tableRows = busy ? [] : [['Rencana manual', manual], ...Object.entries(P.scen).map(([k, p]) => [PRESETS[k].label, p, k])]

  return (
    <div className="trackroot">
      <div ref={wrap} className="gl" />
      {busy && <div className="gl-busy">Solver sedang menghitung skenario…</div>}

      {open ? (
        <aside className="fp">
          <div className="fp-head">
            <Logo size={34} />
            <div><b>Rencana &amp; skenario</b><span>Armada sendiri atau vendor</span></div>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Tutup panel"><ChevronLeft size={16} /></button>
          </div>
          <div className="fp-sec"><span>Skenario</span><Scale size={14} /></div>
          <div className="fp-scen">
            {Object.entries(P.scen).map(([k, p]) => (
              <button key={k} className={scenario === k ? 'on' : ''} onClick={() => setScenario(k)}>
                <div className="r1"><b>{PRESETS[k].label}</b><span className="pill gray">{fmtJt(p.totals.total)}</span></div>
                <div className="r2 mono">{p.totals.nOwn} sendiri · {p.totals.nVendor} vendor · {fmtN(p.totals.co2)} kg CO₂e</div>
              </button>
            ))}
          </div>
          <div className="fp-custom">
            {scenario === 'kustom'
              ? <><b>Skenario kustom dipakai.</b> <button className="linkbtn" onClick={() => S.go('settings')}>Ubah bobot di Pengaturan</button></>
              : <>{sameAll ? 'Di data ini ketiga skenario menghasilkan rencana yang sama. ' : ''}<button className="linkbtn" onClick={() => S.go('settings')}>Atur bobot sendiri</button></>}
          </div>
          {cur && cur.routes.some((r) => r.seq.length) && (
            <div className="rv">
              <div className="fp-sec"><span>Rute kendaraan</span>{selRoute && <button className="rv-clear" onClick={() => setSelRoute(null)}>Kembali ke semua order</button>}</div>
              <ul>
                {cur.routes.filter((r) => r.seq.length).map((r) => (
                  <li key={r.id}><button className={selRoute === r.id ? 'on' : ''} aria-pressed={selRoute === r.id} onClick={() => setSelRoute(selRoute === r.id ? null : r.id)}>
                    <i style={{ background: vehColor[r.id] }} /><b>{r.id}</b><span>{r.seq.length} order · {fmtN(r.km)} km</span>
                  </button></li>
                ))}
              </ul>
            </div>
          )}
          <div style={{ flex: 1 }} />
          <div className="eyebrow"><Lock size={12} style={{ verticalAlign: -2 }} /> Hard constraint — tidak bisa dikompensasi bobot</div>
          <ul className="locks"><li>Kapasitas muatan kendaraan dan vendor</li><li>Jam kerja sopir ≤ 9 jam</li><li>Jendela waktu pengiriman klien</li></ul>
          {!approved && <label className="reason"><span>Alasan memilih skenario ini <em>(opsional, masuk jejak keputusan)</em></span><input value={planReason} maxLength={160} onChange={(e) => setPlanReason(e.target.value)} placeholder="mis. hari ini hujan, prioritaskan tepat waktu" /></label>}
          {shadow && !approved && <p className="shadow-note">Mode bayangan menyala: persetujuan hanya dicatat dan tidak dikirim ke driver.</p>}
          <button className={`btn wide ${approved ? '' : 'primary'}`} onClick={approvePlan} disabled={approved || !plan}>
            {approved ? <><CheckCircle2 size={14} /> Rencana disetujui</> : <>Setujui rencana “{label}”</>}
          </button>
        </aside>
      ) : (
        <button className="fp-open" onClick={() => setOpen(true)}><ChevronRight size={16} /> Skenario</button>
      )}

      <div className="mapctl">
        <div className="grp">
          <button onClick={() => mapRef.current?.zoomIn()} aria-label="Perbesar"><Plus size={16} /></button>
          <button onClick={() => mapRef.current?.zoomOut()} aria-label="Perkecil"><Minus size={16} /></button>
          <button onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: threeD ? 62 : 0 })} aria-label="Utara"><Navigation size={15} /></button>
        </div>
        <div className="grp">
          <button className={threeD ? 'on' : ''} onClick={() => setThreeD(!threeD)} aria-label="3D"><Box size={15} /></button>
          <button className={routesOn ? 'on' : ''} onClick={() => setRoutesOn(!routesOn)} aria-label="Tampilkan semua rute" title="Semua rute sekaligus"><Layers size={15} /></button>
          <button className={trafficOn ? 'on' : ''} onClick={() => setTrafficOn(!trafficOn)} aria-pressed={trafficOn} aria-label="Lalu lintas langsung" title="Lalu lintas langsung (hijau lancar, merah macet)"><TrafficCone size={15} /></button>
        </div>
      </div>

      {cctvHub && <CctvPanel hub={HUBS.find((h) => h.id === cctvHub)} onClose={() => setCctvHub(null)} />}

      {!busy && !cctvHub && (
        <div className={`fp why2 ${whyOpen ? '' : 'min'}`}>
          <div className="fp-sec">
            <span>Mengapa rencana ini</span>
            <button className="iconbtn" onClick={() => setWhyOpen(!whyOpen)} aria-expanded={whyOpen} aria-label={whyOpen ? 'Ringkas penjelasan' : 'Buka penjelasan lengkap'} title={whyOpen ? 'Ringkas' : 'Lihat penjelasan lengkap'}>{whyOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
          </div>
          {!whyOpen && <p className="why-sum">Skenario <b>{label}</b>: {fmtJt(t.total)} ({fmtPct(pct(t.total, m.total))} vs manual), {t.nOwn} order sendiri, {t.nVendor} vendor.</p>}
          {whyOpen && <>
          <table>
            <thead><tr><th></th><th>biaya</th><th>kg CO₂e</th><th>km kosong</th><th>risiko</th></tr></thead>
            <tbody>
              {tableRows.map(([name, p, k]) => (
                <tr key={name} className={k && k === scenario ? 'me' : ''}>
                  <td>{name}</td><td>{fmtJt(p.totals.cost).replace('Rp ', '')}</td><td>{fmtN(p.totals.co2)}</td><td>{fmtN(p.totals.ownEmptyKm)}</td><td>{fmtJt(p.totals.pen).replace('Rp ', '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Skenario <b>{label}</b>: {t.nOwn} order ke {t.vehiclesUsed} kendaraan sendiri (utilisasi {Math.round(t.utilisation * 100)}%), {t.nVendor} order ke vendor.
            Biaya total {fmtJt(t.total)} ({fmtPct(pct(t.total, m.total))} vs rencana manual), emisi {fmtN(t.co2)} kg CO₂e (estimasi).
            {tight.length > 0 && <> Margin tersempit: {tight.map((r) => `${r.order.id} (${r.slack.toFixed(1)} jam)`).join(', ')}.</>}
            {staleUsed.length > 0 && <> {staleUsed.map((v) => v.name).join(', ')} memakai tarif usang; konfirmasi dulu.</>}
            {t.violations > 0 && <> Ada {t.violations} pelanggaran constraint — ditandai, bukan dihitung diam-diam.</>}
            {wNow.r > 0 && <> Penalti keandalan vendor aktif (bobot {wNow.r}): biaya vendor × (100 − skor) ÷ 100 × {wNow.r}, {Object.values(S.vendorScores).map((s) => `${S.vendors.find((v) => v.id === s.vendorId)?.name.replace(/^Vendor /, '')} ${s.score != null ? `skor ${s.score}` : 'data belum cukup (tanpa penalti)'}`).join(', ')}.</>}
            {sameAll && <> Di data ini ketiga skenario menghasilkan rencana sama; ubah bobot untuk melihat trade-off.</>}
          </p>
          <p className="fine"><Info size={10} style={{ verticalAlign: -1 }} /> Angka dari solver. Teks dari templat (LLM belum dipasang). Manual = asumsi dispatcher berpengalaman: armada sendiri di hub asal selama muat dan tepat waktu, sisanya vendor layak termurah.</p>
          <PredictRoutes />
          </>}
        </div>
      )}

      <div className="legend2">
        <span><i className="dotc" style={{ background: '#0072BC' }} />Order armada sendiri</span>
        <span><i className="dotc" style={{ background: '#B45309', borderRadius: 3 }} />Order vendor</span>
        <span><i className="dotc" style={{ background: '#DC2626' }} />Tidak layak</span>
        {routesOn && <span><i style={{ width: 18, borderTop: '2px dashed #B45309' }} />Perjalanan vendor</span>}
        <span className="muted">{roadsNote(S.roads)} · waktu tempuh tanpa lalu lintas real-time{S.source.kind === 'contoh' ? ' · data simulasi' : ''}</span>
      </div>
    </div>
  )
}
