// Bentuk jalan per ruas dari mesin rute (OSRM lewat /api/route/geometry), agar rute dan kendaraan di peta menyusuri
// jalan, bukan garis lurus. Hasil disimpan di memori modul selama tab terbuka; ruas yang sama tidak diminta ulang.
// Tanpa mesin rute (503) atau saat gagal, lineOf mengembalikan null dan peta kembali ke garis lurus.
import { useEffect, useMemo, useState } from 'react'

const CHUNK = 150
const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
const legKey = (a, b) => `${key(a)}>${key(b)}`
const lines = new Map() // legKey -> [[lat, lng], ...] | null

// legs: [[a, b], ...]. Mengembalikan { lineOf(a, b), status: 'idle'|'loading'|'ok'|'off'|'error', rev }
export function useRoadLines(legs) {
  const [state, setState] = useState({ status: 'idle', rev: 0, error: null })
  const missing = useMemo(() => {
    const seen = new Set(), out = []
    for (const [a, b] of legs) {
      const k = legKey(a, b)
      if (!lines.has(k) && !seen.has(k)) { seen.add(k); out.push([a, b]) }
    }
    return out
  }, [legs])

  useEffect(() => {
    if (!missing.length) { setState((s) => (s.status === 'idle' || s.status === 'loading' ? { ...s, status: 'ok' } : s)); return }
    let alive = true
    setState((s) => ({ ...s, status: 'loading' }))
    ;(async () => {
      for (let i = 0; i < missing.length; i += CHUNK) {
        const part = missing.slice(i, i + CHUNK)
        try {
          const r = await fetch('/api/route/geometry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ legs: part }) })
          const j = await r.json().catch(() => ({}))
          if (!r.ok) { if (alive) setState((s) => ({ ...s, status: r.status === 503 ? 'off' : 'error', error: j.error ?? `Server menjawab ${r.status}` })); return }
          part.forEach(([a, b], n) => lines.set(legKey(a, b), j.lines?.[n] ?? null))
        } catch (e) { if (alive) setState((s) => ({ ...s, status: 'error', error: e.message })); return }
        if (alive) setState((s) => ({ ...s, rev: s.rev + 1 })) // gambar ulang per bagian, tidak menunggu semuanya
      }
      if (alive) setState((s) => ({ ...s, status: 'ok', error: null }))
    })()
    return () => { alive = false }
  }, [missing])

  const lineOf = useMemo(() => (a, b) => lines.get(legKey(a, b)) ?? null, [state.rev]) // eslint-disable-line react-hooks/exhaustive-deps
  return { lineOf, ...state }
}

// semua ruas yang dilalui satu rencana: armada sendiri hub -> stop -> ... -> hub, vendor hub -> tujuan -> hub
export function planLegs(plan) {
  if (!plan) return []
  const out = []
  for (const r of plan.routes ?? []) if (r.seq?.length) for (let i = 0; i < r.path.length - 1; i++) out.push([r.path[i], r.path[i + 1]])
  for (const r of plan.vendorTrips ?? []) out.push([r.path[0], r.path[1]], [r.path[1], r.path[0]])
  return out
}
