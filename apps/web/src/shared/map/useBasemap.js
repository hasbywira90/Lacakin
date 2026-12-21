import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

maplibregl.setWorkerUrl(workerUrl)

// Peta vektor OpenFreeMap (skema OpenMapTiles, tanpa API key) + gedung 3D opsional.
export const STYLE = 'https://tiles.openfreemap.org/styles/positron'

export function useBasemap(containerRef, { center, zoom, onLoad }) {
  const mapRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [threeD, setThreeD] = useState(false)
  const cb = useRef(onLoad); cb.current = onLoad

  useEffect(() => {
    const el = containerRef.current
    el.dataset.loading = '' // keadaan memuat: ditampilkan lewat CSS sampai ubin pertama selesai digambar
    const map = new maplibregl.Map({ container: el, style: STYLE, center, zoom, attributionControl: false, maxPitch: 70 })
    mapRef.current = map
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Lalu lintas © TomTom' }), 'bottom-right')
    map.on('load', () => {
      map.addLayer({
        id: 'bld3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13,
        layout: { visibility: 'none' },
        paint: { 'fill-extrusion-color': '#dde3ea', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.9 },
      })
      cb.current?.(map)
      delete el.dataset.loading
      setReady(true)
    })
    return () => { map.remove(); mapRef.current = null; setReady(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setLayoutProperty('bld3d', 'visibility', threeD ? 'visible' : 'none')
    map.easeTo({ pitch: threeD ? 62 : 0, bearing: threeD ? -18 : 0, duration: 700 })
  }, [threeD, ready])

  return { mapRef, ready, threeD, setThreeD }
}

export { maplibregl }
