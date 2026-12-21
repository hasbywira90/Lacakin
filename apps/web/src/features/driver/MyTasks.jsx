import { useEffect, useMemo, useRef, useState } from 'react'
import { ScanLine, MessageSquare, Check, Send, Headset, Route, Play, CircleStop, MapPin, Package, CheckCircle2, TriangleAlert, Satellite, Navigation, Radio, Clock, Gauge, X } from 'lucide-react'
import { COMPANY, ISSUE_TYPES, fmtN, fmtJam } from '@lacakin/core/data'
import { K, buildTrack, trackAt, fmtClock, stepList } from '@lacakin/core/planning'
import { setAck, postDriver, clearDriver, createTicket, addMessage, postScan, postChat } from '../../shared/server/live.js'
import { useShared } from '../../shared/hooks/useShared.js'
import Thread, { fmtWhen } from '../../shared/components/Thread.jsx'
import { useBasemap, maplibregl } from '../../shared/map/useBasemap.js'
import { useRoadLines } from '../../shared/map/useRoadLines.js'

const PHASE = { idle: 'Belum mulai', drive: 'Menuju stop', service: 'Bongkar', return: 'Kembali ke hub', done: 'Selesai' }
const SPEEDS = [[60, '1 mnt/dtk'], [300, '5 mnt/dtk'], [900, '15 mnt/dtk']]
const lnglat = (p) => [p[1], p[0]]

// Halaman driver. Tugas diambil dari rencana yang dipublikasikan dispatcher lewat server (hanya rute kendaraan driver ini).
export default function MyTasks({ me, onStatus }) {
  const plan = useShared('plan')
  const route = plan?.routes?.find((r) => r.id === me.vehicle) ?? null
  const approved = !!plan?.approved && !!route
  // simulasi posisi menyusuri jalan (bentuk jalan dari mesin rute; garis lurus bila tidak tersedia)
  const legs = useMemo(() => (route ? route.path.slice(0, -1).map((p, i) => [p, route.path[i + 1]]) : []), [route])
  const road = useRoadLines(legs)
  const tr = useMemo(() => (route ? buildTrack({ kind: 'own', id: route.id, path: route.path, seq: route.seq, km: 0 }, {}, route.id, road.lineOf) : null), [route, road.lineOf])

  const [job, setJob] = useState({ mode: null, phase: 'idle', stopIdx: 0 })
  const [gps, setGps] = useState({ state: 'idle', msg: '', acc: null })
  const [mult, setMult] = useState(300)
  const [consent, setConsent] = useState(false)
  const [form, setForm] = useState({ cat: null, text: '', urgent: false, stop: undefined })
  const [openTk, setOpenTk] = useState(null)
  const allTickets = useShared('tickets')
  const myTickets = allTickets.filter((t) => t.driverId === me.id).sort((a, b) => b.ts - a.ts)
  const [sent, setSent] = useState(null)
  const [me2, setMe2] = useState(null) // posisi/kecepatan saat ini {pos, speed, h}
  const simH = useRef(K.departH - 0.02)
  const last = useRef(performance.now())
  const watch = useRef(null)
  const jobRef = useRef(job); jobRef.current = job
  const today = new Date().toDateString()
  const scans = useShared('scans').filter((x) => x.driverId === me.id && new Date(x.ts).toDateString() === today)
  const chat = useShared('chats')[me.id] ?? []
  const lastOwn = chat.map((m) => m.from).lastIndexOf('driver')
  const unread = chat.slice(lastOwn + 1).filter((m) => m.from === 'dispatcher').length
  const scan = (step, stopIdx = 0) => postScan({ driverId: me.id, name: me.name, vehicle: me.vehicle, step, stopIdx })

  // pindaian status otomatis dari perubahan fase tugas (manual maupun simulasi)
  const prevJob = useRef({ phase: 'idle', stopIdx: 0 })
  useEffect(() => {
    const p = prevJob.current, n = { phase: job.phase, stopIdx: job.stopIdx }
    if (p.phase === 'idle' && n.phase === 'drive') scan('Berangkat', n.stopIdx)
    if (n.phase === 'service' && p.phase !== 'service') scan(`Tiba di stop ${n.stopIdx + 1}`, n.stopIdx)
    if (p.phase === 'service' && n.phase !== 'service') scan(`Selesai bongkar stop ${p.stopIdx + 1}`, p.stopIdx)
    if (n.phase === 'done' && p.phase !== 'done') scan('Tiba di hub', n.stopIdx)
    prevJob.current = n
  }, [job.phase, job.stopIdx]) // eslint-disable-line
  const fix = useRef(null)

  const wrap = useRef(null)
  const markers = useRef([])
  const youRef = useRef(null)
  const { mapRef, ready } = useBasemap(wrap, { center: COMPANY.center, zoom: 11 })

  const stopSharing = () => {
    if (watch.current != null) { navigator.geolocation.clearWatch(watch.current); watch.current = null }
    clearDriver(me.id)
    fix.current = null
  }
  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); clearDriver(me.id) }, [me.id])

  // ---- simulasi rute ----
  useEffect(() => {
    if (job.mode !== 'sim' || !tr || job.phase === 'done') return
    last.current = performance.now()
    const i = setInterval(() => {
      const now = performance.now(), dt = (now - last.current) / 1000; last.current = now
      simH.current += (dt * mult) / 3600
      const s = trackAt(tr, simH.current)
      const phase = s.state === 'wait' ? 'drive' : s.state
      const stopIdx = Math.max(0, s.stops.findIndex((x) => x.status !== 'done'))
      setMe2({ pos: s.pos, speed: s.speed, h: simH.current })
      if (s.state === 'done') { setJob((j) => ({ ...j, phase: 'done' })); stopSharing(); return }
      setJob((j) => (j.phase === phase && j.stopIdx === stopIdx ? j : { ...j, phase, stopIdx }))
      postDriver({ driverId: me.id, name: me.name, vehicle: me.vehicle, lat: s.pos[0], lng: s.pos[1], speed: s.speed, phase, stopIdx, source: 'sim' })
    }, 500)
    return () => clearInterval(i)
  }, [job.mode, job.phase === 'done', tr, mult]) // eslint-disable-line

  // ---- GPS ponsel ----
  const startGps = () => {
    if (!('geolocation' in navigator)) { setGps({ state: 'error', msg: 'Perangkat ini tidak mendukung GPS di browser.', acc: null }); return false }
    setGps({ state: 'asking', msg: 'Menunggu izin lokasi…', acc: null })
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        fix.current = p.coords
        const sp = Math.max(0, (p.coords.speed ?? 0) * 3.6)
        setGps({ state: 'ok', msg: '', acc: Math.round(p.coords.accuracy) })
        setMe2({ pos: [p.coords.latitude, p.coords.longitude], speed: sp })
        const j = jobRef.current
        postDriver({ driverId: me.id, name: me.name, vehicle: me.vehicle, lat: p.coords.latitude, lng: p.coords.longitude, speed: sp, phase: j.phase, stopIdx: j.stopIdx, source: 'gps', accuracy: p.coords.accuracy })
      },
      (e) => setGps({ state: e.code === 1 ? 'denied' : 'error', msg: e.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi di browser, atau pakai simulasi rute.' : 'Lokasi tidak bisa dibaca. Coba lagi atau pakai simulasi rute.', acc: null }),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
    )
    return true
  }
  useEffect(() => { // detak berkala agar tetap terlihat online saat diam
    if (job.mode !== 'gps' || job.phase === 'done') return
    const i = setInterval(() => {
      const c = fix.current; if (!c) return
      const j = jobRef.current
      postDriver({ driverId: me.id, name: me.name, vehicle: me.vehicle, lat: c.latitude, lng: c.longitude, speed: Math.max(0, (c.speed ?? 0) * 3.6), phase: j.phase, stopIdx: j.stopIdx, source: 'gps', accuracy: c.accuracy })
    }, 5000)
    return () => clearInterval(i)
  }, [job.mode, job.phase]) // eslint-disable-line

  const begin = (mode) => {
    setConsent(false)
    simH.current = K.departH - 0.02
    if (mode === 'gps' && !startGps()) return
    setJob({ mode, phase: 'drive', stopIdx: 0 })
  }
  const arrive = () => setJob((j) => ({ ...j, phase: 'service' }))
  const finishStop = () => setJob((j) => (j.stopIdx + 1 < (route?.seq.length ?? 0) ? { ...j, phase: 'drive', stopIdx: j.stopIdx + 1 } : { ...j, phase: 'return' }))
  const end = () => { if (jobRef.current.phase === 'return') scan('Tiba di hub', jobRef.current.stopIdx); stopSharing(); setJob({ mode: null, phase: 'idle', stopIdx: 0 }); setGps({ state: 'idle', msg: '', acc: null }); setMe2(null) }
  const stopSel = form.stop ?? (job.mode ? job.stopIdx : -1)
  const [reportErr, setReportErr] = useState(null)
  const submitReport = async (e) => {
    e.preventDefault()
    if (!form.cat) return
    const type = ISSUE_TYPES.find((x) => x.k === form.cat)
    const st = stopSel >= 0 ? stops[stopSel] : null
    let tk
    try { tk = await createTicket({ category: form.cat, description: form.text.trim(), priority: form.urgent ? 'tinggi' : type.pr, stopIdx: st ? stopSel : null, dest: st?.dest ?? null, orderId: st?.id ?? null }) } catch (x) { setReportErr(`Laporan belum terkirim: ${x.message}. Coba lagi.`); return }
    setReportErr(null)
    setForm({ cat: null, text: '', urgent: false, stop: undefined }); setOpenTk(tk.id); setSent(tk.id); setTimeout(() => setSent(null), 5000)
  }

  const stops = route?.seq ?? []
  useEffect(() => { onStatus?.({ sharing: job.mode != null && job.phase !== 'done', source: job.mode }) }, [job.mode, job.phase]) // eslint-disable-line
  const planned = tr ? trackAt(tr, K.departH - 0.02).stops : []
  const running = job.mode != null
  const sharing = running && job.phase !== 'done'
  const sim = job.mode === 'sim'
  const doneCount = !running ? 0 : job.phase === 'return' || job.phase === 'done' ? stops.length : job.phase === 'service' ? job.stopIdx : job.stopIdx
  const totalKg = stops.reduce((a, o) => a + o.kg, 0)

  // ---- peta: rute, nomor stop, posisi saya ----
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (!map.getSource('my-route')) {
      map.addSource('my-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({ id: 'my-route', type: 'line', source: 'my-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0072BC', 'line-width': 4, 'line-opacity': 0.85 } })
    }
    map.getSource('my-route').setData({ type: 'FeatureCollection', features: route ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.path.map(lnglat) } }] : [] })
    markers.current.forEach((m) => m.remove()); markers.current = []
    if (!route) return
    const b = new maplibregl.LngLatBounds()
    route.path.forEach((p) => b.extend(lnglat(p)))
    route.path.forEach((p, i) => {
      const el = document.createElement('div')
      const isHub = i === 0 || i === route.path.length - 1
      el.className = `gv ${isHub ? 'hubdot' : 'stopn'}`; el.textContent = isHub ? '' : String(i)
      if (isHub) el.title = 'Hub'
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(lnglat(p)).addTo(map))
    })
    map.fitBounds(b, { padding: 50, duration: 0, maxZoom: 13 })
  }, [ready, route, mapRef])
  // garis rute menyusuri jalan begitu bentuk jalan tersedia (tanpa mengubah posisi kamera)
  useEffect(() => {
    if (!ready || !tr) return
    mapRef.current.getSource('my-route')?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: tr.path.map(lnglat) } }] })
  }, [ready, tr, mapRef])

  useEffect(() => {
    if (!ready) return
    if (!me2?.pos) { youRef.current?.remove(); youRef.current = null; return }
    if (!youRef.current) {
      const el = document.createElement('div'); el.className = 'gv drv'; el.style.setProperty('--c', '#0072BC'); el.title = 'Posisi Anda'
      youRef.current = new maplibregl.Marker({ element: el }).setLngLat(lnglat(me2.pos)).addTo(mapRef.current)
    } else youRef.current.setLngLat(lnglat(me2.pos))
  }, [ready, me2, mapRef])

  // rencana ulang yang disetujui dispatcher: tampilkan perubahan khusus armada ini sampai driver menerimanya
  const rev = plan?.rev ?? 0, rp = plan?.replan
  const ack = useShared('ack')
  const mine = rp ? { out: rp.changes.filter((c) => c.from === me.vehicle), add: rp.changes.filter((c) => c.to === me.vehicle) } : null
  const newPlan = approved && rev > ack && mine && (mine.out.length > 0 || mine.add.length > 0)
  const acceptNew = () => { setAck(rev); scan(`Menerima rencana baru (versi ${rev})`); setJob({ mode: null, phase: 'idle', stopIdx: 0 }) }

  return (
    <>
      {newPlan && (
        <div className="banner replan" role="alert">
          <TriangleAlert size={16} />
          <div>
            <b>Rencana diperbarui dispatcher · {fmtWhen(rp.ts)}</b>
            <div className="sm">Penyebab: {rp.reasons.join('; ')}. Rute dihitung ulang dan dimulai dari stop 1.</div>
            {mine.add.length > 0 && <div className="sm">Ditambahkan: {mine.add.map((c) => `${c.id} (${c.dest})`).join(', ')}</div>}
            {mine.out.length > 0 && <div className="sm">Dialihkan ke {[...new Set(mine.out.map((c) => c.toName))].join(', ')}: {mine.out.map((c) => `${c.id} (${c.dest})`).join(', ')}</div>}
            <button className="btn primary" onClick={acceptNew}><Check size={14} /> Terima rencana baru</button>
          </div>
        </div>
      )}
      {!route && <div className="banner"><TriangleAlert size={16} /><span><b>Belum ada tugas.</b> {me.vehicle ? <>Kendaraan {me.vehicle} belum dipakai pada rencana yang diterbitkan dispatcher.</> : <>Akun ini belum ditugaskan ke kendaraan. Minta dispatcher memilih kendaraan Anda di halaman Pengemudi.</>}</span></div>}
      {route && !approved && <div className="banner"><Clock size={16} /><span><b>Menunggu persetujuan dispatcher.</b> Tugas Anda bisa dimulai setelah rencana hari ini disetujui.</span></div>}
      {gps.msg && <div className="banner"><TriangleAlert size={16} /><span>{gps.msg}</span></div>}
      {reportErr && <div className="banner" role="alert"><TriangleAlert size={16} /><span>{reportErr}</span></div>}
      {sent && <div className="banner ok"><CheckCircle2 size={16} /><span>Laporan terkirim ke Layanan Pelanggan sebagai tiket <b>{sent}</b>. Balasan muncul di bagian Laporan saya.</span></div>}

      <div className="kpis kpis3">
        <div className="kpi"><div className="ic"><Route size={18} /></div><div><small>Status tugas</small><b style={{ fontSize: 17 }}>{PHASE[job.phase]}{running && ['drive', 'service'].includes(job.phase) ? ` · stop ${job.stopIdx + 1}` : ''}</b><div className="sub">{stops.length} stop · {fmtN(totalKg)} kg</div></div></div>
        <div className="kpi"><div className="ic"><Package size={18} /></div><div><small>Stop selesai</small><b>{doneCount}<i> / {stops.length}</i></b><div className="sub">{sim && me2?.h ? `Jam simulasi ${fmtClock(me2.h)} WIB` : 'Menurut tugas yang Anda jalankan'}</div></div></div>
        <div className="kpi"><div className="ic"><Radio size={18} /></div><div><small>Lokasi dibagikan</small><b style={{ fontSize: 17 }}>{sharing ? (sim ? 'Simulasi rute' : 'GPS ponsel') : 'Tidak'}</b><div className="sub">{sharing ? (!sim && gps.acc != null ? `akurasi ±${gps.acc} m` : `${Math.round(me2?.speed ?? 0)} km/j`) : 'Hanya selama tugas aktif'}</div></div></div>
      </div>

      <div className="mt-grid">
        <div className="mt-left">
          <div className="card">
            <div className="ch"><Route size={16} color="#64748B" /><div><div className="eyebrow">Tugas hari ini</div><div className="ttl">{me.vehicle} · {me.name}</div></div></div>
            <div className="gr h" style={{ gridTemplateColumns: '34px 1fr 1.2fr 90px 90px 80px' }}><span>#</span><span>Tujuan</span><span>Order · klien</span><span style={{ textAlign: 'right' }}>Muatan</span><span>Rencana</span><span>Batas</span></div>
            {stops.map((o, i) => {
              const st = !running ? 'next' : i < doneCount ? 'done' : i === job.stopIdx && job.phase !== 'return' && job.phase !== 'done' ? 'now' : 'next'
              return (
                <div className={`gr mt-row ${st}`} key={o.id} style={{ gridTemplateColumns: '34px 1fr 1.2fr 90px 90px 80px' }}>
                  <span className="mt-n">{st === 'done' ? <CheckCircle2 size={15} /> : i + 1}</span>
                  <span style={{ fontWeight: 600 }}>{o.dest}</span>
                  <span><span className="code">{o.id}</span><div className="sm">{o.client}</div></span>
                  <span className="mono" style={{ textAlign: 'right' }}>{fmtN(o.kg)} kg</span>
                  <span className="mono">{planned[i] ? fmtClock(planned[i].plan) : '—'}</span>
                  <span className="mono">{fmtJam(o.deadline)}</span>
                </div>
              )
            })}
            {!stops.length && <div className="pad sm" style={{ padding: 16 }}>Tidak ada stop.</div>}
          </div>
          <div className="card mt-map">
            <div className="ch"><MapPin size={16} color="#64748B" /><div><div className="eyebrow">Peta rute</div><div className="ttl">Rute Anda dan posisi saat ini</div></div></div>
            <div ref={wrap} className="mt-gl" />
          </div>
        </div>

        <div className="mt-right">
          <div className="card">
            <div className="ch"><Navigation size={16} color="#64748B" /><div><div className="eyebrow">Kontrol tugas</div><div className="ttl">Berbagi lokasi ke dispatcher</div></div></div>
            <div className="pad mt-ctl">
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}><ScanLine size={12} style={{ verticalAlign: -2 }} /> Pindai status</div>
                <ol className="mt-steps">
                  {(() => { const st = stepList(scans, job.stopIdx, stops.length), nx = st.findIndex((x) => !x.done); return st.map((x, i) => <li key={x.label} className={x.done ? 'done' : i === nx ? 'next' : ''}><span>{x.done ? <Check size={12} /> : i + 1}</span>{x.label}</li>) })()}
                </ol>
              </div>
              {route && approved && !running && !scans.some((x) => x.step === 'Ambil muatan') && <button className="btn wide" onClick={() => scan('Ambil muatan')}><ScanLine size={15} /> Pindai ambil muatan di hub</button>}
              {route && approved && !running && <button className="btn primary wide" onClick={() => setConsent(true)}><Play size={15} /> Mulai tugas</button>}
              {running && !sim && job.phase === 'drive' && <button className="btn primary wide" onClick={arrive}><MapPin size={15} /> Tiba di stop {job.stopIdx + 1}</button>}
              {running && !sim && job.phase === 'service' && <button className="btn primary wide" onClick={finishStop}><Package size={15} /> Selesai bongkar</button>}
              {running && !sim && job.phase === 'return' && <button className="btn primary wide" onClick={end}><CheckCircle2 size={15} /> Tiba di hub, akhiri tugas</button>}
              {running && (sim || job.phase !== 'return') && <button className="btn wide" onClick={end}><CircleStop size={15} /> Akhiri dan berhenti berbagi lokasi</button>}
              {!running && !(route && approved) && <p className="fine" style={{ margin: 0 }}>Tombol mulai aktif setelah rencana disetujui dispatcher.</p>}
              {sim && sharing && (
                <div>
                  <div className="eyebrow" style={{ marginBottom: 6 }}><Gauge size={12} style={{ verticalAlign: -2 }} /> Kecepatan simulasi</div>
                  <div className="seg flat" style={{ margin: 0 }}>{SPEEDS.map(([m, l]) => <button key={m} className={mult === m ? 'on' : ''} onClick={() => setMult(m)}>{l}</button>)}</div>
                </div>
              )}
              <p className="fine" style={{ margin: 0 }}>Lokasi hanya dibagikan selama tugas aktif dan berhenti saat Anda mengakhiri tugas atau keluar. Posisi terakhir dikirim ke server perusahaan dan hanya terlihat oleh dispatcher; dihapus saat berbagi lokasi berhenti.</p>
            </div>
          </div>

          <div className="card">
            <div className="ch"><MessageSquare size={16} color="#64748B" /><div><div className="eyebrow">Jalur pesan</div><div className="ttl">Pesan dari dispatcher</div></div>{unread > 0 && <span className="pill crit right">{unread} baru</span>}</div>
            <div className="pad"><Thread messages={chat} viewer="driver" name={me.name} onSend={(m) => postChat(me.id, m)} placeholder="Balas dispatcher…" /></div>
          </div>

          <div className="card">
            <div className="ch"><TriangleAlert size={16} color="#64748B" /><div><div className="eyebrow">Laporan ke Layanan Pelanggan</div><div className="ttl">Laporkan masalah</div></div></div>
            <form className="pad mt-report" onSubmit={submitReport}>
              <div className="mt-issues">{ISSUE_TYPES.map((t) => <button type="button" key={t.k} className={`btn ${form.cat === t.k ? 'primary' : ''}`} onClick={() => setForm({ ...form, cat: t.k })}>{t.k}</button>)}</div>
              {stops.length > 0 && (
                <label>Terkait stop
                  <select className="sel" value={stopSel} onChange={(e) => setForm({ ...form, stop: Number(e.target.value) })}>
                    {stops.map((o, i) => <option key={o.id} value={i}>Stop {i + 1} · {o.dest}</option>)}
                    <option value={-1}>Tidak terkait stop</option>
                  </select>
                </label>
              )}
              <label>Keterangan
                <textarea rows={3} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Apa yang terjadi dan bantuan apa yang dibutuhkan?" />
              </label>
              <label className="chk"><input type="checkbox" checked={form.urgent} onChange={(e) => setForm({ ...form, urgent: e.target.checked })} /> Mendesak, butuh bantuan segera</label>
              <button className="btn primary wide" type="submit" disabled={!form.cat}><Send size={14} /> Kirim ke Layanan Pelanggan</button>
              <p className="fine" style={{ margin: 0 }}>Laporan menjadi tiket dan ditangani tim Layanan Pelanggan.</p>
            </form>
          </div>

          <div className="card">
            <div className="ch"><Headset size={16} color="#64748B" /><div><div className="eyebrow">Riwayat</div><div className="ttl">Laporan saya</div></div><span className="mono-sm right">{myTickets.length} tiket</span></div>
            <div className="pad mt-tk">
              {myTickets.map((t) => (
                <div key={t.id} className={`mt-tkc ${openTk === t.id ? 'on' : ''}`}>
                  <button type="button" onClick={() => setOpenTk(openTk === t.id ? null : t.id)}>
                    <div className="r1"><span className="code">{t.id}</span><span className={`pill ${t.status === 'selesai' ? 'good' : t.status === 'diproses' ? 'warn' : 'crit'}`}>{t.status === 'baru' ? 'Menunggu' : t.status === 'diproses' ? 'Diproses' : 'Selesai'}</span></div>
                    <div className="r2"><b>{t.category}</b><span>{fmtWhen(t.ts)}{t.messages.some((m) => m.from === 'cs') ? ` · ${t.messages.filter((m) => m.from === 'cs').length} balasan` : ''}</span></div>
                  </button>
                  {openTk === t.id && (
                    <Thread messages={[{ from: 'driver', name: me.name, ts: t.ts, text: t.description || `Melaporkan: ${t.category}` }, ...t.messages]} viewer="driver" name={me.name}
                      onSend={(m) => addMessage(t.id, m)} placeholder="Tambah keterangan…" disabled={t.status === 'selesai'} />
                  )}
                </div>
              ))}
              {!myTickets.length && <p className="fine" style={{ margin: 0 }}>Belum ada laporan.</p>}
            </div>
          </div>
        </div>
      </div>

      {consent && (
        <div className="modal" role="dialog" aria-modal="true" onClick={() => setConsent(false)}>
          <div className="modal-in" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h"><b>Bagikan lokasi ke dispatcher?</b><button className="iconbtn" onClick={() => setConsent(false)} aria-label="Tutup"><X size={16} /></button></div>
            <p>Lokasi dibagikan <b>selama tugas aktif</b> dan berhenti saat Anda mengakhiri tugas atau keluar. Posisi dikirim ke server perusahaan (paling sering tiap 2 detik) dan hanya terlihat oleh dispatcher.</p>
            <div className="modal-act">
              <button className="btn primary wide" onClick={() => begin('gps')}><Satellite size={15} /> Izinkan GPS ponsel</button>
              <button className="btn wide" onClick={() => begin('sim')}><Navigation size={15} /> Pakai simulasi rute (tanpa GPS)</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
