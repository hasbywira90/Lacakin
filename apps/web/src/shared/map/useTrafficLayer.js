// Lapisan lalu lintas langsung di peta, seperti warna jalan di Google Maps: tile TomTom Traffic Flow (hijau lancar,
// oranye padat, merah macet, relatif terhadap kecepatan bebas) dan penanda insiden (kecelakaan, penutupan, pekerjaan
// jalan). Semua lewat server (/api/traffic/...), jadi kunci API tidak pernah sampai ke browser. Diperbarui tiap 2 menit.
import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'

const REFRESH = 2 * 60 * 1000
const tileUrl = (t) => `/api/traffic/tile/{z}/{x}/{y}.png?t=${t}`

export const INCIDENT_LABEL = {
  kecelakaan: 'Kecelakaan', macet: 'Macet', lajur_ditutup: 'Lajur ditutup', jalan_ditutup: 'Jalan ditutup', pekerjaan_jalan: 'Pekerjaan jalan',
  banjir: 'Banjir', kendaraan_mogok: 'Kendaraan mogok', jalan_licin: 'Jalan licin', kabut: 'Kabut', angin: 'Angin kencang', lainnya: 'Gangguan',
}
const SEVERE = new Set(['kecelakaan', 'jalan_ditutup', 'banjir'])
// macet biasa sudah terlihat dari warna jalan; penanda hanya untuk kejadian yang tidak tampak dari warna
const shownOnMap = (it) => it.kind !== 'macet' && it.kind !== 'lainnya'
const MAX_MARKERS = 60 // yang paling berdampak saja (tingkat keparahan, lalu lama tundaan)
const impact = (it) => (SEVERE.has(it.kind) ? 1000 : 0) + (it.magnitude ?? 0) * 100 + Math.min(99, (it.delayS ?? 0) / 60)

// on: lapisan tampil; below: id layer yang harus tetap di atas lalu lintas (mis. rute). Mengembalikan status dan insiden.
export function useTrafficLayer(mapRef, ready, on, below) {
  const [state, setState] = useState({ status: 'idle', items: [], ts: null, error: null })
  const markers = useRef([])

  // tile warna jalan
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    if (!map.getSource('traffic-live')) {
      map.addSource('traffic-live', { type: 'raster', tiles: [tileUrl(Date.now())], tileSize: 256, minzoom: 5, maxzoom: 18, attribution: 'Lalu lintas © TomTom' })
      map.addLayer({ id: 'traffic-live', type: 'raster', source: 'traffic-live', paint: { 'raster-opacity': 0.9 } }, below && map.getLayer(below) ? below : undefined)
    }
    map.setLayoutProperty('traffic-live', 'visibility', on ? 'visible' : 'none')
    if (!on) return
    const i = setInterval(() => map.getSource('traffic-live')?.setTiles([tileUrl(Date.now())]), REFRESH)
    return () => clearInterval(i)
  }, [ready, on, mapRef, below])

  // insiden di area yang sedang terlihat
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !on) { markers.current.forEach((m) => m.remove()); markers.current = []; return }
    let alive = true, timer = null
    const load = async () => {
      if (map.getZoom() < 9) { setState((s) => ({ ...s, status: 'zoom', items: [] })); draw([]); return }
      const b = map.getBounds()
      const w = Math.min(0.88, b.getEast() - b.getWest()), h = Math.min(0.88, b.getNorth() - b.getSouth()) // batas server 0,9°
      const c = b.getCenter(), bbox = [c.lng - w / 2, c.lat - h / 2, c.lng + w / 2, c.lat + h / 2].map((v) => v.toFixed(4)).join(',')
      try {
        const r = await fetch(`/api/traffic/incidents?bbox=${bbox}`)
        const j = await r.json().catch(() => ({}))
        if (!alive) return
        if (!r.ok) { setState({ status: r.status === 503 ? 'off' : 'error', items: [], ts: null, error: j.error ?? `Server menjawab ${r.status}` }); draw([]); return }
        const items = j.items.filter(shownOnMap).sort((a, b) => impact(b) - impact(a)).slice(0, MAX_MARKERS)
        setState({ status: 'ok', items, ts: j.ts, error: null, jams: j.items.length - j.items.filter(shownOnMap).length }); draw(items)
      } catch (e) { if (alive) setState({ status: 'error', items: [], ts: null, error: e.message }) }
    }
    const draw = (items) => {
      markers.current.forEach((m) => m.remove())
      markers.current = items.map((it) => {
        const el = document.createElement('div')
        el.className = `tf-inc ${SEVERE.has(it.kind) ? 'sev' : ''}`
        el.textContent = '!'
        const text = [INCIDENT_LABEL[it.kind], it.road, it.from && it.to ? `${it.from} → ${it.to}` : it.from, it.text, it.delayS ? `tunda ±${Math.round(it.delayS / 60)} menit` : null].filter(Boolean)
        const pop = new maplibregl.Popup({ offset: 12, closeButton: false })
        const box = document.createElement('div'); box.className = 'tf-pop'
        text.forEach((t, i) => { const p = document.createElement(i ? 'span' : 'b'); p.textContent = t; box.appendChild(p) })
        pop.setDOMContent(box)
        return new maplibregl.Marker({ element: el }).setLngLat([it.lng, it.lat]).setPopup(pop).addTo(map)
      })
    }
    const onMove = () => { clearTimeout(timer); timer = setTimeout(load, 600) }
    load()
    map.on('moveend', onMove)
    const i = setInterval(load, REFRESH)
    return () => { alive = false; clearTimeout(timer); clearInterval(i); map.off('moveend', onMove); markers.current.forEach((m) => m.remove()); markers.current = [] }
  }, [ready, on, mapRef])

  return state
}
