// Agen tarif vendor (sisi klien). Memanggil /api/agent/* (server memegang API key) dan MEMVALIDASI hasilnya:
// angka yang dikembalikan model hanya diterima bila benar-benar tertulis di balasan vendor.
async function call(path, body) {
  const r = await fetch(`/api/agent/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Server agen menjawab ${r.status}`)
  return j
}

export const draftRequest = (vendor) => call('draft', { vendor: vendor.name, ageDays: vendor.rateAgeDays })

// semua angka yang tertulis di teks, dinormalisasi: "4.200" "4,2rb" "4200" "4,2 ribu" → 4200
export function numbersIn(text) {
  const out = new Set()
  for (const m of text.toLowerCase().matchAll(/(\d+(?:[.,]\d+)*)\s*(rb|ribu|k|jt|juta)?(?![a-z])/g)) {
    const tok = m[1], mult = /^(rb|ribu|k)$/.test(m[2] ?? '') ? 1e3 : /^(jt|juta)$/.test(m[2] ?? '') ? 1e6 : 1
    const dec = parseFloat(tok.replace(',', '.'))
    if (!Number.isNaN(dec)) out.add(Math.round(dec * mult))
    if (/^\d{1,3}([.,]\d{3})+$/.test(tok)) out.add(Math.round(parseFloat(tok.replace(/[.,]/g, '')) * mult)) // pemisah ribuan
  }
  return out
}

export async function parseReply(vendor, reply) {
  const raw = await call('parse', { vendor: vendor.name, reply, current: { base: vendor.base, perKm: vendor.perKm, perKg: vendor.perKg, min: vendor.min } })
  const seen = numbersIn(reply), rates = {}, rejected = []
  for (const k of ['base', 'perKm', 'perKg', 'min']) {
    const v = raw[k]
    if (v == null) continue
    if (typeof v === 'number' && v > 0 && seen.has(Math.round(v))) rates[k] = v
    else rejected.push(k) // model menyebut angka yang tidak ada di balasan: ditolak
  }
  return { rates, rejected, effective: raw.effective ?? null, unclear: !!raw.unclear || rejected.length > 0, question: raw.question ?? null, summary: raw.summary ?? '' }
}
