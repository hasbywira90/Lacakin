import { useRef, useState } from 'react'
import { draftRequest } from '@lacakin/core/tarifAgent.js'
import { askLaka } from '@lacakin/core/lakaAgent.js'

let seq = 0
// contoh balasan SIMULASI (vendor belum benar-benar dihubungi); boleh diubah untuk menguji balasan yang ambigu
export const sampleReply = (v) => `Selamat siang pak. Mulai Senin tarif kami naik jadi ${new Intl.NumberFormat('id-ID').format(Math.round((v.perKm * 1.08) / 100) * 100)}/km ya. Yang lain masih sama.`

// State percakapan LAKA. Dipegang di level konsol agar tidak hilang saat pindah tab.
export function useLaka({ go }) {
  const [chat, setChat] = useState([])
  const ref = useRef(chat); ref.current = chat
  const patch = (id, p) => setChat((c) => c.map((m) => (m.id === id ? { ...m, ...p } : m)))
  const patchFlow = (id, p) => setChat((c) => c.map((m) => (m.id === id ? { ...m, flow: { ...m.flow, ...p } } : m)))

  // alur tarif vendor sebagai pesan di percakapan (draft → balasan simulasi → persetujuan)
  const openTarif = (vendor) => {
    go('laka')
    if (ref.current.some((m) => m.kind === 'tarif' && m.vendorId === vendor.id && m.flow.step !== 'done')) return
    const id = ++seq
    setChat((c) => [...c, { id, role: 'bot', kind: 'tarif', vendorId: vendor.id, flow: { step: 'draft', msg: '', busy: true, reply: sampleReply(vendor), res: null, err: null } }])
    draftRequest(vendor).then((d) => patchFlow(id, { msg: d.text, busy: false })).catch((e) => patchFlow(id, { err: e.message, busy: false }))
  }

  const send = async (text, ctx) => {
    const t = text.trim(); if (!t) return
    const uid = ++seq, bid = ++seq
    const history = [...ref.current.filter((m) => m.text), { role: 'user', text: t }]
    setChat((c) => [...c, { id: uid, role: 'user', text: t }, { id: bid, role: 'bot', loading: true }])
    try {
      const r = await askLaka(history, ctx)
      patch(bid, { loading: false, text: r.reply, flagged: r.flagged, actions: r.actions, sources: r.sources })
    } catch (e) { patch(bid, { loading: false, text: null, err: e.message, retry: t }) }
  }
  return { chat, send, openTarif, patchFlow, clear: () => setChat([]) }
}
