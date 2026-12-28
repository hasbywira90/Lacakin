import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ClipboardCheck, LayoutGrid, SlidersHorizontal, Radar, Database, Truck, FileBarChart, ShieldCheck, Power, TriangleAlert, Loader, FlaskRound, Headset, Smartphone, Menu, MessageCircle, Eye, Route, Cloud, CloudOff, Settings2 } from 'lucide-react'
import { Ctx, Logo, UserRow } from '../shared/components/ui.jsx'
import Login from '../features/auth/Login.jsx'
import DriverShell from '../features/driver/DriverShell.jsx'
import CsShell from '../features/customer-service/CsShell.jsx'
import Tickets from '../features/customer-service/Tickets.jsx'
import Drivers from '../features/dispatcher/Drivers.jsx'
import { useWeather } from '../shared/hooks/useWeather.js'
import { useRoads, roadsLabel } from '../shared/hooks/useRoads.js'
import ErrorBoundary from '../shared/components/ErrorBoundary.jsx'
import { useVision } from '../shared/hooks/useVision.js'
import { useTraffic } from '../shared/hooks/useTraffic.js'
import { computeReplan, replay, solve, manualPlan, PRESETS, setOperational, cleanOps, plannable } from '@lacakin/core/planning'
import { COMPANY, activeCompanyId, switchCompany, setMaster } from '@lacakin/core/data'
import { validateCsv, parseLocations, parseFleet, parseVendors, parseHubs, parseClients, clientMap } from '@lacakin/core/ingest'
import { parseActual, compareShadow, cleanPilot, reasonLabel } from '@lacakin/core/pilot'
import { planRecords, comparisonRecords, mergeRecords, dayKey, scoreAll, relFracMap, parseVendorEvents, mergeEvents, DEFAULT_WEIGHTS, defaultAssumptions, cleanAssumptions, orderMargins, marginSummary, makeQuote, latestFlags, assess, refPrice, DEFAULT_THRESHOLD } from '@lacakin/core/pricing'
import { me as fetchMe, logout as serverLogout, UNAUTH_EVENT } from '../shared/server/api.js'
import { loadState, initial, remote, flush, initialAudit, appendAudit, saveDecisions as postDecisions, clearSimulatedDecisions, saveOrders, getSaveStatus, subscribeSave } from '../shared/server/serverState.js'
import { useShared } from '../shared/hooks/useShared.js'
import { postChat, publishPlan, startLive, stopLive } from '../shared/server/live.js'
import Command from '../features/dispatcher/Command.jsx'
import Plan from '../features/dispatcher/Plan.jsx'
import Track from '../features/dispatcher/Track.jsx'
import DataPage from '../features/dispatcher/DataPage.jsx'
import Resources from '../features/dispatcher/Resources.jsx'
import Report from '../features/dispatcher/Report.jsx'
import Settings from '../features/dispatcher/Settings.jsx'
import Shadow from '../features/dispatcher/Shadow.jsx'
import Pilot from '../features/dispatcher/Pilot.jsx'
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
  { k: 'shadow', I: Eye, id: ['Mode Bayangan', 'Usulan · keputusan nyata', 'Bandingkan usulan Lacakin dengan keputusan nyata dispatcher tanpa mengubah operasional'], en: ['Shadow Mode', 'Proposal · actual decisions', "Compare Lacakin's proposal with the dispatcher's real decisions without touching operations"] },
  { k: 'pilot', I: ClipboardCheck, id: ['Pilot Bayangan', 'Harian · hipotesis', 'Langkah harian pilot dan putusan hipotesis dari data nyata'], en: ['Shadow Pilot', 'Daily · hypotheses', 'Daily pilot steps and hypothesis verdicts from real data'] },
  { k: 'tickets', I: Headset, id: ['Layanan Pelanggan', 'Laporan driver · tiket', 'Semua laporan driver masuk ke sini dan ditangani Customer Service'], en: ['Customer Service', 'Driver reports · tickets', 'All driver reports are routed here and handled by Customer Service'] },
  { k: 'settings', I: Settings2, id: ['Pengaturan', 'Bobot · asumsi biaya', 'Angka yang mengatur cara Lacakin menghitung'], en: ['Settings', 'Weights · cost assumptions', 'The numbers that drive how Lacakin computes'] },
  { k: 'report', I: FileBarChart, id: ['Laporan & Validasi', 'Selisih · hipotesis', 'Selisih terhadap rencana manual dan hipotesis yang diuji'], en: ['Report & Validation', 'Delta · hypotheses', 'Delta against the manual plan and the hypotheses under test'] },
]

// menu berkelompok: kerja harian, data masukan, lalu pilot dan laporan
const NAV_GROUPS = [
  { id: 'Harian', en: 'Daily', keys: ['command', 'laka', 'plan', 'track', 'drivers', 'tickets'] },
  { id: 'Data', en: 'Data', keys: ['data', 'resources'] },
  { id: 'Pilot & laporan', en: 'Pilot & reports', keys: ['shadow', 'pilot', 'report'] },
]

const sameAssign = (a, b) => { const ka = Object.keys(a ?? {}), kb = Object.keys(b ?? {}); return ka.length === kb.length && ka.every((k) => a[k] === b[k]) }

function useClock() {
  const [t, setT] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setT(new Date()), 1000); return () => clearInterval(i) }, [])
  return t.toLocaleTimeString('en-GB', { hour12: false }) + ' WIB'
}

// Hitung rencana di luar render utama, satu skenario per giliran, agar layar tetap bisa diklik selama solver bekerja.
// ctx.cost: asumsi biaya dispatcher (sama dengan panel margin); ctx.km: jarak jalan bila mesin rute aktif, selain itu garis lurus x 1,3.
function usePlans(orders, broken, custom, scenario, vendors, fleet, relFrac, cost, km, rev) {
  const [state, setState] = useState({ ready: false, manual: null, scen: {}, custom: null })
  // rev: versi data induk (hub, klien, asumsi operasional) yang dibaca solver lewat modul data, bukan lewat argumen.
  // Order atau kendaraan yang hub/tujuannya tidak ada di data induk disisihkan (skipped) agar solver tidak gagal.
  const fit = useMemo(() => plannable({ orders, vehicles: fleet.filter((v) => !broken.includes(v.id)) }), [orders, fleet, broken, rev]) // eslint-disable-line
  const ctx = useMemo(() => ({ orders: fit.orders, vehicles: fit.vehicles, vendors, relFrac, cost, km: km ?? undefined, rev }), [fit, vendors, relFrac, cost, km, rev])
  useEffect(() => {
    setState((s) => ({ ...s, ready: false }))
    const presets = Object.entries(PRESETS), seeds = [], scen = {}
    let manual
    const steps = [
      () => { manual = manualPlan(ctx) },
      ...presets.map(([, w]) => () => { seeds.push(solve(ctx, w).assign) }),
      ...presets.map(([k, w]) => () => { scen[k] = solve(ctx, w, seeds) }),
      () => setState({ ready: true, manual, scen, custom: null }),
    ]
    // data berubah di tengah jalan: cleanup menghentikan giliran berikutnya, lalu hitungan baru dimulai
    let t
    const next = (i, wait) => { if (i < steps.length) t = setTimeout(() => { steps[i](); next(i + 1, 0) }, wait) }
    next(0, 30)
    return () => clearTimeout(t)
  }, [ctx])
  const [cust, setCust] = useState(null)
  useEffect(() => {
    if (scenario !== 'kustom' || !state.ready) return
    const t = setTimeout(() => setCust(solve(ctx, custom, Object.values(state.scen).map((p) => p.assign))), 200)
    return () => clearTimeout(t)
  }, [custom, scenario, state.ready, state.scen, ctx])
  return { ...state, custom: cust, ctx, skipped: fit.skipped }
}

// Konsol dispatcher. Data awal sudah dimuat dari server (loadState) sebelum komponen ini tampil; `me` = akun yang login.
function Console({ onLogout, me }) {
  const [tab, setTab0] = useState(() => (import.meta.env.DEV && new URLSearchParams(location.search).get('tab')) || 'command') // ?tab=... hanya di mode dev, untuk pemeriksaan visual
  const [navOpen, setNavOpen] = useState(false)
  const setTab = (k) => { setTab0(k); setNavOpen(false) }
  const [lang, setLang] = useState('id')
  // order hari ini: unggahan terakhir di server; bila belum ada, kosong sampai dispatcher mengunggah
  const saved = initial()?.orders
  const [orders, setOrders] = useState(() => saved?.orders ?? [])
  const [source, setSource] = useState(() => (saved ? { kind: saved.simulated ? 'contoh' : 'unggahan', name: saved.name, validation: null, savedAt: saved.uploadedAt, by: saved.by } : { kind: 'kosong', name: 'Belum ada order', validation: null }))
  const [broken, setBroken] = useState([])
  const [scenario, setScenario] = useState('seimbang')
  const [custom, setCustom] = useState({ a: 1, b: 0.5, g: 1, d: 1, r: 0.5 })
  const [fleet, setFleet] = useState(() => remote.get('fleet', null) ?? [])
  // data induk yang diunggah: hub dan klien (lokasi pelanggan ada di bawah); dipasang ke modul data lewat setMaster
  const [hubs, setHubs0] = useState(() => remote.get('hubs', null) ?? [])
  const [clients, setClients0] = useState(() => remote.get('clients', null) ?? [])
  const [ops, setOps0] = useState(() => cleanOps(remote.get('opsAssump', null)))
  const [masterRev, setMasterRev] = useState(0)
  const [fleetSrc, setFleetSrc] = useState(null) // { name, rows } hasil validasi impor armada/vendor terakhir
  const [vendorSrc, setVendorSrc] = useState(null)
  const [log, setLog] = useState(() => initialAudit())
  const [shadow, setShadow0] = useState(() => remote.get('shadow', false))
  const [actualDoc, setActual0] = useState(() => remote.get('actual', null)) // { day, assign, costs, name, ts, simulated }
  const today = dayKey()
  const actual = actualDoc?.day === today ? actualDoc : null // keputusan nyata hari lain tidak dibandingkan dengan order hari ini
  // pilot bayangan: periode dan status H4/H5 (dokumen 'pilot'); usulan pagi yang dibekukan saat disetujui ('frozenPlan')
  const [pilot, setPilot0] = useState(() => cleanPilot(remote.get('pilot', null)))
  const [frozenDoc, setFrozen0] = useState(() => remote.get('frozenPlan', null)) // { day, assign, scenario, at, by }
  // usulan beku hanya berlaku untuk order yang dibekukan: bila order hari ini diganti sesudah persetujuan, usulan lama tidak dipakai
  const frozen = frozenDoc?.day === today && orders.length && orders.every((o) => frozenDoc.assign?.[o.id]) ? frozenDoc : null
  const [planReason, setPlanReason] = useState('')
  const [tariffs, setTariffs0] = useState(() => remote.get('clientTariffs', { map: {}, simulated: false })) // tarif klien per order; kosong = belum diisi
  const [assump, setAssump0] = useState(() => cleanAssumptions(remote.get('costAssump', null)))
  const [decisions, setDecisions] = useState(() => initial()?.decisions ?? []) // decision_record: rekomendasi vs patokan per order per hari
  const laka = useLaka({ go: setTab })
  const [vendors, setVendors] = useState(() => remote.get('vendors', null) ?? []) // tarif bisa diperbarui lewat agen tarif, atas persetujuan dispatcher
  const [quotes, setQuotes] = useState(() => remote.get('quotes', null) ?? []) // buku tarif per perusahaan
  const [threshold, setThreshold0] = useState(() => remote.get('tariffThreshold', DEFAULT_THRESHOLD))
  const [approvedSig, setApprovedSig] = useState(null)
  const [done, setDone] = useState([]) // id kartu inbox yang sudah diputuskan
  const clock = useClock()
  // vendor_event: kejadian vendor yang diunggah (pengiriman dan permintaan tarif); skor dan solver hanya memakai data ini
  const [events, setEvents0] = useState(() => remote.get('vendorEvents', null) ?? [])
  const setEvents = (list) => { setEvents0(list); remote.set('vendorEvents', list) }
  const [scoreWeights, setScoreWeights0] = useState(() => remote.get('scoreWeights', DEFAULT_WEIGHTS))
  const setScoreWeights = (w) => { setScoreWeights0(w); remote.set('scoreWeights', w) }
  const vendorScores = useMemo(() => scoreAll(vendors, events, quotes, scoreWeights), [vendors, events, quotes, scoreWeights])
  const relKey = JSON.stringify(relFracMap(vendorScores)) // kunci isi: solver hanya dihitung ulang bila penalti benar-benar berubah
  const relFrac = useMemo(() => JSON.parse(relKey), [relKey])
  const roads = useRoads(orders)
  // asumsi biaya ikut menyusun alokasi; jeda singkat agar mengetik angka tidak menjalankan solver di setiap ketukan
  const [planCost, setPlanCost] = useState(assump)
  useEffect(() => { const t = setTimeout(() => setPlanCost(assump), 600); return () => clearTimeout(t) }, [assump])
  const P = usePlans(orders, broken, custom, scenario, vendors, fleet, relFrac, planCost, roads.km, masterRev)
  // rencana ulang: usulan dari prediksi kondisi jalan; baru berlaku (dan sampai ke driver) setelah dispatcher menyetujui
  const [adopted, setAdopted] = useState(null) // { assign, rev, ts, reasons, changes, vehicles }
  const [rev, setRev] = useState(0)
  const [dismissedSig, setDismissedSig] = useState(null)
  const [proposal, setProposal] = useState(null)
  const basePlan = scenario === 'kustom' ? P.custom : P.scen[scenario]
  const adoptedPlan = useMemo(() => (adopted && P.ready ? replay(P.ctx, adopted.assign) : null), [adopted, P.ctx, P.ready])
  const plan = adoptedPlan ?? basePlan
  const sig = plan ? JSON.stringify(plan.assign) : null
  const margins = useMemo(() => (plan ? orderMargins(plan, fleet, tariffs.map, assump) : {}), [plan, fleet, tariffs, assump])
  const marginSum = useMemo(() => marginSummary(margins), [margins])
  useEffect(() => { setAdopted(null); setDismissedSig(null) }, [scenario, orders, broken, vendors, fleet])
  // master lokasi pelanggan (kode_lokasi -> koordinat), dipakai saat memvalidasi CSV order dan riwayat
  const [locations, setLocations0] = useState(() => remote.get('locations', { items: {}, name: null, ts: null }))
  const setLocations = (l) => { setLocations0(l); remote.set('locations', l) }
  const [guideHidden, setGuideHidden0] = useState(() => remote.get('guideSetupHidden', false)) // panduan persiapan awal disembunyikan
  const setGuideHidden = (v) => { setGuideHidden0(v); remote.set('guideSetupHidden', v) }
  const importLocations = (text, name) => {
    const r = parseLocations(text)
    if (!r.fatal && Object.keys(r.items).length) { setLocations({ items: r.items, name, ts: Date.now() }); applyMaster({ locations: r.items }); addLog(`Master lokasi diimpor (${name}): ${Object.keys(r.items).length} lokasi`) }
    return r
  }
  const clearLocations = () => { setLocations({ items: {}, name: null, ts: null }); applyMaster({ locations: {} }); addLog('Master lokasi dikosongkan') }
  const wx0 = useWeather(), cvs = useVision()
  // useVision membuat larik baru di tiap render; kunci isi menjaga agar solver tidak dijalankan ulang tanpa perubahan nyata
  const cvKey = cvs.items.map((i) => `${i.id}:${i.info.sev}:${i.info.factor}`).join('|')
  const tf = useTraffic()
  const wxAll = useMemo(() => ({ ...wx0, vision: cvs.items, traffic: tf.items }), [wx0, cvKey, tf.items]) // eslint-disable-line
  // pantau kondisi terus-menerus: tiap data cuaca, banjir, atau deteksi CCTV berubah, rencana yang berlaku dievaluasi ulang
  useEffect(() => {
    if (!P.ready || !plan) { setProposal(null); return }
    const t = setTimeout(() => setProposal(computeReplan({ orders: P.ctx.orders, vehicles: P.ctx.vehicles, vendors: P.ctx.vendors, cost: P.ctx.cost, km: P.ctx.km, weights: scenario === 'kustom' ? custom : PRESETS[scenario], plan, wx: wxAll, relFrac })), 500)
    return () => clearTimeout(t)
  }, [P.ready, P.ctx, plan, wxAll, scenario, custom, relFrac]) // eslint-disable-line
  // persetujuan hari ini bertahan setelah muat ulang. Dibandingkan per order, bukan lewat JSON: jsonb di PostgreSQL menyusun ulang kunci.
  const approved = !!sig && (approvedSig === sig || (!!frozen && sameAssign(frozen.assign, plan.assign)))
  const demo = broken.length > 0
  const drivers = useShared('drivers')
  const tickets = useShared('tickets')
  const team = useShared('team')
  const openTickets = tickets.filter((t) => t.status !== 'selesai').length

  // publikasikan rencana ke Aplikasi Driver lewat server; tugas baru muncul setelah disetujui
  useEffect(() => {
    if (!plan) return
    // mode bayangan: usulan tidak pernah dipublikasikan ke driver
    if (shadow) { publishPlan({ ts: Date.now(), approved: false, scenario: 'Bayangan', routes: [], rev, replan: null }); return }
    publishPlan({ ts: Date.now(), approved, scenario: scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label, routes: plan.routes.filter((r) => r.seq.length).map((r) => ({ id: r.id, hub: r.hub, path: r.path, seq: r.seq })), rev, replan: adopted ? { ts: adopted.ts, reasons: adopted.reasons, changes: adopted.changes, vehicles: adopted.vehicles } : null })
  }, [plan, approved, rev, adopted, shadow]) // eslint-disable-line

  const scenLabel = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  // jejak keputusan: siapa memutuskan apa, di skenario mana, dan alasannya; disimpan per perusahaan dan bisa diekspor
  // di server jejak ini hanya bisa ditambah; nama pelaku diisi server dari sesi
  const addLog = (text, extra = {}) => {
    const ts = Date.now(), entry = { t: new Date(ts).toLocaleTimeString('en-GB', { hour12: false }), ts, who: me.name, scenario: scenLabel, text: shadow ? `[bayangan] ${text}` : text, ...extra }
    setLog((l) => [entry, ...l].slice(0, 500))
    appendAudit({ ...extra, text: entry.text, scenario: entry.scenario })
  }
  const decide = (id, text, reason) => { setDone((d) => [...d, id]); addLog(text, reason ? { reason } : {}) }
  const saveDecisions = (incoming) => { setDecisions((ds) => mergeRecords(ds, incoming)); postDecisions(incoming) }
  const dctx = (extra = {}) => ({ day: dayKey(), scenario: scenLabel, who: me.name, at: Date.now(), approved, mode: shadow ? 'shadow' : 'live', simulated: source.kind === 'contoh', ...extra })
  // keputusan nyata dibandingkan dengan usulan yang dibekukan pagi ini (bila ada), bukan usulan yang mungkin berubah sesudahnya
  const compareAssign = frozen?.assign ?? plan?.assign
  const recordActual = (assign, simulated, actualCosts = {}) => {
    const cmp = compareAssign && compareShadow({ orders, fleet, vendors, cost: P.ctx.cost, km: P.ctx.km }, compareAssign, assign)
    if (cmp) saveDecisions(comparisonRecords(cmp, dctx(frozen ? { scenario: frozen.scenario } : {}), simulated, { actualCosts, frozen: !!frozen }))
  }
  // penilaian dispatcher atas usulan yang berbeda dari keputusan nyatanya (ukuran H3); tercatat juga di jejak keputusan
  const setFeedback = (rec, fb) => {
    const feedback = { reasonable: !!fb.reasonable, reason: fb.reason || null, note: String(fb.note ?? '').trim().slice(0, 500), by: me.name, at: Date.now() }
    saveDecisions([{ ...rec, feedback }])
    addLog(`Penilaian usulan ${rec.orderId}: ${feedback.reasonable ? 'masuk akal' : 'tidak masuk akal'}`, feedback.note || feedback.reason ? { reason: [feedback.reason && reasonLabel(feedback.reason), feedback.note].filter(Boolean).join(' · ') } : {})
  }
  const savePilot = (p, text) => { const c = cleanPilot(p); setPilot0(c); remote.set('pilot', c); if (text) addLog(text) }
  // hanya catatan simulasi yang dihapus; catatan dari keputusan nyata adalah bukti pilot dan tetap tersimpan
  const clearDecisions = () => { setDecisions((ds) => ds.filter((d) => !d.simulated)); clearSimulatedDecisions(); addLog('Riwayat simulasi laporan penghematan dihapus') }
  const approvePlan = () => {
    if (!plan) return
    const reason = planReason.trim()
    setApprovedSig(sig); setPlanReason('')
    saveDecisions(planRecords(plan, dctx({ approved: true })))
    const fz = { day: today, assign: plan.assign, scenario: scenLabel, at: Date.now(), by: me.name } // dibekukan untuk perbandingan pilot
    setFrozen0(fz); remote.set('frozenPlan', fz)
    addLog(`Rencana "${scenLabel}" disetujui${shadow ? '; tidak dikirim ke driver' : ' dan siap diekspor'}`, reason ? { reason } : {})
  }
  const saveTariffs = (t) => { setTariffs0(t); remote.set('clientTariffs', t) }
  const setTariff = (orderId, value) => { const map = { ...tariffs.map }; const v = Number(value); if (value === '' || !Number.isFinite(v) || v <= 0) delete map[orderId]; else map[orderId] = Math.round(v); saveTariffs({ map, simulated: false }) }
  const clearTariffs = () => { saveTariffs({ map: {}, simulated: false }); addLog('Tarif klien dikosongkan') }
  const setAssump = (a) => { const c = cleanAssumptions(a); setAssump0(c); remote.set('costAssump', c) }
  const resetAssump = () => { setAssump0(defaultAssumptions()); remote.set('costAssump', null) }
  const setShadow = (on) => { setShadow0(on); remote.set('shadow', on); setApprovedSig(null); addLog(on ? 'Mode bayangan dinyalakan: usulan tidak dikirim ke driver' : 'Mode bayangan dimatikan: persetujuan kembali meneruskan rencana ke driver') }
  const saveActual = (a) => { const d = { ...a, day: today }; setActual0(d); remote.set('actual', d) }
  const importVendorEvents = (text, name) => {
    const r = parseVendorEvents(text, { vendors })
    if (r.fatal) return r
    setEvents(mergeEvents(events, r.events))
    addLog(`Kejadian vendor nyata diunggah (${name}): ${r.counts.deliveries} pengiriman, ${r.counts.quotes} permintaan tarif${r.rows.some((x) => x.level === 'error') ? `, ${r.rows.filter((x) => x.level === 'error').length} baris ditolak` : ''}`)
    return r
  }
  const clearSimEvents = () => { const n = events.filter((e) => e.simulated).length; setEvents(events.filter((e) => !e.simulated)); addLog(`${n} kejadian vendor contoh (simulasi) dihapus`) }
  const loadActual = (text, name) => {
    const v = parseActual(text, { orders, vehicles: fleet, vendors })
    if (!v.fatal && Object.keys(v.assign).length) {
      saveActual({ assign: v.assign, costs: v.costs, name, ts: Date.now(), simulated: false }); recordActual(v.assign, false, v.costs)
      const nc = Object.keys(v.costs).length
      addLog(`Keputusan nyata diunggah (${name}): ${Object.keys(v.assign).length} order${nc ? `, ${nc} dengan biaya aktual` : ''}`)
    }
    return v
  }
  const clearActual = () => { setActual0(null); remote.set('actual', null) }
  const visibleProposal = proposal && proposal.sig !== dismissedSig && proposal.sig !== sig ? proposal : null
  const acceptReplan = () => {
    const rp = visibleProposal; if (!rp) return
    const n = rev + 1, ts = Date.now()
    setAdopted({ assign: rp.assign, rev: n, ts, reasons: rp.reasons, changes: rp.changes, vehicles: rp.vehiclesTouched })
    setApprovedSig(rp.sig); setRev(n)
    addLog(`Rencana ulang disetujui (versi ${n}): ${rp.changes.length} order dipindah, terlambat ${rp.before.late} → ${rp.after.late}. ${shadow ? 'Tidak dikirim ke driver (bayangan)' : `Dikirim ke driver ${rp.vehiclesTouched.join(', ')}`}`, { reason: rp.reasons.join('; ') })
    if (!shadow) for (const vid of rp.vehiclesTouched) { // pesan ke tiap driver yang armadanya berubah
      const d = team.find((x) => x.role === 'driver' && x.active && x.vehicle === vid); if (!d) continue
      const out = rp.changes.filter((c) => c.from === vid).length, add = rp.changes.filter((c) => c.to === vid).length
      postChat(d.id, { from: 'dispatcher', text: `Rencana diperbarui (versi ${n}) karena ${rp.reasons[0] ?? 'kondisi jalan'}. ${add ? `${add} order ditambahkan. ` : ''}${out ? `${out} order dialihkan. ` : ''}Buka Tugas Saya lalu terima rencana baru.` })
    }
  }
  const dismissReplan = () => { if (visibleProposal) { setDismissedSig(visibleProposal.sig); addLog('Usulan rencana ulang diabaikan; rencana lama tetap berlaku', { reason: visibleProposal.reasons.join('; ') }) } }
  const saveVendors = (list) => { setVendors(list); remote.set('vendors', list) }
  const updateVendor = (id, rates) => setVendors((vs) => { const next = vs.map((v) => (v.id === id ? { ...v, ...rates, rateAgeDays: 0 } : v)); remote.set('vendors', next); return next })
  const addQuotes = (list) => setQuotes((qs) => { const next = [...qs, ...list].slice(-600); remote.set('quotes', next); return next })
  // tarif baru yang sudah disetujui dispatcher: perbarui kartu tarif dan simpan catatannya di buku tarif
  const recordQuote = (vendorId, rates, source, extra = {}) => {
    const v = vendors.find((x) => x.id === vendorId); if (!v) return null
    const q = makeQuote({ vendorId, rates: { ...v, ...rates }, source, ...extra })
    updateVendor(vendorId, rates); addQuotes([q])
    return q
  }
  const setThreshold = (t) => { setThreshold0(t); remote.set('tariffThreshold', t) }
  const tarifFlags = useMemo(() => latestFlags(quotes, threshold), [quotes, threshold])
  // impor armada dan vendor dari CSV: mengganti seluruh daftar bila ada baris yang lolos
  const importFleet = (text, name) => {
    const v = parseFleet(text); setFleetSrc({ name, ...v })
    if (!v.fatal && v.items.length) { setFleet(v.items); remote.set('fleet', v.items); setBroken([]); setApprovedSig(null); setDone([]); addLog(`Armada diimpor (${name}): ${v.items.length} kendaraan`) }
    return v
  }
  const importVendors = (text, name) => {
    const v = parseVendors(text); setVendorSrc({ name, ...v })
    if (!v.fatal && v.items.length) { saveVendors(v.items); addQuotes(v.items.map((it) => makeQuote({ vendorId: it.id, rates: it, source: 'csv', quotedAt: Date.now() - it.rateAgeDays * 86400000, note: `Impor ${name}` }))); setApprovedSig(null); setDone([]); addLog(`Vendor diimpor (${name}): ${v.items.length} vendor`) }
    return v
  }
  const toggleBroken = (id) => setBroken((b) => (b.includes(id) ? b.filter((x) => x !== id) : [...b, id]))
  const loadCsv = (text, name) => {
    const v = validateCsv(text, { locations: locations.items })
    if (v.fatal) { setSource({ kind: 'unggahan', name, validation: v }); return v }
    setSource({ kind: 'unggahan', name, validation: v })
    if (v.orders.length) { setOrders(v.orders); saveOrders(dayKey(), name, v.orders, false); addLog(`Order diunggah (${name}): ${v.orders.length} order`); saveTariffs({ map: Object.fromEntries(v.orders.filter((o) => o.tariff).map((o) => [o.id, o.tariff])), simulated: false }); setApprovedSig(null); setDone([]) }
    return v
  }
  // data induk: hub dan klien menggantikan seluruh daftar; solver dihitung ulang (masterRev)
  const applyMaster = (m) => { setMaster(m); setMasterRev((r) => r + 1); setApprovedSig(null); setDone([]) }
  const importHubs = (text, name) => {
    const v = parseHubs(text)
    if (!v.fatal && v.items.length) { setHubs0(v.items); remote.set('hubs', v.items); applyMaster({ hubs: v.items }); addLog(`Data hub diimpor (${name}): ${v.items.length} hub`) }
    return v
  }
  const importClients = (text, name) => {
    const v = parseClients(text)
    if (!v.fatal && v.items.length) { setClients0(v.items); remote.set('clients', v.items); applyMaster({ clients: clientMap(v.items) }); addLog(`Data klien diimpor (${name}): ${v.items.length} klien`) }
    return v
  }
  const setOps = (o) => { const c = cleanOps(o); setOps0(c); remote.set('opsAssump', c); setOperational(c); setMasterRev((r) => r + 1) }
  const resetOps = () => { setOps(null); addLog('Asumsi operasional kembali ke nilai bawaan') }

  const cur = NAV.find((n) => n.k === tab)
  const L = cur[lang]
  const S = { drivers, tickets, lang, orders, source, broken, toggleBroken, scenario, setScenario, custom, setCustom, P, plan, manual: P.manual, approved, approvePlan, log, decide, done, loadCsv, demo, go: setTab, vehicles: fleet, fleetSrc, vendorSrc, importFleet, importVendors, shadow, setShadow, decisions, clearDecisions, actual, loadActual, clearActual, today, pilot, savePilot, frozen, compareAssign, setFeedback, planReason, setPlanReason, tariffs, setTariff, clearTariffs, assump, setAssump, resetAssump, margins, marginSum, vendors, vendorScores, vendorEvents: events, importVendorEvents, clearSimEvents, addLog, scoreWeights, setScoreWeights, updateVendor, recordQuote, quotes, threshold, setThreshold, tarifFlags, laka, roads, locations, importLocations, clearLocations, guideHidden, setGuideHidden, setup: { hubs: hubs.length > 0, clients: clients.length > 0, fleet: fleet.length > 0, vendors: vendors.length > 0, costs: remote.get('costAssump', null) != null }, hubs, clients, importHubs, importClients, ops, setOps, resetOps, replan: { proposal: visibleProposal, accept: acceptReplan, dismiss: dismissReplan, rev, adopted } }
  const pendingCount = buildInboxCards(S).length
  const save = useSyncExternalStore(subscribeSave, getSaveStatus)
  const busy = !P.ready || (scenario === 'kustom' && !P.custom)

  return (
    <Ctx.Provider value={S}>
      <div className={`app ${navOpen ? 'nav-open' : ''}`}>
        <aside className="side">
          <div className="brand"><Logo size={32} /><span className="brand-t">Lacakin<small className="brand-co" title={`${COMPANY.short || COMPANY.name}${COMPANY.region ? ` · ${COMPANY.region}` : ''}`}>{COMPANY.short || COMPANY.name}</small></span></div>
          <nav aria-label={lang === 'id' ? 'Menu konsol dispatcher' : 'Dispatcher console menu'}>
            {NAV_GROUPS.map((g) => (
              <Fragment key={g.id}>
                <div className="sect">{g[lang]}</div>
                {g.keys.map((k) => NAV.find((n) => n.k === k)).map((n) => (
                  <button key={n.k} className={`nav ${tab === n.k ? 'active' : ''}`} onClick={() => setTab(n.k)} title={n[lang][1]} aria-current={tab === n.k ? 'page' : undefined}>
                    <n.I size={17} /><span>{n[lang][0]}</span>{n.k === 'tickets' && openTickets > 0 && <i className="nbadge">{openTickets}</i>}{n.k === 'laka' && pendingCount > 0 && <i className="nbadge">{pendingCount}</i>}
                  </button>
                ))}
              </Fragment>
            ))}
          </nav>
          <div className="foot">
            {(() => { const n = NAV.find((x) => x.k === 'settings'); return (
              <button className={`nav ${tab === n.k ? 'active' : ''}`} onClick={() => setTab(n.k)} title={n[lang][1]} aria-current={tab === n.k ? 'page' : undefined}><n.I size={17} /><span>{n[lang][0]}</span></button>
            ) })()}
            <div className="live-box">
              <div className="r"><span><FlaskRound size={13} /> {lang === 'id' ? 'Sumber data' : 'Data source'}</span><span className={`st ${source.kind === 'unggahan' ? 'ok' : 'warn'}`}>{source.kind === 'unggahan' ? (lang === 'id' ? 'Unggahan' : 'Uploaded') : source.kind === 'contoh' ? (lang === 'id' ? 'Simulasi' : 'Simulated') : (lang === 'id' ? 'Belum ada' : 'None')}</span></div>
              <div className="r" title={save.error ? `Gagal menyimpan: ${save.error}` : save.at ? `Tersimpan ${new Date(save.at).toLocaleTimeString('en-GB')}` : ''}><span>{save.error ? <CloudOff size={13} /> : <Cloud size={13} />} {lang === 'id' ? 'Penyimpanan' : 'Storage'}</span><span className={`st ${save.error ? 'warn' : 'ok'}`}>{save.error ? (lang === 'id' ? 'Gagal' : 'Failed') : save.pending ? (lang === 'id' ? 'Menyimpan…' : 'Saving…') : 'Server'}</span></div>
              <div className="r" title={roads.error ?? (roads.host ? `Mesin rute: ${roads.host}${roads.unreachable ? `; ${roads.unreachable} pasangan titik tidak terjangkau atau di luar peta memakai garis lurus × 1,3` : ''}` : 'ROUTING_URL belum diisi di apps/api/.env')}><span><Route size={13} /> {lang === 'id' ? 'Jarak' : 'Distance'}</span><span className={`st ${roads.mode === 'jalan' && !roads.outside?.length ? 'ok' : 'warn'}`}>{roadsLabel(roads, lang)}</span></div>
            </div>
            <UserRow name={me.name} role="Dispatcher" onLogout={onLogout} label={lang === 'id' ? 'Keluar' : 'Sign out'} />
          </div>
        </aside>
        <div className="nav-scrim" onClick={() => setNavOpen(false)} />
        <div className="col">
          <header className="top">
            <button className="menu-btn" onClick={() => setNavOpen(true)} aria-label="Buka menu"><Menu size={20} /></button>
            <div>
              <h1>{L[0]} {source.kind === 'contoh' && <span className="livepill">{lang === 'id' ? 'Simulasi' : 'Simulated'}</span>}{shadow && <span className="livepill shadow">{lang === 'id' ? 'Bayangan' : 'Shadow'}</span>}</h1>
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
            <ErrorBoundary>
            {tab === 'command' && <Command />}
            {tab === 'laka' && <Laka />}
            {tab === 'plan' && <Plan />}
            {tab === 'track' && <Track />}
            {tab === 'drivers' && <Drivers />}
            {tab === 'data' && <DataPage />}
            {tab === 'resources' && <Resources />}
            {tab === 'shadow' && <Shadow />}
            {tab === 'pilot' && <Pilot />}
            {tab === 'tickets' && <Tickets staff={{ name: me.name }} go={setTab} />}
            {tab === 'report' && <Report />}
            {tab === 'settings' && <Settings />}
            </ErrorBoundary>
          </div>
        </div>
      </div>
    </Ctx.Provider>
  )
}

// Semua role (dispatcher, driver, Customer Service) login lewat server: sesi cookie httpOnly, data per perusahaan.
// Konsol dispatcher memuat data konsolnya dulu; semua role berlangganan data lapangan (live.js) lewat SSE.
export default function App() {
  const [user, setUser] = useState(undefined) // undefined = memeriksa sesi server, null = belum login
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => { fetchMe().then(setUser).catch(() => setUser(null)) }, [])
  useEffect(() => { // sesi berakhir di tengah jalan: kembali ke layar login
    const off = () => { stopLive(); setUser(null); setReady(false) }
    window.addEventListener(UNAUTH_EVENT, off)
    return () => window.removeEventListener(UNAUTH_EVENT, off)
  }, [])
  useEffect(() => {
    if (!user) return
    if (user.company.id !== activeCompanyId()) { switchCompany(user.company.id); location.reload(); return } // data lokal tiap tab diberi awalan id perusahaan
    setErr(null)
    setMaster({ company: { id: user.company.id, name: user.company.name, short: user.company.short ?? '' } })
    // konsol dispatcher: data induk yang diunggah perusahaan ini (hub, klien, lokasi) dan asumsi operasionalnya
    const useMasterData = () => {
      setMaster({ hubs: remote.get('hubs', null) ?? [], clients: clientMap(remote.get('clients', null)), locations: remote.get('locations', null)?.items ?? {} })
      setOperational(remote.get('opsAssump', null))
    }
    const consoleData = user.role === 'dispatcher' ? loadState(dayKey()).then(useMasterData) : Promise.resolve()
    Promise.all([consoleData, startLive(user)]).then(() => setReady(true)).catch((e) => setErr(`Data tidak bisa dimuat dari server: ${e.message}`))
  }, [user])
  const logoutServer = async () => { if (user?.role === 'dispatcher') await flush(); stopLive(); await serverLogout(); setReady(false); setUser(null) }

  if (err) return <div className="boot"><p>{err}</p><button className="btn" onClick={() => location.reload()}>Coba lagi</button> <button className="btn" onClick={logoutServer}>Keluar</button></div>
  if (user === undefined || (user && !ready)) return <div className="boot"><Loader size={18} className="spin" /> Memuat…</div>
  if (!user) return <Login onServerLogin={setUser} />
  if (user.role === 'cs') return <CsShell me={{ id: user.username, name: user.name }} onLogout={logoutServer} />
  if (user.role === 'driver') return <DriverShell me={{ id: user.username, name: user.name, vehicle: user.vehicle }} onLogout={logoutServer} />
  return <Console onLogout={logoutServer} me={user} />
}
