// Klien LAKA (chat). Server memegang API key. Hasil divalidasi: aksi dibatasi daftar putih, dan jawaban yang
// memuat angka di luar konteks konsol ditandai (flagged) agar dispatcher tahu itu tidak terverifikasi.
import { numbersIn } from './tarifAgent.js'
import { activeCompanyId } from '../data/data.js'

const ACTIONS = new Set(['open_tarif', 'go_plan', 'go_track', 'go_data', 'go_resources'])

export async function askLaka(messages, context, signal) {
  const r = await fetch('/api/agent/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, context, company: activeCompanyId() }), signal })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Server agen menjawab ${r.status}`)
  const sources = Array.isArray(j.sources) ? j.sources.filter((x) => x && x.file && x.n).map((x) => ({ n: x.n, file: x.file, heading: x.heading, text: String(x.text ?? '') })) : []
  // angka yang sah: dari data konsol atau dari kutipan dokumen yang dikutip
  const known = numbersIn(JSON.stringify(context) + ' ' + sources.map((x) => x.text).join(' '))
  const reply = String(j.reply ?? '').trim()
  const flagged = [...numbersIn(reply.replace(/\[\d+\]/g, ''))].some((n) => n > 24 && !known.has(n))
  const vendorIds = new Set((context.vendor ?? []).map((v) => v.id))
  const actions = (Array.isArray(j.actions) ? j.actions : [])
    .filter((a) => a && ACTIONS.has(a.type) && (a.type !== 'open_tarif' || vendorIds.has(a.vendorId)))
    .slice(0, 2).map((a) => ({ type: a.type, vendorId: a.vendorId, label: String(a.label || '').slice(0, 40) || a.type }))
  return { reply: reply || 'Maaf, saya belum bisa menjawab itu.', flagged, actions, sources }
}
