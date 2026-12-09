// Analisis AI atas prediksi rute (sisi klien). LLM hanya menafsirkan angka hasil hitung kode; catatannya DIVALIDASI:
// bila memuat angka yang tidak ada di data masukan, catatan itu dibuang dan diganti keterangan templat.
import { numbersIn } from './tarifAgent.js'

export async function analyseRoutes(brief, weatherSummary, signal) {
  const r = await fetch('/api/agent/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ routes: brief, weather: weatherSummary }), signal })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Server agen menjawab ${r.status}`)
  const known = numbersIn(JSON.stringify(brief) + ' ' + weatherSummary)
  // jam "09:30" dan "10.5" muncul sebagai potongan angka; izinkan bilangan 0–59 dan jam 0–24 dari data
  const ok = (txt) => [...numbersIn(txt ?? '')].every((n) => known.has(n) || n <= 24)
  const byId = {}
  for (const x of j.routes ?? []) if (x?.id) byId[x.id] = { note: ok(x.note) ? x.note : null, action: ok(x.action) ? x.action : null, dropped: !ok(x.note) || !ok(x.action) }
  return { overview: ok(j.overview) ? j.overview : null, byId }
}
