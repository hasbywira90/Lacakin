import { useEffect, useMemo, useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Play, Pause, Truck, Warehouse, Search, ChevronLeft, ChevronRight, Plus, Minus, Navigation, Layers, Eye, EyeOff, Box, LocateFixed, Video, CloudRain, CloudLightning, Waves, Route, LayoutGrid, TriangleAlert, Siren, Users, Construction, Car, PersonStanding, ScanEye, Check, X, Loader } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { COMPANY, HUBS, fmtN, fmtJam } from '@lacakin/core/data'
import { isFresh } from '@lacakin/core/store'
import { buildTrack, trackAt, fmtClock } from '@lacakin/core/planning'
import { camsAlongRoute, SEV_COLOR, LEVELS as TLEVELS } from '@lacakin/core/conditions'
import { useBasemap, maplibregl } from '../../shared/map/useBasemap.js'
import { useTrafficLayer, INCIDENT_LABEL } from '../../shared/map/useTrafficLayer.js'
import { useRoadLines, planLegs } from '../../shared/map/useRoadLines.js'
import CctvPanel from '../cctv/CctvPanel.jsx'
import { useWeather } from '../../shared/hooks/useWeather.js'
import { useVision } from '../../shared/hooks/useVision.js'
import { useTraffic } from '../../shared/hooks/useTraffic.js'
import { useShared } from '../../shared/hooks/useShared.js'

const STATE = { drive: ['Berjalan', '#0072BC'], service: ['Bongkar', '#0E7490'], return: ['Kembali', '#64748B'], wait: ['Belum jalan', '#94A3B8'], done: ['Selesai', '#15803D'] }
const RISK = '#DC2626', WATCH = '#B45309'
const TRUCK = renderToStaticMarkup(<Truck size={13} color="#fff" strokeWidth={2.2} />)
const CAMSVG = renderToStaticMarkup(<Video size={12} color="#B45309" strokeWidth={2.4} />)
const RAINSVG = renderToStaticMarkup(<CloudRain size={14} color="#fff" strokeWidth={2.2} />)
const STORMSVG = renderToStaticMarkup(<CloudLightning size={14} color="#fff" strokeWidth={2.2} />)
const FLOODSVG = renderToStaticMarkup(<Waves size={14} color="#fff" strokeWidth={2.2} />)
const cvIcon = (c, size = 14) => ({ kecelakaan: Siren, demonstrasi: Users, banjir: Waves, pekerjaan_jalan: Construction, kendaraan_berhenti: Car, lampu_darurat: Siren, orang_di_jalan: PersonStanding }[c] ?? Video)
const CV_SVG = Object.fromEntries(['kecelakaan', 'demonstrasi', 'banjir', 'pekerjaan_jalan', 'kendaraan_berhenti', 'lampu_darurat', 'orang_di_jalan', 'none'].map((k) => { const I = cvIcon(k); return [k, renderToStaticMarkup(<I size={14} color="#fff" strokeWidth={2.2} />)] }))
const PTABS = [
  ['trip', Route, 'Perjalanan', 'Status tiap kendaraan terhadap rencana. Klik untuk melihat rutenya.'],
  ['types', LayoutGrid, 'Jenis di peta', 'Pilih jenis armada yang tampil di peta.'],
  ['wx', CloudRain, 'Cuaca & lalu lintas', 'Hujan per titik (model, bukan radar), banjir warga, peringatan BMKG, dan lalu lintas langsung bila kunci API tersedia.'],
  ['cv', ScanEye, 'CCTV AI', 'Ikon dan zona merah = macet, kecelakaan, demonstrasi, atau pekerjaan jalan. Klik ikon untuk keterangan. Dugaan AI.'],
  ['hub', Warehouse, 'Hub & CCTV', 'Lompat ke hub dan lihat CCTV publik di sekitarnya.'],
]
const HUBSVG = renderToStaticMarkup(<Warehouse size={14} color="#fff" />)
const lnglat = (p) => [p[1], p[0]]
const SPEEDS = [120, 360, 960]
const CATS = [['CDE', 'CDE', 'Mobil boks kecil'], ['CDD', 'CDD', 'Mobil boks sedang'], ['Fuso', 'Fuso', 'Truk besar'], ['vendor', 'Vendor', 'Truk sewaan']]

export default function Track() {
  const { plan, orders, drivers, vehicles: VEHICLES, vendors: VENDORS } = useApp()
  const team = useShared('team')
  const driverOf = (vid) => team.find((m) => m.role === 'driver' && m.active && m.vehicle === vid) ?? null
  const [, setTick] = useState(0)
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 2000); return () => clearInterval(i) }, [])
  const wrap = useRef(null)
  const markers = useRef(new Map())
  const camMarkers = useRef([])
  const hubMarkers = useRef([])
  const wxMarkers = useRef([])
  const cvMarkers = useRef([])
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
  const [wxOn, setWxOn] = useState(true)
  const [liveOn, setLiveOn] = useState(true) // lapisan lalu lintas langsung (warna jalan + insiden)
  const [cvOn, setCvOn] = useState(true)
  const [ptab, setPtab] = useState('trip')
  const last = useRef(performance.now())
  const { mapRef, ready, threeD, setThreeD } = useBasemap(wrap, { center: COMPANY.center, zoom: COMPANY.zoom })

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

  // bentuk jalan tiap ruas dari OSRM: kendaraan dan rute menyusuri jalan (garis lurus bila mesin rute tidak ada)
  const legs = useMemo(() => planLegs(plan), [plan])
  const road = useRoadLines(legs)
  const tracks = useMemo(() => {
    if (!plan) return []
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]))
    const own = plan.routes.filter((r) => r.seq.length).map((r) => ({ ...buildTrack(r, byId, r.id, road.lineOf), cat: VEHICLES.find((v) => v.id === r.id)?.type ?? 'CDE' }))
    const ven = plan.vendorTrips.map((r) => ({ ...buildTrack(r, byId, VENDORS.find((v) => v.id === r.id)?.name?.replace(/^Vendor /, '') + ' · ' + r.orderId, road.lineOf), cat: 'vendor' }))
    return [...own, ...ven]
  }, [plan, orders, VEHICLES, VENDORS, road.lineOf])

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
  }), [tracks, t, drivers, team, Math.floor(Date.now() / 2000)]) // eslint-disable-line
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

  // ---- cuaca & banjir: data bersama (@lacakin/core/conditions), satu sumber gagal tidak mematikan yang lain ----
  const wx = useWeather()
  const cv = useVision()
  const tf = useTraffic()
  const inc = useTrafficLayer(mapRef, ready, liveOn, 'routes-all')
  const jam = useMemo(() => tf.items.filter((t) => t.level !== 'lancar').sort((a, b) => a.ratio - b.ratio), [tf.items])

  const wet = useMemo(() => wx.rain.filter((r) => r.level).sort((a, b) => b.rate - a.rate), [wx.rain])
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    wxMarkers.current.forEach((m) => m.remove()); wxMarkers.current = []
    if (!wxOn) return
    const add = (el, lng, lat, lines) => {
      const pop = new maplibregl.Popup({ offset: 16, closeButton: false, maxWidth: '260px' })
      const box = document.createElement('div'); box.className = 'wx-pop'
      lines.forEach(([txt, cls]) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = txt; box.appendChild(d) })
      pop.setDOMContent(box)
      wxMarkers.current.push(new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).setPopup(pop).addTo(map))
    }
    wet.forEach((r) => {
      const el = document.createElement('button'); el.className = `gv wx ${r.level.k}`; el.style.setProperty('--c', r.level.color)
      el.innerHTML = r.thunder ? STORMSVG : RAINSVG; el.title = `${r.name} · ${r.level.label}`
      add(el, r.pos[1], r.pos[0], [[r.name, 'b'], [`${r.thunder ? 'Petir · ' : ''}${r.level.label}`], [`≈ ${r.rate.toFixed(1)} mm/jam (${r.simulated ? 'SIMULASI' : 'model prakiraan'})`, 'm'], [r.simulated ? 'SIMULASI: bukan data cuaca nyata.' : 'Titik prakiraan, bukan radar.', 'm']])
    })
    wx.floods.forEach((f) => {
      const el = document.createElement('button'); el.className = 'gv wx flood'; el.style.setProperty('--c', '#0E7490')
      el.innerHTML = FLOODSVG; el.title = `Laporan banjir${f.depth != null ? ` · ${f.depth} cm` : ''}`
      add(el, f.lng, f.lat, [[f.simulated ? 'SIMULASI: laporan banjir contoh' : 'Laporan banjir warga', 'b'], [`${f.area}${f.depth != null ? ` · kedalaman ±${f.depth} cm` : ''}`], [`Dilaporkan ${new Date(f.ts).toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}`, 'm'], [`Status: ${f.status}. Laporan warga, belum tentu terverifikasi.`, 'm']])
    })
    return () => { wxMarkers.current.forEach((m) => m.remove()); wxMarkers.current = [] }
  }, [ready, wxOn, wet, wx.floods, mapRef])

  // ---- CCTV computer vision: penanda hanya untuk macet, kecelakaan, demonstrasi, dan pekerjaan jalan ----
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    cvMarkers.current.forEach((m) => m.remove()); cvMarkers.current = []
    if (!cvOn) return
    const MAP_EVENTS = ['kecelakaan', 'demonstrasi', 'pekerjaan_jalan'] // urut prioritas
    cvMarkers.current = cv.items.flatMap((r) => {
      const kind = MAP_EVENTS.find((t) => r.info.events.some((e) => e.type === t)) ?? (r.traffic === 'macet' ? 'macet' : null)
      if (!kind) return []
      const color = kind === 'pekerjaan_jalan' ? '#EA580C' : '#DC2626'
      const el = document.createElement('button'); el.className = 'gv cv'; el.style.setProperty('--c', color)
      el.innerHTML = CV_SVG[kind === 'macet' ? 'kendaraan_berhenti' : kind]; el.title = `${r.name} · ${r.info.headline}`
      const pop = new maplibregl.Popup({ offset: 18, closeButton: false, maxWidth: '300px' })
      const box = document.createElement('div'); box.className = 'wx-pop'
      const line = (t, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = t; box.appendChild(d) }
      line(r.name, 'b'); line(`${r.road ?? ''} · lalu lintas: ${r.info.traffic}`)
      if (r.thumb) { const img = document.createElement('img'); img.src = r.thumb; img.alt = 'Frame CCTV'; img.className = 'cv-thumb'; box.appendChild(img) }
      r.info.events.forEach((e) => line(`• ${e.type.replace(/_/g, ' ')}: ${e.evidence}`, 'm'))
      line(r.simulated ? 'SIMULASI: bukan deteksi nyata.' : `Dugaan AI dari beberapa frame, dianalisis ${new Date(r.ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}. Perlu verifikasi dispatcher.`, 'm')
      pop.setDOMContent(box)
      return [new maplibregl.Marker({ element: el }).setLngLat([r.lng, r.lat]).setPopup(pop).addTo(map)]
    })
    return () => { cvMarkers.current.forEach((m) => m.remove()); cvMarkers.current = [] }
  }, [ready, cvOn, cv.items, mapRef])

  // zona merah (oranye untuk pekerjaan jalan) di sekitar titik kejadian; keterangan ada di popup ikon
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (!map.getSource('cv-zone')) {
      map.addSource('cv-zone', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({ id: 'cv-zone-fill', type: 'fill', source: 'cv-zone', paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.18 } })
      map.addLayer({ id: 'cv-zone-edge', type: 'line', source: 'cv-zone', paint: { 'line-color': ['get', 'c'], 'line-width': 1.5, 'line-opacity': 0.7 } })
    }
    const ring = (lng, lat, m) => Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * 2 * Math.PI; return [lng + (m * Math.cos(a)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (m * Math.sin(a)) / 110540] })
    const feats = !cvOn ? [] : cv.items.flatMap((r) => {
      const ev = r.info.events.map((e) => e.type)
      const kind = ['kecelakaan', 'demonstrasi', 'pekerjaan_jalan'].find((t) => ev.includes(t)) ?? (r.traffic === 'macet' ? 'macet' : null)
      if (!kind) return []
      return [{ type: 'Feature', properties: { c: kind === 'pekerjaan_jalan' ? '#EA580C' : '#DC2626' }, geometry: { type: 'Polygon', coordinates: [ring(r.lng, r.lat, kind === 'macet' ? 350 : 250)] } }]
    })
    map.getSource('cv-zone').setData({ type: 'FeatureCollection', features: feats })
  }, [ready, cvOn, cv.items, mapRef])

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
    map.getSource('routes-all')?.setData({ type: 'FeatureCollection', features: tracks.map((tr) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: tr.path.map(lnglat) } })) })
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
    const path = cur.tr.path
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
            <p className="fp-meta" style={{ margin: 0 }}>{tracks.length} perjalanan · {live.filter(active).length} di jalan · {risky} berisiko · {live.filter((x) => x.s.driverLive).length} driver{road.status === 'loading' ? ' · memuat bentuk jalan…' : road.status === 'off' || road.status === 'error' ? ' · rute digambar lurus (mesin rute tidak tersedia)' : ''}</p>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Tutup panel"><ChevronLeft size={16} /></button>
          </div>
          <div className="fp-tabs" role="tablist">
            {PTABS.map(([k, Ico, name]) => (
              <button key={k} role="tab" aria-selected={ptab === k} className={ptab === k ? 'on' : ''} onClick={() => setPtab(k)} title={name}>
                <Ico size={18} /><span>{name}</span>
                {k === 'trip' && risky > 0 && <i className="tb red">{risky}</i>}
                {k === 'wx' && wet.length > 0 && <i className="tb">{wet.length}</i>}
                {k === 'cv' && cv.flagged.length > 0 && <i className="tb red">{cv.flagged.length}</i>}
              </button>
            ))}
          </div>
          <div className="fp-body">
            <div className="fp-tabhead"><b>{PTABS.find((t) => t[0] === ptab)[2]}</b><span>{PTABS.find((t) => t[0] === ptab)[3]}</span></div>
            {ptab === 'trip' && <>
          <label className="fp-search"><Search size={14} /><input placeholder="Cari kendaraan atau tujuan…" value={q} onChange={(e) => setQ(e.target.value)} /></label>

          <div className="fp-sec"><span>Status</span>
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
                              <td>{fmtJam(st.order.deadline)}</td>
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
            </>}
            {ptab === 'types' && <>
          <div className="fp-sec"><span>Tampilkan di peta</span><button className="fp-all" onClick={() => setHidden(allShown ? CATS.map((c) => c[0]) : [])}>{allShown ? 'Semua' : 'Tampilkan semua'}</button></div>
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
            </>}
            {ptab === 'wx' && <>
          <div className="fp-sec"><span>Lapisan di peta</span><button className={`fp-all ${wxOn ? '' : 'off'}`} onClick={() => setWxOn(!wxOn)}>{wxOn ? 'Tampil' : 'Tersembunyi'}</button></div>
          <div className="wxbox">
            {wx.loading ? <div className="fine">Memuat data cuaca…</div> : <>
              <div className="wxsum">
                <span><CloudRain size={13} /> <b>{wet.length}</b> titik hujan</span>
                <span><Waves size={13} /> <b>{wx.floods.length}</b> laporan banjir 24 jam</span>
              </div>
              {wet.slice(0, 5).map((r) => <div className="wxrow" key={r.id}><i style={{ background: r.level.color }} /><b>{r.name}</b><span>{r.level.label}{r.thunder ? ' · petir' : ''}</span></div>)}
              {!wet.length && !wx.errs.includes('Hujan (Open-Meteo)') && <div className="fine">Tidak ada hujan di titik yang dipantau.</div>}
              <div className="fp-sec"><span>Lalu lintas langsung di peta</span><button className={`fp-all ${liveOn ? '' : 'off'}`} onClick={() => setLiveOn(!liveOn)}>{liveOn ? 'Tampil' : 'Tersembunyi'}</button></div>
              {liveOn && <>
                <div className="tf-legend"><i className="g" />Lancar<i className="o" />Padat<i className="r" />Macet<i className="d" />Macet parah</div>
                {inc.status === 'off' && <div className="fine">Belum aktif: server belum punya kunci API lalu lintas (TRAFFIC_API_KEY).</div>}
                {inc.status === 'error' && <div className="wxerr">Insiden gagal dimuat: {inc.error}</div>}
                {inc.status === 'zoom' && <div className="fine">Perbesar peta untuk melihat insiden (kecelakaan, penutupan, pekerjaan jalan).</div>}
                {inc.status === 'ok' && <div className="fine"><b>{inc.items.length}</b> insiden di area peta{inc.items.length ? `: ${Object.entries(inc.items.reduce((a, x) => ({ ...a, [x.kind]: (a[x.kind] ?? 0) + 1 }), {})).map(([k, n]) => `${n} ${INCIDENT_LABEL[k].toLowerCase()}`).join(', ')}` : ''}. Sumber TomTom, diperbarui tiap 2 menit.</div>}
              </>}
              <div className="fp-sec"><span>Titik pantau (untuk prediksi)</span></div>
              {tf.status === 'loading' && <div className="fine">Memuat lalu lintas…</div>}
              {tf.status === 'off' && <div className="fine">Belum aktif: server belum punya kunci API lalu lintas (TRAFFIC_API_KEY). Tidak ada angka yang dikarang; prediksi memakai cuaca dan CCTV saja.</div>}
              {tf.status === 'error' && <div className="wxerr">Lalu lintas gagal dimuat: {tf.error}</div>}
              {tf.status === 'ok' && <>
                <div className="wxsum"><span><b>{tf.items.length}</b> titik terbaca</span><span><b>{tf.items.filter((t) => t.factor < 1).length}</b> macet atau tertutup</span></div>
                {jam.slice(0, 5).map((t) => <div className="wxrow" key={t.id}><i style={{ background: TLEVELS[t.level].color }} /><b>{t.name}</b><span>{TLEVELS[t.level].label} · {t.currentSpeed} km/jam (lancar {t.freeFlowSpeed})</span></div>)}
                {!jam.length && <div className="fine">Semua titik yang terbaca lancar.</div>}
                <div className="fine">Sumber: {tf.source}, diperbarui {tf.ts ? new Date(tf.ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '—'}, tiap 15 menit. Hanya macet dan jalan tertutup yang memengaruhi prediksi dan usulan rencana ulang.</div>
              </>}
              {wx.alerts.map((a, i) => <div className="wxalert" key={i}><TriangleAlert size={13} /><div><b>{a.title}</b><small>{a.desc.slice(0, 160)}{a.desc.length > 160 ? '…' : ''}</small></div></div>)}
              {wx.errs.length > 0 && <div className="wxerr">Gagal dimuat: {wx.errs.join(', ')}</div>}
              <div className="fine">Hujan: model Open-Meteo per titik, bukan radar. Banjir: laporan warga PetaBencana.id (belum tentu terverifikasi). Peringatan: BMKG. Diperbarui {wx.ts ? new Date(wx.ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '—'}, tiap 5 menit.</div>
            </>}
          </div>
            </>}
            {ptab === 'cv' && <>
          <div className="fp-sec"><span>Lapisan di peta</span><button className={`fp-all ${cvOn ? '' : 'off'}`} onClick={() => setCvOn(!cvOn)}>{cvOn ? 'Tampil' : 'Tersembunyi'}</button></div>
          <div className="wxbox">
            <div className="cv-bar">
              <button className="btn primary" disabled={cv.scanning} onClick={cv.scanNow}>{cv.scanning ? <><Loader size={13} className="spin" /> Memindai…</> : <><ScanEye size={13} /> Pindai CCTV</>}</button>
              <label><input type="checkbox" checked={cv.auto} onChange={(e) => cv.setAuto(e.target.checked)} /> Auto 10 mnt</label>
            </div>
            <div className="wxsum"><span><ScanEye size={13} /> <b>{cv.items.length}</b> kamera terbaca</span><span><TriangleAlert size={13} /> <b>{cv.flagged.length}</b> macet / ada kejadian</span>{cv.offline.length > 0 && <span>{cv.offline.length} offline</span>}</div>
            {cv.err && <div className="wxerr">Gagal: {cv.err}</div>}
            {!cv.ts && !cv.items.length && !cv.scanning && <div className="fine">Belum ada hasil. Klik "Pindai CCTV" untuk mengambil frame dari kamera dan menganalisisnya (±15 detik).</div>}
            {[...cv.items].sort((a, b) => ['rendah', 'sedang', 'tinggi'].indexOf(b.info.sev) - ['rendah', 'sedang', 'tinggi'].indexOf(a.info.sev)).map((r) => (
              <div className="cv-row" key={r.id}>
                <button className="cv-main" onClick={() => mapRef.current?.flyTo({ center: [r.lng, r.lat], zoom: 14, duration: 800, padding: { left: open ? 380 : 0 } })}>
                  <i style={{ background: SEV_COLOR[r.info.sev] }} /><div><b>{r.name}</b><span>{r.info.headline}{r.info.traffic !== 'Lancar' && r.info.topType ? ` · ${r.info.traffic}` : ''}{r.simulated ? ' · simulasi' : ''}</span></div>
                </button>
                {!r.simulated && r.info.sev !== 'rendah' && <div className="cv-v">{r.verdict === 'confirmed' ? <span className="pill good">Benar</span> : <button title="Benar" onClick={() => cv.setVerdict(r.id, 'confirmed')}><Check size={13} /></button>}<button title="Abaikan (hapus dari peta dan prediksi)" onClick={() => cv.setVerdict(r.id, 'dismissed')}><X size={13} /></button></div>}
              </div>
            ))}
            {cv.all.length > cv.items.length && <div className="fine">{cv.all.length - cv.items.length} dugaan diabaikan.</div>}
            <div className="fine">Model membaca 2–3 frame per kamera. Ini dugaan, bukan fakta: bisa meleset pada malam hari atau gambar buram. Jalan merah = macet (±900 m dari kamera, indikatif, arah lajur belum dibedakan). Ikon di peta = kecelakaan, demonstrasi, pekerjaan jalan. Dispatcher menentukan apa yang dipakai.</div>
          </div>
            </>}
            {ptab === 'hub' && <>
          <div className="fp-sec"><span>Pilih hub</span></div>
          <div className="fp-jump">
            {HUBS.map((h) => <button key={h.id} onClick={() => { mapRef.current?.flyTo({ center: lnglat(h.pos), zoom: 13, duration: 900, padding: { left: open ? 380 : 0, right: 420 } }); setCctvHub(h.id) }}><Video size={13} /> {h.name}</button>)}
          </div>
            </>}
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
          <button className={wxOn ? 'on' : ''} onClick={() => setWxOn(!wxOn)} aria-label="Cuaca dan banjir" title="Cuaca & banjir"><CloudRain size={15} /></button>
          <button className={cvOn ? 'on' : ''} onClick={() => setCvOn(!cvOn)} aria-label="CCTV AI" title="Kondisi jalan (CCTV AI)"><ScanEye size={15} /></button>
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
