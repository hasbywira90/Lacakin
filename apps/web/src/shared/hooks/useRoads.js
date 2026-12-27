import { useEffect, useMemo, useState } from 'react'
import { routePoints, pointKey, fetchRoadKm, routingStatus } from '@lacakin/core/planning'

// Jarak jalan untuk order aktif. Selama mesin rute belum diatur, gagal, atau masih memuat, km = null dan solver memakai
// garis lurus x 1,3 (label di sidebar menyebutkan sumbernya).
// state: { mode: 'memeriksa' | 'mati' | 'memuat' | 'jalan' | 'galat', km, host, error, unreachable, outside }
export function useRoads(orders) {
  const points = useMemo(() => routePoints(orders), [orders])
  const key = points.map(pointKey).join('|')
  const [st, setSt] = useState({ mode: 'memeriksa', km: null })
  const [enabled, setEnabled] = useState(null)
  useEffect(() => {
    const ac = new AbortController()
    routingStatus(ac.signal).then((s) => { if (!ac.signal.aborted) setEnabled(s) })
    return () => ac.abort()
  }, [])
  useEffect(() => {
    if (!enabled) return
    if (!enabled.enabled) { setSt({ mode: 'mati', km: null, error: enabled.error }); return }
    const ac = new AbortController()
    setSt((s) => ({ ...s, mode: 'memuat', host: enabled.host }))
    fetchRoadKm(points, ac.signal)
      .then((r) => setSt({ mode: 'jalan', km: r.km, host: r.host, unreachable: r.unreachable, outside: r.outside }))
      .catch((e) => { if (!ac.signal.aborted) setSt({ mode: 'galat', km: null, host: enabled.host, error: e.message }) })
    return () => ac.abort()
  }, [enabled, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return st
}

// keterangan sumber jarak untuk legenda peta rencana
export const roadsNote = (r) => {
  const n = r.outside?.length ?? 0
  if (r.mode === 'jalan') return `Jarak jalan (OSRM)${n ? `, ${n} titik di luar peta memakai garis lurus × 1,3` : ''}`
  return r.mode === 'memuat' || r.mode === 'memeriksa' ? 'Jarak garis lurus × 1,3 selama jarak jalan dimuat' : 'Jarak garis lurus × 1,3'
}

export const roadsLabel = (r, lang = 'id') => {
  const id = { memeriksa: 'Memeriksa…', mati: 'Garis lurus × 1,3', memuat: 'Memuat jarak jalan…', jalan: 'Jalan (OSRM)', galat: 'Garis lurus × 1,3 (gagal)' }
  const en = { memeriksa: 'Checking…', mati: 'Straight line × 1.3', memuat: 'Loading road distances…', jalan: 'Road (OSRM)', galat: 'Straight line × 1.3 (failed)' }
  const n = r.mode === 'jalan' ? r.outside?.length ?? 0 : 0
  if (n) return lang === 'id' ? `OSRM · ${n} di luar peta` : `OSRM · ${n} off map`
  return (lang === 'id' ? id : en)[r.mode]
}
