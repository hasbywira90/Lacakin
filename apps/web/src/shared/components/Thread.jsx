import { useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'

export const fmtWhen = (ts) => {
  const d = new Date(ts), today = new Date()
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === today.toDateString() ? t : `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${t}`
}

// Percakapan pada satu tiket. viewer = 'driver' atau 'cs' menentukan sisi pesan "milik saya".
export default function Thread({ messages, viewer, name, onSend, placeholder = 'Tulis balasan…', disabled, readOnly }) {
  const [text, setText] = useState('')
  const list = useRef(null)
  // gulir kotak percakapannya saja; scrollIntoView ikut menggeser seluruh halaman (terasa di ponsel driver)
  useEffect(() => { list.current.scrollTop = list.current.scrollHeight }, [messages.length])
  const send = (e) => {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    onSend({ from: viewer, name, text: v })
    setText('')
  }
  return (
    <div className="thread">
      <div className="thread-list" ref={list}>
        {messages.map((m, i) => (
          <div key={i} className={`bub ${m.from === viewer ? 'me' : ''}`}>
            <div className="bub-meta">{m.name} · {fmtWhen(m.ts)}</div>
            <div className="bub-text">{m.text}</div>
          </div>
        ))}
        {!messages.length && <div className="fine">Belum ada pesan.</div>}
      </div>
      {!readOnly && <form className="thread-in" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} disabled={disabled} />
        <button className="btn primary" type="submit" disabled={disabled || !text.trim()}><Send size={14} /> Kirim</button>
      </form>}
    </div>
  )
}
