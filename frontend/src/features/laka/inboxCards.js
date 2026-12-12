// Kartu keputusan di kotak masuk. Satu sumber untuk Pusat Keputusan dan LAKA.
import { Truck, TriangleAlert, Scale, CalendarClock, RefreshCw } from 'lucide-react'
import { fmtJt } from '@lacakin/core/data.js'
import { PRESETS } from '@lacakin/core/solver.js'
import { pct, fmtPct } from '../../shared/utils/util.js'

export function buildInboxCards(S) {
  const { plan, manual, scenario, approved, approvePlan, go, decide, done, broken, tickets, vendors, laka } = S
  if (!plan || !manual) return []
  const t = plan.totals, m = manual.totals, dCost = pct(t.total, m.total)
  const label = scenario === 'kustom' ? 'Kustom' : PRESETS[scenario].label
  const bad = plan.rows.filter((r) => r.status === 'tidak-layak')
  const ms = S.marginSum ?? { known: 0, negative: 0 }
  const cards = []
  const rp = S.replan?.proposal
  if (rp) cards.push({ id: 'replan', sev: 'crit', icon: RefreshCw, title: `Usulan rencana ulang: ${rp.before.late} order terancam telat`, sub: `Kondisi jalan: ${rp.reasons.join('; ')}`,
    kv: [['Order terlambat', `${rp.before.late} → ${rp.after.late}`, 'g'], ['Biaya total', `${fmtJt(rp.before.cost)} → ${fmtJt(rp.after.cost)}`, ''], ['Order dipindah', `${rp.changes.length} order`, ''], ['Driver terdampak', rp.vehiclesTouched.join(', '), '']],
    cta: 'Setujui & kirim ke driver', onCta: S.replan.accept, cta2: 'Abaikan', on2: S.replan.dismiss, tag: 'Usulan dari prediksi, bukan keputusan. Driver baru menerima setelah Anda menyetujui.' })
  if (!approved) cards.push({ id: 'plan', sev: 'warn', icon: Scale, title: `Rencana alokasi harian · ${label}`, sub: `${t.nOwn} order armada sendiri · ${t.nVendor} order vendor`,
    kv: [['Biaya total', fmtJt(t.total), ''], ['Vs rencana manual', fmtPct(dCost), 'g'], ['Margin', ms.known ? (ms.negative ? `${ms.negative} order negatif dari ${ms.known}` : `semua ${ms.known} order bertarif positif`) : 'tarif klien belum diisi', ms.negative ? 'r' : '']], cta: 'Setujui rencana', onCta: approvePlan, cta2: 'Tinjau skenario', on2: () => go('plan'), tag: 'Wajib persetujuan Anda' })
  broken.forEach((b) => !done.includes('b-' + b) && cards.push({ id: 'b-' + b, sev: 'crit', icon: Truck, title: `Kendaraan ${b} rusak`, sub: 'Solver menghitung ulang tanpa kendaraan ini',
    kv: [['Order armada sendiri', `${t.nOwn}`, ''], ['Biaya total baru', fmtJt(t.total), 'g']], cta: 'Terima rencana baru', onCta: () => decide('b-' + b, `Rencana baru diterima setelah ${b} rusak`), cta2: 'Tinjau di peta', on2: () => go('plan'), tag: 'Agent hanya mengusulkan' }))
  if (bad.length && !done.includes('bad')) cards.push({ id: 'bad', sev: 'crit', icon: TriangleAlert, title: `${bad.length} order tidak layak`, sub: bad.slice(0, 3).map((r) => r.order.id).join(', ') + (bad.length > 3 ? ' …' : ''),
    kv: [['Alasan', [...new Set(bad.flatMap((r) => r.reasons))].join(', ') || '—', '']], cta: 'Putuskan manual', onCta: () => go('plan'), tag: 'Tidak dioptimasi diam-diam' })
  vendors.filter((v) => v.rateAgeDays > 14 && plan.rows.some((r) => r.resId === v.id)).forEach((v) => !done.includes('s-' + v.id) && cards.push({ id: 's-' + v.id, sev: 'warn', icon: CalendarClock, title: `Tarif ${v.name} usang`, sub: `Berumur ${v.rateAgeDays} hari (batas 14)`,
    kv: [['Umur tarif', `${v.rateAgeDays} hari`, '']], cta: 'Minta tarif terbaru (LAKA)', onCta: () => laka.openTarif(v), cta2: 'Tandai saja', on2: () => decide('s-' + v.id, `Tarif ${v.name} ditandai untuk diperbarui (konfirmasi ke vendor dilakukan manusia)`), tag: 'LAKA menyusun, Anda menyetujui' }))
  const urgentTk = (tickets ?? []).filter((x) => x.status !== 'selesai' && x.priority === 'tinggi')
  if (urgentTk.length && !done.includes('tk-urgent')) cards.push({ id: 'tk-urgent', sev: 'crit', icon: TriangleAlert, title: `${urgentTk.length} laporan driver mendesak`, sub: urgentTk.slice(0, 3).map((x) => `${x.vehicle} · ${x.category}`).join(', '),
    kv: [['Ditangani oleh', 'Layanan Pelanggan', ''], ['Tiket', urgentTk.slice(0, 2).map((x) => x.id).join(', '), '']], cta: 'Buka Layanan Pelanggan', onCta: () => go('tickets'), tag: 'Dialihkan ke Layanan Pelanggan' })
  return cards
}
