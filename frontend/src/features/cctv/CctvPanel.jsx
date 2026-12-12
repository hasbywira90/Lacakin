import { useEffect, useMemo, useRef, useState } from 'react'
import Hls from 'hls.js'
import { X, Video, RefreshCw, ExternalLink, Info } from 'lucide-react'
import { JAKARTA_FALLBACK } from '@lacakin/core/cctv/cctv.js'
import { COMPANY, CCTV_HUB_CAMS } from '@lacakin/core/data.js'

const rad = (x) => (x * Math.PI) / 180
function distKm(a, b) {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

// Pemutar HLS. Hanya satu stream yang diputar pada satu waktu (hemat bandwidth dan menghormati operator).
function HlsPlayer({ src, nonce, onNext, onFail }) {
  const ref = useRef(null)
  const [state, setState] = useState('loading') // loading | live | offline
  useEffect(() => {
    const v = ref.current
    if (!v) return
    setState('loading')
    let hls, dead = false
    const timer = setTimeout(() => !dead && setState((s) => (s === 'live' ? s : 'offline')), 15000)
    const onPlaying = () => { if (!dead) setState('live') }
    v.addEventListener('playing', onPlaying)
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 8, liveSyncDurationCount: 3, enableWorker: true })
      hls.loadSource(src)
      hls.attachMedia(v)
      hls.on(Hls.Events.MANIFEST_PARSED, () => v.play().catch(() => {}))
      let tries = 0
      hls.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return
        console.warn('[cctv]', src, d.type, d.details)
        if (tries++ < 2 && d.type === Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return }
        if (tries++ < 2 && d.type === Hls.ErrorTypes.NETWORK_ERROR && d.details !== 'manifestLoadError') { hls.startLoad(); return }
        if (!dead) setState('offline')
      })
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = src
      v.play().catch(() => {})
      v.onerror = () => !dead && setState('offline')
    } else setState('offline')
    return () => { dead = true; clearTimeout(timer); v.removeEventListener('playing', onPlaying); hls?.destroy(); v.removeAttribute('src'); v.load() }
  }, [src, nonce])
  useEffect(() => { if (state === 'offline') onFail?.() }, [state]) // eslint-disable-line
  return (
    <div className="cctv-view">
      <video ref={ref} muted playsInline controls={state === 'live'} />
      {state === 'loading' && <div className="cctv-ov"><RefreshCw size={18} className="spin" /> Menyambung ke kamera…</div>}
      {state === 'offline' && <div className="cctv-ov off"><Video size={20} /><b>Stream tidak aktif</b><span>Kamera sedang mati atau tidak bisa dimuat dari browser.</span>{onNext && <button className="btn" onClick={onNext}>Coba kamera berikutnya</button>}</div>}
      {state === 'live' && <span className="cctv-live">● Langsung</span>}
    </div>
  )
}

// Mode hub: kamera terdekat dari satu hub. Mode rute: `route` = { key, title, cams } dari camsAlongRoute().
export default function CctvPanel({ hub, route, onClose }) {
  const cams = useMemo(
    () => route ? route.cams : (CCTV_HUB_CAMS[hub.id] ?? []).map((c) => ({ ...c, kind: 'hls', dist: distKm(hub.pos, [c.lat, c.lng]) })).sort((a, b) => a.dist - b.dist),
    [hub, route]
  )
  const all = useMemo(() => [...cams, ...(COMPANY.cctvFallback ? JAKARTA_FALLBACK : []).map((c) => ({ ...c, kind: 'embed', fallback: true }))], [cams])
  const where = (c) => c.along != null ? `${c.along.toFixed(1).replace('.', ',')} km dari awal rute` : c.dist != null ? `${c.dist.toFixed(1).replace('.', ',')} km dari hub` : null
  const [sel, setSel] = useState(0)
  const [nonce, setNonce] = useState(0)
  const [probe, setProbe] = useState({}) // id -> ok | off
  const manual = useRef(false)

  useEffect(() => { setSel(0); setNonce(0); manual.current = false }, [hub?.id, route?.key])

  // cek ringan: apakah manifest tiap kamera terbaca (satu permintaan per kamera saat panel dibuka)
  useEffect(() => {
    const ac = new AbortController()
    setProbe({})
    cams.forEach(async (c) => {
      try {
        const t = setTimeout(() => ac.abort(), 7000)
        const r = await fetch(c.hls, { signal: ac.signal, cache: 'no-store' })
        const txt = r.ok ? await r.text() : ''
        clearTimeout(t)
        setProbe((p) => ({ ...p, [c.id]: txt.includes('#EXTM3U') ? 'ok' : 'off' }))
      } catch { setProbe((p) => ({ ...p, [c.id]: 'off' })) }
    })
    return () => ac.abort()
  }, [cams])

  // otomatis pilih kamera terdekat yang manifest-nya terbaca, kecuali pengguna sudah memilih sendiri
  useEffect(() => {
    if (manual.current) return
    const first = cams.findIndex((c) => probe[c.id] === 'ok')
    if (first >= 0 && probe[cams[sel]?.id] !== 'ok') setSel(first)
    const done = cams.every((c) => probe[c.id])
    if (done && first < 0) setSel(cams.length) // tidak ada yang bisa diputar: tampilkan kamera cadangan portal DKI
  }, [probe]) // eslint-disable-line
  const pick = (i) => { manual.current = true; setSel(i) }
  const next = () => { manual.current = true; setSel((i) => { const n = cams.findIndex((c, k) => k > i && probe[c.id] !== 'off'); return n >= 0 ? n : cams.length }) }
  const autoNext = () => {
    if (manual.current) return
    setSel((i) => { const n = cams.findIndex((c, k) => k > i && probe[c.id] === 'ok'); return n >= 0 ? n : cams.length })
  }
  const cur = all[sel] ?? all[0]
  if (!cur) return (
    <aside className="fp cctv">
      <div className="fp-head">
        <div className="cctv-ic"><Video size={18} /></div>
        <div><b>{route ? route.title : `Pemantauan ${hub.name}`}</b><span>Belum ada kamera publik</span></div>
        <button className="iconbtn" onClick={onClose} aria-label="Tutup"><X size={16} /></button>
      </div>
      <div className="cctv-note"><Info size={12} /><span>Katalog CCTV publik yang terhubung saat ini hanya mencakup Jabodetabek, jadi belum ada kamera untuk wilayah {COMPANY.region}. Pemantauan lalu lintas dan kejadian tetap bisa dicoba lewat mode demo di tab CCTV AI.</span></div>
    </aside>
  )
  return (
    <aside className="fp cctv">
      <div className="fp-head">
        <div className="cctv-ic"><Video size={18} /></div>
        <div><b>{route ? route.title : `Pemantauan ${hub.name}`}</b><span>{route ? 'CCTV di sepanjang rute · siaran langsung' : 'CCTV jalan dan tol terdekat · siaran langsung'}</span></div>
        <button className="iconbtn" onClick={onClose} aria-label="Tutup"><X size={16} /></button>
      </div>

      {cur.kind === 'hls' ? <HlsPlayer src={cur.hls} nonce={nonce} onNext={next} onFail={autoNext} /> : (
        <div className="cctv-view"><iframe title={cur.name} src={cur.embed} allowFullScreen referrerPolicy="no-referrer" /></div>
      )}
      <div className="cctv-cap">
        <div><b>{cur.name}</b><span>{cur.road} · {cur.op}{where(cur) ? ` · ${where(cur)}` : ' · pusat kota, bukan di rute'}</span></div>
        {cur.kind === 'hls' && <button className="iconbtn" onClick={() => setNonce(nonce + 1)} aria-label="Muat ulang"><RefreshCw size={14} /></button>}
      </div>

      <div className="fp-sec"><span>{route ? 'Kamera sepanjang rute' : 'Kamera di sekitar hub'}</span><span className="sm">{cams.length} kamera</span></div>
      <div className="cctv-list">
        {all.map((c, i) => (
          <button key={c.id} className={`cctv-item ${i === sel ? 'on' : ''}`} onClick={() => pick(i)}>
            <i className={`pdot ${c.kind === 'embed' ? 'emb' : probe[c.id] ?? 'chk'}`} title={c.kind === 'embed' ? 'Portal resmi Pemprov DKI' : probe[c.id] === 'ok' ? 'Manifest terbaca' : probe[c.id] === 'off' ? 'Tidak aktif atau diblokir browser' : 'Memeriksa…'} />
            <span><b>{c.name}</b><small>{c.op}{c.along != null ? ` · km ${c.along.toFixed(1).replace('.', ',')}` : c.dist != null ? ` · ${c.dist.toFixed(1).replace('.', ',')} km` : ' · cadangan'}</small></span>
          </button>
        ))}
      </div>
      <div className="cctv-note">
        <Info size={12} />
        <span>Video ini <b>nyata dan langsung</b>, sedangkan posisi armada di peta adalah simulasi. {route ? <>Kamera dipilih dalam 2 km dari garis rencana (bukan jalan sesungguhnya), jadi posisinya perkiraan. </> : null}Ini kamera jalan umum, <b>bukan CCTV gudang</b>. Sumber:{' '}
          <a href="https://bpjt.pu.go.id/cctv/" target="_blank" rel="noreferrer">BPJT (Kementerian PU) <ExternalLink size={10} /></a> dan{' '}
          <a href="https://jakcctv.jakarta.go.id/publik" target="_blank" rel="noreferrer">CCTV Publik DKI Jakarta <ExternalLink size={10} /></a>. Hak tayang tetap milik operator.</span>
      </div>
    </aside>
  )
}
