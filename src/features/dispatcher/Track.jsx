import { useEffect, useMemo, useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Play, Pause, Truck, Warehouse, Search, ChevronLeft, ChevronRight, Plus, Minus, Navigation, Layers, Eye, EyeOff, Box, LocateFixed, Video } from 'lucide-react'
import { useApp, Logo } from '../../shared/components/ui.jsx'
import { HUBS, VEHICLES, VENDORS, fmtN, driverOf } from '../../core/data.js'
import { isFresh } from '../../core/store.js'
import { buildTrack, trackAt, fmtClock } from '../../core/tracking.js'
import { useBasemap, maplibregl } from '../../shared/map/useBasemap.js'
import CctvPanel from '../cctv/CctvPanel.jsx'
import { camsAlongRoute } from '../cctv/cctv.js'

const STATE = { drive: ['Berjalan', '#0072BC'], service: ['Bongkar', '#0E7490'], return: ['Kembali', '#64748B'], wait: ['Belum jalan', '#94A3B8'], done: ['Selesai', '#15803D'] }
const RISK = '#DC2626', WATCH = '#B45309'
const TRUCK = renderToStaticMarkup(<Truck size={13} color="#fff" strokeWidth={2.2} />)
const CAMSVG = renderToStaticMarkup(<Video size={12} color="#B45309" strokeWidth={2.4} />)
const HUBSVG = renderToStaticMarkup(<Warehouse size={14} color="#fff" />)
const lnglat = (p) => [p[1], p[0]]
const SPEEDS = [120, 360, 960]
const CATS = [['CDE', 'CDE', 'Mobil boks kecil'], ['CDD', 'CDD', 'Mobil boks sedang'], ['Fuso', 'Fuso', 'Truk besar'], ['vendor', 'Vendor', 'Truk sewaan']]

export default function Track() {
  const { plan, orders, drivers } = useApp()
  const [, setTick] = useState(0)
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 2000); return () => clearInterval(i) }, [])
  const wrap = useRef(null)
  const markers = useRef(new Map())
  const camMarkers = useRef([])
  const hubMarkers = useRef([])
  const [t, setT] = useState(8.4)
  const [playing, setPlaying] = useState(true)
  const [sp, setSp] = useState(1)
  const [sel, setSel] = useState(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [hidden, setHidden] = useState([])
  const [open, setOpen] = useState(true)
  const [routesOn, setRoutesOn] = useState(true)
  const [cctvHub, setCctvHub] = useState(null)
  const [routeCctv, setRouteCctv] = useState(null)
  const last = useRef(performance.now())
  const { mapRef, ready, threeD, setThreeD } = useBasemap(wrap, { center: [106.86, -6.27], zoom: 10.4 })

  // ---- jam simulasi ----
  useEffect(() => {
    if (!playing) return
    last.current = performance.now()
    const i = setInterval(() => {
      const now = performance.now(), dt = (now - last.current) / 1000; last.current = now
      setT((x) => (x >= 19 ? 8.4 : x + (dt * SPEEDS[sp]) / 3600))
    }, 200)
    return () => clearInterval(i)
  }, [playing, sp])

  const tracks = useMemo(() => {
    if (!plan) return []
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]))
    const own = plan.routes.filter((r) => r.seq.length).map((r) => ({ ...buildTrack(r, byId, r.id), cat: VEHICLES.find((v) => v.id === r.id)?.type ?? 'CDE' }))
    const ven = plan.vendorTrips.map((r) => ({ ...buildTrack(r, byId, VENDORS.find((v) => v.id === r.id)?.name.replace(/^Vendor /, '') + ' · ' + r.orderId), cat: 'vendor' }))
    return [...own, ...ven]
  }, [plan, orders])

  // posisi: simulasi dari jadwal rencana, kecuali driver kendaraan itu sedang online (GPS ponsel atau simulasi driver)
  const PH = { idle: 'wait', drive: 'drive', service: 'service', return: 'return', done: 'done' }
  const live = useMemo(() => tracks.map((tr) => {
    let s = trackAt(tr, t)
    const drv = tr.own ? driverOf(tr.id) : null
    const u = drv ? drivers?.[drv.id] : null
    if (drv) s = { ...s, drv }
    if (drv && isFresh(u)) {
      const n = (u.stopIdx ?? 0) + 1
      s = { ...s, driverLive: true, u, pos: [u.lat, u.lng], speed: u.speed ?? 0, state: PH[u.phase] ?? s.state, atRisk: false, watch: false, trail: [],
        label: u.phase === 'drive' ? `Driver menuju stop ${n}` : u.phase === 'service' ? `Driver bongkar di stop ${n}` : u.phase === 'return' ? 'Driver kembali ke hub' : 'Driver online' }
    }
    return { tr, s }
  }), [tracks, t, drivers, Math.floor(Date.now() / 2000)]) // eslint-disable-line
  const colorOf = (s) => (s.atRisk ? RISK : s.watch ? WATCH : STATE[s.state][1])
  const label = (s) => (s.atRisk ? 'Berisiko telat' : s.watch ? 'Mepet' : STATE[s.state][0])
  const cur = live.find((x) => x.tr.key === sel) || null
  const curPath = cur ? (cur.tr.route.kind === 'own' ? cur.tr.route.path : [cur.tr.route.path[0], cur.tr.route.path[1], cur.tr.route.path[0]]) : null
  const routeCams = useMemo(() => camsAlongRoute(curPath), [cur?.tr.key]) // eslint-disable-line
  useEffect(() => { setRouteCctv(null) }, [sel])

  // kurva beban: jumlah kendaraan yang sedang di jalan sepanjang hari
  const curve = useMemo(() => {
    const pts = []
    for (let h = 8; h <= 19.001; h += 0.1) pts.push([h, tracks.filter((tr) => h >= tr.actual.start && h < tr.actual.end).length])
    return pts
  }, [tracks])
  const maxLoad = Math.max(1, ...curve.map((p) => p[1]))

  // ---- layer rute (sekali) ----
  useEffect(() => {
    const map = mapRef.current
    if (!ready) return
    const empty = { type: 'FeatureCollection', features: [] }
    for (const id of ['routes-all', 'route-sel', 'trail-sel', 'stops-sel']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty })
    if (!map.getLayer('routes-all')) {
      map.addLayer({ id: 'routes-all', type: 'line', source: 'routes-all', paint: { 'line-color': '#7B8794', 'line-width': 1.4, 'line-opacity': 0.55, 'line-dasharray': [2, 2] } })
      map.addLayer({ id: 'route-sel', type: 'line', source: 'route-sel', paint: { 'line-color': '#7B8794', 'line-width': 3, 'line-dasharray': [1.5, 1.5] } })
      map.addLayer({ id: 'trail-sel', type: 'line', source: 'trail-sel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 5 } })
      map.addLayer({ id: 'stops-sel', type: 'circle', source: 'stops-sel', paint: { 'circle-radius': 9, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      map.addLayer({ id: 'stops-lbl', type: 'symbol', source: 'stops-sel', layout: { 'text-field': ['get', 'n'], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } })
    }
  }, [ready, mapRef])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    map.getSource('routes-all')?.setData({ type: 'FeatureCollection', features: tracks.map((tr) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (tr.route.kind === 'own' ? tr.route.path : [tr.route.path[0], tr.route.path[1], tr.route.path[0]]).map(lnglat) } })) })
    for (const l of ['routes-all']) map.setLayoutProperty(l, 'visibility', routesOn ? 'visible' : 'none')
  }, [ready, tracks, routesOn, mapRef])

  // ikon kamera di titik CCTV sepanjang rute terpilih (dibuat ulang hanya saat pilihan berganti)
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    camMarkers.current.forEach((m) => m.remove())
    camMarkers.current = routeCams.map((c) => {
      const el = document.createElement('button'); el.className = 'gv cam'; el.innerHTML = CAMSVG; el.title = `${c.name} · ${c.op}`
      el.addEventListener('click', (e) => { e.stopPropagation(); setRouteCctv({ key: sel, title: `CCTV rute ${cur?.tr.id}`, cams: routeCams }) })
      return new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map)
    })
    return () => { camMarkers.current.forEach((m) => m.remove()); camMarkers.current = [] }
  }, [ready, routeCams, mapRef]) // eslint-disable-line

  // rute + jejak kendaraan terpilih (ikut jam)
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    const f = (c) => ({ type: 'FeatureCollection', features: c })
    if (!cur) { for (const id of ['route-sel', 'trail-sel', 'stops-sel']) map.getSource(id)?.setData(f([])); return }
    const path = cur.tr.route.kind === 'own' ? cur.tr.route.path : [cur.tr.route.path[0], cur.tr.route.path[1], cur.tr.route.path[0]]
    map.getSource('route-sel')?.setData(f([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map(lnglat) } }]))
    map.getSource('trail-sel')?.setData(f(cur.s.trail.length > 1 ? [{ type: 'Feature', properties: { c: colorOf(cur.s) }, geometry: { type: 'LineString', coordinates: cur.s.trail.map(lnglat) } }] : []))
    map.getSource('stops-sel')?.setData(f(cur.s.stops.map((st, i) => ({ type: 'Feature', properties: { n: String(i + 1), c: st.status === 'done' ? '#15803D' : st.slack < 0 ? RISK : '#334155' }, geometry: { type: 'Point', coordinates: lnglat(cur.tr.route.kind === 'own' ? cur.tr.route.path[i + 1] : cur.tr.route.path[1]) } }))))
  }, [ready, cur, mapRef]) // eslint-disable-line

  // bingkai awal: semua rute, menghindari panel kiri dan timeline bawah
  const fitted = useRef(false)
  useEffect(() => {
    if (!ready || fitted.current || !tracks.length) return
    const b = new maplibregl.LngLatBounds()
    tracks.forEach((tr) => tr.route.path.forEach((p) => b.extend(lnglat(p))))
    HUBS.forEach((h) => b.extend(lnglat(h.pos)))
    mapRef.current.fitBounds(b, { padding: { top: 70, bottom: 150, left: 410, right: 90 }, duration: 0, maxZoom: 11.5 })
    fitted.current = true
  }, [ready, tracks, mapRef])

  // ---- marker hub (sekali) ----
  useEffect(() => {
    if (!ready) return
    hubMarkers.current.forEach((m) => m.remove())
    hubMarkers.current = HUBS.map((h) => {
      const el = document.createElement('div'); el.className = 'gv hub'; el.innerHTML = HUBSVG; el.title = `${h.name} · klik untuk CCTV sekitar`; el.addEventListener('click', (e) => { e.stopPropagation(); setCctvHub(h.id) })
      return new maplibregl.Marker({ element: el }).setLngLat(lnglat(h.pos)).addTo(mapRef.current)
    })
  }, [ready, mapRef])

  // ---- marker kendaraan: bergerak tiap tick ----
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current, seen = new Set()
    for (const { tr, s } of live) {
      seen.add(tr.key)
      let m = markers.current.get(tr.key)
      if (!m) {
        const el = document.createElement('div'); el.className = 'gv'; el.innerHTML = TRUCK
        el.addEventListener('click', (e) => { e.stopPropagation(); setSel(tr.key) })
        m = new maplibregl.Marker({ element: el }).setLngLat(lnglat(s.pos)).addTo(map)
        markers.current.set(tr.key, m)
      }
      const el = m.getElement()
      m.setLngLat(lnglat(s.pos))
      el.style.setProperty('--c', colorOf(s))
      el.classList.toggle('vendor', !tr.own)
      el.classList.toggle('sel', tr.key === sel)
      el.classList.toggle('drv', !!s.driverLive)
      el.style.display = hidden.includes(tr.cat) ? 'none' : ''
      el.title = `${tr.id}${s.drv ? ` · ${s.drv.name}` : ''} · ${label(s)}`
    }
    for (const [k, m] of markers.current) if (!seen.has(k)) { m.remove(); markers.current.delete(k) }
  }, [ready, live, sel, hidden, mapRef]) // eslint-disable-line

  const active = (x) => ['drive', 'service', 'return'].includes(x.s.state)
  const list = live
    .filter((x) => !hidden.includes(x.tr.cat))
    .filter((x) => (status === 'all' ? true : status === 'risk' ? x.s.atRisk || x.s.watch : status === 'driver' ? x.s.driverLive : x.s.state === status))
    .filter((x) => (x.tr.id + x.tr.orders.map((o) => o.dest).join(' ')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.s.atRisk) - Number(a.s.atRisk) || Number(a.s.state === 'done') - Number(b.s.state === 'done') || a.tr.key.localeCompare(b.tr.key))
  const pick = (k, pos) => { setSel(k); mapRef.current?.flyTo({ center: lnglat(pos), zoom: Math.max(mapRef.current.getZoom(), 12.5), duration: 800, padding: { left: open ? 380 : 0 } }) }
  const toggleCat = (c) => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c]))
  const allShown = hidden.length === 0
  const now = new Date(), nowH = Math.min(19, Math.max(8, now.getHours() + now.getMinutes() / 60))
  const risky = live.filter((x) => x.s.atRisk).length
  const W = 400, H = 46
  const sx = (h) => ((h - 8) / 11) * W, sy = (n) => H - (n / maxLoad) * (H - 6)
  const line = 'M' + curve.map(([h, n]) => `${sx(h).toFixed(1)},${sy(n).toFixed(1)}`).join(' L')
  const area = `${line} L${W},${H} L0,${H} Z`
  const scrub = (e) => { const r = e.currentTarget.getBoundingClientRect(); setPlaying(false); setT(8 + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 11) }

  return (
    <div className="trackroot">
      <div ref={wrap} className="gl" />
      {!plan && <div className="gl-busy">Solver sedang menghitung rencana…</div>}

      {open ? (
        <aside className="fp">
          <div className="fp-head">
            <Logo size={34} />
            <div><b>Pelacakan armada</b><span>Posisi terhadap rencana · simulasi</span></div>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Tutup panel"><ChevronLeft size={16} /></button>
          </div>
          <div className="fp-meta">{tracks.length} perjalanan · {live.filter(active).length} di jalan · {risky} berisiko telat · {live.filter((x) => x.s.driverLive).length} driver online</div>
          <label className="fp-search"><Search size={14} /><input placeholder="Cari kendaraan atau tujuan…" value={q} onChange={(e) => setQ(e.target.value)} /></label>

          <div className="fp-sec"><span>Jenis di peta</span><button className="fp-all" onClick={() => setHidden(allShown ? CATS.map((c) => c[0]) : [])}>{allShown ? 'Semua' : 'Tampilkan semua'}</button></div>
          <div className="fp-cats">
            {CATS.map(([k, name, sub]) => {
              const items = live.filter((x) => x.tr.cat === k), on = !hidden.includes(k)
              return (
                <button key={k} className={`fp-cat ${on ? 'on' : ''}`} onClick={() => toggleCat(k)}>
                  <span className={`ci ${k === 'vendor' ? 'v' : ''}`}><Truck size={15} /></span>
                  <span><b>{name}</b><small>{items.length} armada · {sub}</small></span>
                  <em>{items.filter(active).length}</em>
                </button>
              )
            })}
          </div>

          <div className="fp-sec"><span>Perjalanan</span>
            <select className="fp-sel" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Semua status</option><option value="drive">Berjalan</option><option value="service">Bongkar</option><option value="return">Kembali</option><option value="done">Selesai</option><option value="risk">Perlu perhatian</option><option value="driver">Driver online</option>
            </select>
          </div>
          <div className="fp-list">
            {list.map(({ tr, s }) => {
              const on = cur?.tr.key === tr.key
              return (
                <div key={tr.key} className={`fp-v ${on ? 'on' : ''}`}>
                  <button onClick={() => pick(tr.key, s.pos)}>
                    <div className="r1"><b className={tr.own ? 'code' : ''}>{tr.id}</b><span className="stdot" style={{ color: colorOf(s) }}><i style={{ background: colorOf(s) }} />{label(s)}</span></div>
                    <div className="r2">{tr.own ? `${tr.orders.length} stop` : 'Vendor'} · {fmtN(tr.loadTotal)} kg · {s.label}</div>
                    <div className="r2 drvrow">{s.drv ? <><i className={`ddot ${s.driverLive ? 'on' : ''}`} />{s.drv.name}{s.driverLive ? ` · online (${s.u.source === 'gps' ? 'GPS ponsel' : 'simulasi driver'})` : ' · belum login'}</> : 'Driver vendor'}</div>
                    <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${s.progress * 100}%`, background: colorOf(s) }} /></div>
                  </button>
                  {on && (
                    <div className="fp-det">
                      <div className="sg">
                        <div><small>Kecepatan</small><b>{Math.round(s.speed)}<small> km/j</small></b></div>
                        <div><small>Ditempuh</small><b>{fmtN(s.driven, 1)}<small> km</small></b></div>
                        <div><small>Muatan</small><b>{fmtN(s.remaining)}<small> kg</small></b></div>
                      </div>
                      {s.drv && <div className="drvline"><b>{s.drv.name}</b>{s.driverLive ? <span className="pill good">Online · {s.u.source === 'gps' ? 'GPS ponsel' : 'simulasi'} · {Math.max(0, Math.round((Date.now() - s.u.ts) / 1000))} dtk lalu</span> : <span className="pill gray">Belum login</span>}</div>}
                      <table>
                        <thead><tr><th>#</th><th>Tujuan</th><th>Rencana</th><th>Perkiraan</th><th>Batas</th></tr></thead>
                        <tbody>
                          {s.stops.map((st, i) => (
                            <tr key={st.order.id} className={st.status === 'now' ? 'me' : ''}>
                              <td>{i + 1}</td><td>{st.order.dest}</td><td>{fmtClock(st.plan)}</td>
                              <td style={{ color: st.slack < 0 ? RISK : undefined }}>{fmtClock(st.arrive)}{st.lateMin >= 1 && <small> +{Math.round(st.lateMin)}m</small>}{st.status === 'done' && ' ✓'}</td>
                              <td>{st.order.deadline}:00</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <button className="fp-all cam-btn" disabled={!routeCams.length} onClick={() => setRouteCctv({ key: tr.key, title: `CCTV rute ${tr.id}`, cams: routeCams })}><Video size={13} /> {routeCams.length ? `Lihat ${routeCams.length} CCTV di sepanjang rute` : 'Tidak ada CCTV dekat rute ini'}</button>
                      <div className="fine">{s.driverLive ? `Posisi dari ${s.u.source === 'gps' ? 'GPS ponsel driver' : 'simulasi di Aplikasi Driver'}.` : `Faktor macet ${tr.f.toFixed(2)}×. Posisi dihitung dari jadwal rencana, bukan GPS nyata.`}</div>
                    </div>
                  )}
                </div>
              )
            })}
            {!list.length && <div className="fine" style={{ padding: 12 }}>Tidak ada kendaraan yang cocok.</div>}
          </div>

          <div className="fp-sec"><span>Lompatan pilihan</span></div>
          <div className="fp-jump">
            {HUBS.map((h) => <button key={h.id} onClick={() => { mapRef.current?.flyTo({ center: lnglat(h.pos), zoom: 13, duration: 900, padding: { left: open ? 380 : 0, right: 420 } }); setCctvHub(h.id) }}><Video size={13} /> {h.name}</button>)}
          </div>
        </aside>
      ) : (
        <button className="fp-open" onClick={() => setOpen(true)}><ChevronRight size={16} /> Armada</button>
      )}

      {routeCctv && !cctvHub && <CctvPanel route={routeCctv} onClose={() => setRouteCctv(null)} />}
      {cctvHub && <CctvPanel hub={HUBS.find((h) => h.id === cctvHub)} onClose={() => setCctvHub(null)} />}

      <div className="mapctl">
        <div className="grp">
          <button onClick={() => mapRef.current?.zoomIn()} aria-label="Perbesar"><Plus size={16} /></button>
          <button onClick={() => mapRef.current?.zoomOut()} aria-label="Perkecil"><Minus size={16} /></button>
          <button onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: threeD ? 62 : 0 })} aria-label="Utara"><Navigation size={15} /></button>
        </div>
        <div className="grp">
          <button className={threeD ? 'on' : ''} onClick={() => setThreeD(!threeD)} aria-label="3D"><Box size={15} /></button>
          <button className={routesOn ? 'on' : ''} onClick={() => setRoutesOn(!routesOn)} aria-label="Rute rencana">{routesOn ? <Layers size={15} /> : <EyeOff size={15} />}</button>
        </div>
      </div>

      <div className="tl">
        <button className="tl-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Jeda' : 'Putar'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        <button className="tl-sp" onClick={() => setSp((sp + 1) % SPEEDS.length)} title="Kecepatan simulasi">{sp + 1}×</button>
        <div className="tl-mid">
          <div className="tl-title"><span>Beban armada (simulasi)</span><label><i /> Kendaraan di jalan</label></div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }} onPointerMove={(e) => e.buttons && scrub(e)}>
            <path d={area} fill="#15803d" opacity=".22" />
            <path d={line} fill="none" stroke="#15803d" strokeWidth="1.5" />
            <line x1={sx(t)} x2={sx(t)} y1="0" y2={H} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx={sx(t)} cy={sy(live.filter(active).length)} r="4.5" fill="#fff" stroke="#0f172a" strokeWidth="1.5" />
          </svg>
          <div className="tl-ticks">{[8, 10, 12, 14, 16, 18].map((h) => <span key={h} className="mono">{String(h).padStart(2, '0')}</span>)}</div>
        </div>
        <div className="tl-clock">
          <b className="mono">{fmtClock(t)} WIB</b>
          <button className={Math.abs(t - nowH) < 0.03 ? 'on' : ''} onClick={() => { setT(nowH); setPlaying(true) }}>● Waktu kini</button>
        </div>
      </div>
    </div>
  )
}
