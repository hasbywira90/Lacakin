// Panduan langkah di Pusat Keputusan: persiapan awal (sekali) dan alur satu hari kerja dispatcher.
// Status tiap langkah dibaca dari data yang sudah ada; panduan tidak mengubah apa pun, hanya mengarahkan ke menu yang tepat.
import { Check, ChevronRight, X } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'

function Step({ n, title, detail, state, action }) {
  return (
    <li className={`gd-step ${state}`}>
      <span className="gd-n" aria-hidden="true">{state === 'done' ? <Check size={13} strokeWidth={3} /> : n}</span>
      <span className="gd-t"><b>{title}</b><small>{detail}</small></span>
      {action && state !== 'done' && <button className={`btn ${state === 'now' ? 'primary' : ''} gd-go`} onClick={action.go}>{action.label} <ChevronRight size={13} /></button>}
      <span className="sr-only">{state === 'done' ? 'selesai' : state === 'now' ? 'langkah sekarang' : 'belum'}</span>
    </li>
  )
}

export default function DayGuide({ pending }) {
  const { source, orders, approved, go, setup, guideHidden, setGuideHidden, locations } = useApp()
  const hour = new Date().getHours()

  // ---- persiapan awal ----
  const nLoc = Object.keys(locations.items ?? {}).length
  const prep = [
    { title: 'Hub dan depo', done: setup.hubs, detail: setup.hubs ? 'Sudah diunggah' : 'Wajib, unggah dulu', to: 'data' },
    { title: 'Klien', done: setup.clients, detail: setup.clients ? 'Sudah diunggah' : 'Penalti telat per klien', to: 'data' },
    { title: 'Lokasi pelanggan', done: nLoc > 0, detail: nLoc ? `${nLoc} lokasi` : 'Agar tujuan cukup ditulis namanya', to: 'data' },
    { title: 'Armada sendiri', done: setup.fleet, detail: setup.fleet ? 'Sudah diunggah' : 'Wajib, belum ada', to: 'data' },
    { title: 'Vendor dan tarif', done: setup.vendors, detail: setup.vendors ? 'Sudah diisi' : 'Belum ada vendor', to: 'data' },
    { title: 'Biaya armada', done: setup.costs, detail: setup.costs ? 'Sudah disesuaikan' : 'Masih asumsi bawaan', to: 'settings' },
  ]
  const prepDone = prep.filter((p) => p.done).length
  const showPrep = prepDone < prep.length && !guideHidden

  // ---- alur hari ini ----
  const uploaded = source.kind === 'unggahan' && !source.validation?.fatal
  const now = !uploaded ? 1 : !approved ? 2 : hour >= 16 ? 4 : 3
  const done = { 1: uploaded, 2: approved }
  const st = (i) => (done[i] ? 'done' : i === now ? 'now' : 'next')

  return (
    <section className="card gd" aria-label="Panduan langkah">
      {showPrep && (
        <div className="gd-prep">
          <div className="gd-h"><b>Persiapan awal</b><span>{prepDone} dari {prep.length} · cukup sekali, berlaku untuk hari-hari berikutnya</span>
            <button className="iconbtn gd-x" onClick={() => setGuideHidden(true)} aria-label="Sembunyikan persiapan awal" title="Sembunyikan"><X size={14} /></button></div>
          <ul className="gd-chips">
            {prep.map((p) => (
              <li key={p.title} className={p.done ? 'done' : ''}>
                <button onClick={() => go(p.to)} disabled={p.done} title={p.done ? 'Selesai' : `Buka ${p.to === 'settings' ? 'Pengaturan' : 'Data & Validasi'}`}>
                  {p.done ? <Check size={13} strokeWidth={3} /> : <i aria-hidden="true" />}<span><b>{p.title}</b><small>{p.detail}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="gd-h"><b>Langkah hari ini</b>
        {!showPrep && prepDone < prep.length && <button className="linkbtn gd-reopen" onClick={() => setGuideHidden(false)}>Persiapan awal {prepDone}/{prep.length}</button>}</div>
      <ol className="gd-day">
        <Step n={1} state={st(1)} title="Unggah order hari ini"
          detail={uploaded ? `${orders.length} order · ${source.name}` : 'Belum ada order hari ini'}
          action={{ label: 'Unggah', go: () => go('data') }} />
        <Step n={2} state={st(2)} title="Tinjau dan setujui rencana"
          detail={approved ? 'Disetujui; tugas sudah dikirim' : pending ? `${pending} menunggu di kotak masuk` : 'Periksa daftar di bawah'}
          action={{ label: 'Skenario', go: () => go('plan') }} />
        <Step n={3} state={st(3)} title="Pantau pengiriman"
          detail="Posisi truk, risiko telat, dan laporan driver"
          action={{ label: 'Buka peta', go: () => go('track') }} />
        <Step n={4} state={st(4)} title="Tutup hari"
          detail="Lihat hasil dan unduh laporan"
          action={{ label: 'Lihat laporan', go: () => go('report') }} />
      </ol>
    </section>
  )
}
