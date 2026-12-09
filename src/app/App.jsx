import { useEffect, useMemo, useRef, useState } from 'react'
import { LayoutGrid, SlidersHorizontal, Radar, Database, Truck, FileBarChart, ShieldCheck, FlaskConical, Power, TriangleAlert, Loader, FlaskRound, LogOut, Headset, Smartphone, Menu, MessageCircle } from 'lucide-react'
import { Ctx, Logo } from '../shared/components/ui.jsx'
import Login from '../features/auth/Login.jsx'
import DriverShell from '../features/driver/DriverShell.jsx'
import CsShell from '../features/customer-service/CsShell.jsx'
import Tickets from '../features/customer-service/Tickets.jsx'
import Drivers from '../features/dispatcher/Drivers.jsx'
import { useWeather } from '../core/weather.js'
import { useVision } from '../core/vision.js'
import { computeReplan } from '../core/replan.js'
import { replay } from '../core/solver.js'
import { postChat } from '../core/store.js'
import { genOrders, VEHICLES, VENDORS, DRIVERS, CS_ACCOUNT, DISPATCHER, COMPANY, activeCompanyId, switchCompany } from '../core/data.js'
import { solve, manualPlan, PRESETS } from '../core/solver.js'
import { validateCsv } from '../core/validate.js'
import { useShared, publishPlan, getSession, setSession, clearSession } from '../core/store.js'
import Command from '../features/dispatcher/Command.jsx'
import Plan from '../features/dispatcher/Plan.jsx'
import Track from '../features/dispatcher/Track.jsx'
import DataPage from '../features/dispatcher/DataPage.jsx'
import Resources from '../features/dispatcher/Resources.jsx'
import Report from '../features/dispatcher/Report.jsx'
import Laka from '../features/laka/Laka.jsx'
import { useLaka } from '../features/laka/useLaka.js'
import { buildInboxCards } from '../features/laka/inboxCards.js'

const NAV = [
  { k: 'command', I: LayoutGrid, id: ['Pusat Keputusan', 'Alokasi · persetujuan', 'Rencana alokasi hari ini dan keputusan Anda'], en: ['Decision Center', 'Allocation · approval', "Today's allocation plan and your decisions"] },
  { k: 'laka', I: MessageCircle, id: ['LAKA', 'Kotak masuk · asisten AI', 'Keputusan yang menunggu Anda, dan tanya-jawab dengan LAKA'], en: ['LAKA', 'Inbox · AI assistant', 'Decisions awaiting you, and Q&A with LAKA'] },
  { k: 'plan', I: SlidersHorizontal, id: ['Rencana & Skenario', 'Sendiri atau vendor', 'Armada sendiri atau vendor: bandingkan skenario sebelum dispatch'], en: ['Plan & Scenarios', 'Own fleet or vendor', 'Own fleet or vendor: compare scenarios before dispatch'] },
  { k: 'track', I: Radar, id: ['Pelacakan Armada', 'Posisi · jadwal', 'Posisi setiap kendaraan terhadap rencana, perkiraan tiba, dan risiko telat'], en: ['Fleet Tracking', 'Position · schedule', 'Every vehicle against the plan, with ETA and late risk'] },
  { k: 'drivers', I: Smartphone, id: ['Pengemudi', 'Aplikasi Driver · pesan', 'Siapa yang aktif di aplikasi, apa yang dipindai, dan jalur pesan ke masing-masing'], en: ['Drivers', 'Driver App · messages', 'Who is active in the app, what was scanned, and the message channel to each'] },
  { k: 'data', I: Database, id: ['Data & Validasi', 'Order · tarif · CSV', 'Order, armada, dan tarif: apa yang layak dihitung'], en: ['Data & Validation', 'Orders · rates · CSV', 'Orders, fleet, and rates: what is fit to compute'] },
  { k: 'resources', I: Truck, id: ['Armada & Vendor', 'Utilisasi · kartu tarif', 'Utilisasi armada sendiri dan kartu tarif vendor'], en: ['Fleet & Vendors', 'Utilisation · rate cards', 'Own-fleet utilisation and vendor rate cards'] },
  { k: 'tickets', I: Headset, id: ['Layanan Pelanggan', 'Laporan driver · tiket', 'Semua laporan driver masuk ke sini dan ditangani Customer Service'], en: ['Customer Service', 'Driver reports · tickets', 'All driver reports are routed here and handled by Customer Service'] },
  { k: 'report', I: FileBarChart, id: ['Laporan & Validasi', 'Selisih · hipotesis', 'Selisih terhadap rencana manual dan hipotesis yang diuji'], en: ['Report & Validation', 'Delta · hypotheses', 'Delta against the manual plan and the hypotheses under test'] },
]

function useClock() {
  const [t, setT] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setT(new Date()), 1000); return () => clearInterval(i) }, [])
  return t.toLocaleTimeString('en-GB', { hour12: false }) + ' WIB'
}

// Hitung rencana di luar render utama agar UI tidak membeku (solver ~100–300 ms per skenario).
function usePlans(orders, broken, custom, scenario, vendors) {
  const [state, setState] = useState({ ready: false, manual: null, scen: {}, custom: null })
  const vehicles = useMemo(() => VEHICLES.filter((v) => !broken.includes(v.id)), [broken])
  const ctx = useMemo(() => ({ orders, vehicles, vendors }), [orders, vehicles, vendors])
  const alive = useRef(0)
  useEffect(() => {
    const run = ++alive.current
    setState((s) => ({ ...s, ready: false }))
    const t = setTimeout(() => {
      const manual = manualPlan(ctx)
      const first = Object.fromEntries(Object.entries(PRESETS).map(([k, w]) => [k, solve(ctx, w)]))
      const seeds = Object.values(first).map((p) => p.assign)
      const scen = Object.fromEntries(Object.entries(PRESETS).map(([k, w]) => [k, solve(ctx, w, seeds)]))
      if (run === alive.current) setState({ ready: true, manual, scen, custom: null })
    }, 30)
    return () => clearTimeout(t)
  }, [ctx])
  const [cust, setCust] = useState(null)
  useEffect(() => {
    if (scenario !== 'kustom' || !state.ready) return
    const t = setTimeout(() => setCust(solve(ctx, custom, Object.values(state.scen).map((p) => p.assign))), 200)
    return () => clearTimeout(t)
  }, [custom, scenario, state.ready, state.scen, ctx])
  return { ...state, custom: cust, ctx }
}

function Console({ onLogout }) {
  const [tab, setTab0] = useState(() => (import.meta.env.DEV && new URLSearchParams(location.search).get('tab')) || 'command') // ?tab=... hanya di mode dev, untuk pemeriksaan visual
  const [navOpen, setNavOpen] = useState(false)
  const setTab = (k) => { setTab0(k); setNavOpen(false) }
  const [lang, setLang] = useState('id')
  const [orders, setOrders] = useState(() => genOrders())
  const [source, setSource] = useState({ kind: 'contoh', name: 'Data contoh (simulasi)', validation: null })
  const [broken, setBroken] = useState([])
  const [scenario, setScenario] = useState('seimbang')
  const [custom, setCustom] = useState({ a: 1, b: 0.5, g: 1, d: 1 })
  const [log, setLog] = useState([])
  const laka = useLaka({ go: setTab })
  const [vendors, setVendors] = useState(() => VENDORS.map((v) => ({ ...v }))) // tarif bisa diperbarui lewat agen tarif, atas persetujuan dispatcher
  const [approvedSig, setApprovedSig] = useState(null)
  const [done, setDone] = useState([]) // id kartu inbox yang sudah diputuskan
  const clock = useClock()
  const P = usePlans(orders, broken, custom, scenario, vendors)
  // rencana ulang: usulan dari prediksi kondisi jalan; baru berlaku (dan sampai ke driver) setelah dispatcher menyetujui
  const [adopted, setAdopted] = useState(null) // { assign, rev, ts, reasons, changes, vehicles }
  const [rev, setRev] = useState(0)
  const [dismissedSig, setDismissedSig] = useState(null)
  const [proposal, setProposal] = useState(null)
  const basePlan = scenario === 'kustom' ? P.custom : P.scen[scenario]
  const adoptedPlan = useMemo(() => (adopted && P.ready ? replay(P.ctx, adopted.assign) : null), [adopted, P.ctx, P.ready])
  const plan = adoptedPlan ?? basePlan
  const sig = plan ? JSON.stringify(plan.assign) : null
  useEffect(() => { setAdopted(null); setDismissedSig(null) }, [scenario, orders, broken, vendors])
  const wx0 = useWeather(), cvs = useVision()
  // useVision membuat larik baru di tiap render; kunci isi menjaga agar solver tidak dijalankan ulang tanpa perubahan nyata
  const cvKey = cvs.items.map((i) => `${i.id}:${i.info.sev}:${i.info.factor}`).join('|')
  const wxAll = useMemo(() => ({ ...wx0, vision: cvs.items }), [wx0, cvKey]) // eslint-disable-line
  // pantau kondisi terus-menerus: tiap data cuaca, banjir, atau deteksi CCTV berubah, rencana yang berlaku dievaluasi ulang
  useEffect(() => {
    if (!P.ready || !plan) { setProposal(null); return }
    const t = setTimeout(() => setProposal(computeReplan({ orders: P.ctx.orders, vehicles: P.ctx.vehicles, vendors: P.ctx.vendors, weights: scenario === 'kustom' ? custom : PRESETS[scenario], plan, wx: wxAll })), 500)
    return () => clearTimeout(t)
  }, [P.ready, P.ctx, plan, wxAll, scenario, custom]) // eslint-disable-line
  const approved = !!sig && approvedSig === sig
  const demo = broken.length > 0
  const drivers = useShared('drivers')
  const tickets = useShared('tickets')
  const openTickets = tickets.filter((t) => t.status !== 'selesai').length

  // publikasikan rencana ke Aplikasi Driver (tab lain, browser yang sama); tugas baru muncul setelah disetujui
  useEffect(() => {
    if (!plan) return
    publishPlan({ ts: Date.now(), approved, scenario: scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label, routes: plan.routes.filter((r) => r.seq.length).map((r) => ({ id: r.id, hub: r.hub, path: r.path, seq: r.seq })), rev, replan: adopted ? { ts: adopted.ts, reasons: adopted.reasons, changes: adopted.changes, vehicles: adopted.vehicles } : null })
  }, [plan, approved, rev, adopted]) // eslint-disable-line

  const decide = (id, text) => { setDone((d) => [...d, id]); setLog((l) => [{ t: new Date().toLocaleTimeString('en-GB', { hour12: false }), text }, ...l]) }
  const approvePlan = () => { if (!plan) return; setApprovedSig(sig); setLog((l) => [{ t: new Date().toLocaleTimeString('en-GB', { hour12: false }), text: `Rencana "${scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label}" disetujui dan siap diekspor` }, ...l]) }
  const visibleProposal = proposal && proposal.sig !== dismissedSig && proposal.sig !== sig ? proposal : null
  const acceptReplan = () => {
    const rp = visibleProposal; if (!rp) return
    const n = rev + 1, ts = Date.now()
    setAdopted({ assign: rp.assign, rev: n, ts, reasons: rp.reasons, changes: rp.changes, vehicles: rp.vehiclesTouched })
    setApprovedSig(rp.sig); setRev(n)
    const t = new Date(ts).toLocaleTimeString('en-GB', { hour12: false })
    setLog((l) => [{ t, text: `Rencana ulang disetujui (versi ${n}): ${rp.changes.length} order dipindah, terlambat ${rp.before.late} → ${rp.after.late}. Dikirim ke driver ${rp.vehiclesTouched.join(', ')}` }, ...l])
    for (const vid of rp.vehiclesTouched) { // pesan ke tiap driver yang armadanya berubah
      const d = DRIVERS.find((x) => x.vehicle === vid); if (!d) continue
      const out = rp.changes.filter((c) => c.from === vid).length, add = rp.changes.filter((c) => c.to === vid).length
      postChat(d.id, { from: 'dispatcher', text: `Rencana diperbarui (versi ${n}) karena ${rp.reasons[0] ?? 'kondisi jalan'}. ${add ? `${add} order ditambahkan. ` : ''}${out ? `${out} order dialihkan. ` : ''}Buka Tugas Saya lalu terima rencana baru.` })
    }
  }
  const dismissReplan = () => { if (visibleProposal) { setDismissedSig(visibleProposal.sig); setLog((l) => [{ t: new Date().toLocaleTimeString('en-GB', { hour12: false }), text: 'Usulan rencana ulang diabaikan; rencana lama tetap berlaku' }, ...l]) } }
  const updateVendor = (id, rates) => setVendors((vs) => vs.map((v) => (v.id === id ? { ...v, ...rates, rateAgeDays: 0 } : v)))
  const toggleBroken = (id) => setBroken((b) => (b.includes(id) ? b.filter((x) => x !== id) : [...b, id]))
  const loadCsv = (text, name) => {
    const v = validateCsv(text)
    if (v.fatal) { setSource({ kind: 'unggahan', name, validation: v }); return v }
    setSource({ kind: 'unggahan', name, validation: v })
    if (v.orders.length) { setOrders(v.orders); setApprovedSig(null); setDone([]) }
    return v
  }
  const resetSample = () => { setOrders(genOrders()); setSource({ kind: 'contoh', name: 'Data contoh (simulasi)', validation: null }); setApprovedSig(null); setDone([]) }

  const cur = NAV.find((n) => n.k === tab)
  const L = cur[lang]
  const S = { drivers, tickets, lang, orders, source, broken, toggleBroken, scenario, setScenario, custom, setCustom, P, plan, manual: P.manual, approved, approvePlan, log, decide, done, loadCsv, resetSample, demo, go: setTab, vehicles: VEHICLES, vendors, updateVendor, laka, replan: { proposal: visibleProposal, accept: acceptReplan, dismiss: dismissReplan, rev, adopted } }
  const pendingCount = buildInboxCards(S).length
  const busy = !P.ready || (scenario === 'kustom' && !P.custom)

  return (
    <Ctx.Provider value={S}>
      <div className={`app ${navOpen ? 'nav-open' : ''}`}>
        <aside className="side shell-surface">
          <div className="brand"><Logo size={32} /><span>Lacakin<small className="brand-co">{COMPANY.short} · {COMPANY.region}</small></span></div>
          <div className="sect">{lang === 'id' ? 'Konsol dispatcher' : 'Dispatcher console'}</div>
          <nav>
            {NAV.map((n) => (
              <button key={n.k} className={`nav ${tab === n.k ? 'active' : ''}`} onClick={() => setTab(n.k)}>
                <n.I size={20} /><span><b>{n[lang][0]}</b><small>{n[lang][1]}</small></span>{n.k === 'tickets' && openTickets > 0 && <i className="nbadge">{openTickets}</i>}{n.k === 'laka' && pendingCount > 0 && <i className="nbadge">{pendingCount}</i>}
              </button>
            ))}
          </nav>
          <div className="foot">
            <div className="live-box">
              <div className="r"><span><FlaskRound size={11} style={{ verticalAlign: -1 }} /> {lang === 'id' ? 'Sumber data' : 'Data source'}</span><span style={{ color: 'var(--shell-warn)' }}>● {source.kind === 'contoh' ? (lang === 'id' ? 'Simulasi' : 'Simulated') : (lang === 'id' ? 'Unggahan' : 'Uploaded')}</span></div>
              <div className={`fallback ${demo || !approved ? 'on' : ''}`}>{demo ? <TriangleAlert size={13} /> : <ShieldCheck size={13} />}{demo ? (lang === 'id' ? 'Menghitung ulang: kendaraan rusak' : 'Recomputing: vehicle down') : (lang === 'id' ? 'Menunggu persetujuan Anda' : 'Awaiting your approval')}</div>
            </div>
            <button className="demo" onClick={onLogout}><LogOut size={14} /> {lang === 'id' ? 'Keluar' : 'Sign out'} · {DISPATCHER.name}</button>
            <button className={`demo ${demo ? 'on' : ''}`} onClick={() => setBroken(demo ? [] : [VEHICLES.find((v) => v.type === 'CDD')?.id])}>
              {demo ? <Loader size={14} /> : <FlaskConical size={14} />}
              {demo ? (lang === 'id' ? 'Pulihkan kendaraan' : 'Restore vehicle') : (lang === 'id' ? 'Demo: simulasikan kendaraan rusak' : 'Demo: simulate a breakdown')}
            </button>
          </div>
        </aside>
        <div className="nav-scrim" onClick={() => setNavOpen(false)} />
        <div className="col">
          <header className="top shell-surface">
            <button className="menu-btn" onClick={() => setNavOpen(true)} aria-label="Buka menu"><Menu size={20} /></button>
          <div>
              <h1>{L[0]} <span className="livepill">{lang === 'id' ? 'Simulasi' : 'Simulated'}</span></h1>
              <div className="sub">{L[2]}</div>
            </div>
            <div className="grow" />
            <div className={`sys ${busy ? '' : demo || !approved ? 'warn' : ''}`}>
              {busy ? <Loader size={13} className="spin" /> : demo ? <TriangleAlert size={13} /> : <ShieldCheck size={13} />}
              {busy ? (lang === 'id' ? 'Solver menghitung…' : 'Solver running…') : demo ? (lang === 'id' ? 'Rencana dihitung ulang' : 'Plan recomputed') : approved ? (lang === 'id' ? 'Rencana disetujui' : 'Plan approved') : (lang === 'id' ? 'Rencana menunggu persetujuan' : 'Plan awaiting approval')}
            </div>
            <div className="clock">{clock}</div>
            <div className="lang">{['id', 'en'].map((l) => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}</div>
          </header>
          <div className={`page page-in ${tab === 'track' || tab === 'plan' || tab === 'laka' ? 'bleed' : ''}`} key={tab}>
            {tab === 'command' && <Command />}
            {tab === 'laka' && <Laka />}
            {tab === 'plan' && <Plan />}
            {tab === 'track' && <Track />}
            {tab === 'drivers' && <Drivers />}
            {tab === 'data' && <DataPage />}
            {tab === 'resources' && <Resources />}
            {tab === 'tickets' && <Tickets staff={{ name: 'Dispatcher Demo' }} go={setTab} />}
            {tab === 'report' && <Report />}
          </div>
        </div>
      </div>
    </Ctx.Provider>
  )
}

// Login menentukan peran: dispatcher masuk ke konsol, driver masuk ke halaman Tugas Saya (shell yang sama).
export default function App() {
  // ?as=dispatcher hanya di mode dev (npm run dev): melewati layar login untuk tangkap layar dan pengujian visual
  const [session, setS] = useState(() => getSession() ?? (import.meta.env.DEV && new URLSearchParams(location.search).get('as') === 'dispatcher' ? { role: 'dispatcher', id: DISPATCHER.id } : null))
  const logout = () => { clearSession(); setS(null) }
  if (!session) return <Login onLogin={(x) => { setSession(x); if (x.co !== activeCompanyId()) { switchCompany(x.co); location.reload(); return } setS(x) }} />
  if (session.role === 'cs') return <CsShell me={CS_ACCOUNT} onLogout={logout} />
  if (session.role === 'driver') {
    const me = DRIVERS.find((d) => d.id === session.id)
    if (!me) { logout(); return null }
    return <DriverShell me={me} onLogout={logout} />
  }
  return <Console onLogout={logout} />
}
