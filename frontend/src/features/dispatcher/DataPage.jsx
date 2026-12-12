import { useRef, useState } from 'react'
import { Database, Truck, FileUp, FileDown, RotateCcw, CheckCircle2, TriangleAlert, XCircle, Clock } from 'lucide-react'
import { useApp } from '../../shared/components/ui.jsx'
import { fleetTemplate, vendorTemplate } from '@lacakin/core/importFleet.js'
import { locationsTemplate } from '@lacakin/core/locations.js'
import { csvTemplate, HUBS, RATE_STALE_DAYS, fmtN, fmtJam } from '@lacakin/core/data.js'
import { downloadText } from '../../shared/utils/util.js'

const LV = { ok: ['good', 'Diterima'], warn: ['warn', 'Ditandai'], error: ['crit', 'Ditolak'] }

export default function DataPage() {
  const { source, loadCsv, resetSample, orders, vendors, vehicles, fleetSrc, vendorSrc, importFleet, importVendors, resetFleetVendors, locations, importLocations, clearLocations, roads } = useApp()
  const [locSrc, setLocSrc] = useState(null)
  const nLoc = Object.keys(locations.items).length
  const fileRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const v = source.validation
  const onFile = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => loadCsv(String(r.result), f.name); r.readAsText(f) }
  const n = v?.rows ?? []
  const okN = n.filter((r) => r.level === 'ok').length, warnN = n.filter((r) => r.level === 'warn').length, errN = n.filter((r) => r.level === 'error').length
  const stale = vendors.filter((x) => x.rateAgeDays > RATE_STALE_DAYS)

  return (
    <>
      <div className="kpis">
        <div className="kpi"><div className="ic"><Database size={18} /></div><div><small>Sumber aktif</small><b style={{ fontSize: 16 }}>{source.name}</b><div className="sub">{source.kind === 'contoh' ? 'data simulasi' : 'diunggah pengguna'}</div></div></div>
        <div className="kpi"><div className="ic"><CheckCircle2 size={18} /></div><div><small>Order dihitung solver</small><b>{orders.length}</b><div className="sub">lolos validasi</div></div></div>
        <div className="kpi"><div className="ic"><TriangleAlert size={18} /></div><div><small>Ditandai · Ditolak</small><b>{v ? `${warnN} · ${errN}` : '—'}</b><div className="sub">{v ? 'dari unggahan terakhir' : 'belum ada unggahan'}</div></div></div>
        <div className="kpi"><div className="ic"><Clock size={18} /></div><div><small>Tarif usang</small><b>{stale.length}</b><div className="sub">lebih dari {RATE_STALE_DAYS} hari</div></div></div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="ch"><FileUp size={16} color="#64748B" /><div><div className="eyebrow">Masuk data</div><div className="ttl">Impor order lewat CSV</div></div></div>
          <div className="pad">
            <div className={`drop ${drag ? 'on' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]) }} onClick={() => fileRef.current?.click()}>
              <FileUp size={28} />
              <b>Tarik file CSV ke sini atau klik untuk memilih</b>
              <span>Kolom wajib: order_id, klien, asal_hub, kg, batas_jam, dan tujuan: <code>tujuan_lat</code>+<code>tujuan_lng</code>, <code>kode_lokasi</code> (dari master lokasi), atau nama zona di <code>tujuan</code> · opsional: tarif_klien (Rp)</span>
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files[0])} />
            </div>
            <div className="actions">
              <button className="btn" onClick={() => downloadText('template-order-lacakin.csv', csvTemplate())}><FileDown size={13} /> Unduh template</button>
              <button className="btn" onClick={resetSample}><RotateCcw size={13} /> Pakai data contoh</button>
            </div>
            <p className="fine">Baris yang tidak layak ditandai dan tidak dioptimasi diam-diam. Hanya baris diterima atau ditandai yang masuk ke solver. Order yang diterima disimpan di server perusahaan Anda (setiap unggahan disimpan, yang terakhir berlaku untuk hari ini){roads.mode === 'jalan' || roads.mode === 'memuat' ? <>; koordinat hub dan tujuan juga dikirim ke mesin rute <b>{roads.host}</b> untuk menghitung jarak jalan</> : ''}.</p>
          </div>
        </div>
        <div className="card">
          <div className="ch"><Clock size={16} color="#64748B" /><div><div className="eyebrow">Tarif vendor</div><div className="ttl">Umur tarif</div></div></div>
          <div className="pad" style={{ paddingTop: 0 }}>
            {vendors.map((x) => (
              <div className="agerow" key={x.id}>
                <span>{x.name}</span>
                <div className="bar"><i style={{ width: `${Math.min(100, (x.rateAgeDays / 30) * 100)}%`, background: x.rateAgeDays > RATE_STALE_DAYS ? '#B45309' : '#15803D' }} /></div>
                <span className="mono">{x.rateAgeDays} hari</span>
                {x.rateAgeDays > RATE_STALE_DAYS ? <span className="pill warn">usang</span> : <span className="pill good">segar</span>}
              </div>
            ))}
            <p className="fine">Umur tarif selalu tampil; tarif di atas {RATE_STALE_DAYS} hari ditandai usang di rencana. Tarif dan biaya di prototipe ini adalah asumsi tim.</p>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="ch"><Truck size={16} color="#64748B" /><div><div className="eyebrow">Masuk data</div><div className="ttl">Impor armada, vendor, dan lokasi pelanggan lewat CSV</div></div><span className="mono-sm right">{vehicles.length} kendaraan · {vendors.length} vendor · {nLoc} lokasi</span></div>
        <div className="pad imp">
          {[['Armada sendiri', fleetTemplate(vehicles), 'template-armada-lacakin.csv', importFleet, fleetSrc, 'kendaraan'], ['Vendor dan kartu tarif', vendorTemplate(vendors), 'template-vendor-lacakin.csv', importVendors, vendorSrc, 'vendor']].map(([title, tpl, file, fn, src, unit]) => (
            <div className="imp-col" key={title}>
              <b>{title}</b>
              <div className="imp-act">
                <label className="btn primary"><FileUp size={13} /> Unggah CSV<input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files[0]; if (f) { const r = new FileReader(); r.onload = () => fn(String(r.result), f.name); r.readAsText(f) } e.target.value = '' }} /></label>
                <button className="btn" onClick={() => downloadText(file, tpl)}><FileDown size={13} /> Template (data saat ini)</button>
              </div>
              {src?.fatal && <span className="pill crit"><XCircle size={12} /> {src.fatal}</span>}
              {src && !src.fatal && (
                <p className="imp-res"><b>{src.name}</b>: {src.items.length} {unit} diterima{src.rows.filter((r) => r.level === 'error').length ? `, ${src.rows.filter((r) => r.level === 'error').length} ditolak` : ''}.
                  {src.rows.filter((r) => r.issues.length).slice(0, 3).map((r) => <span key={r.line} className={`imp-i ${r.level}`}>baris {r.line}: {r.issues.join('; ')}</span>)}</p>
              )}
            </div>
          ))}
          <div className="imp-col">
            <b>Master lokasi pelanggan</b>
            <div className="imp-act">
              <label className="btn primary"><FileUp size={13} /> Unggah CSV<input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files[0]; if (f) { const r = new FileReader(); r.onload = () => setLocSrc({ name: f.name, ...importLocations(String(r.result), f.name) }); r.readAsText(f) } e.target.value = '' }} /></label>
              <button className="btn" onClick={() => downloadText('template-lokasi-lacakin.csv', locationsTemplate())}><FileDown size={13} /> Template</button>
              {nLoc > 0 && <button className="btn" onClick={() => { clearLocations(); setLocSrc(null) }}>Kosongkan</button>}
            </div>
            <p className="imp-res">{nLoc ? <><b>{locations.name}</b>: {nLoc} lokasi tersimpan. Order dengan <code>kode_lokasi</code> memakai koordinatnya.</> : 'Belum ada. Kolom: kode_lokasi, nama, lat, lng. Isi sekali untuk toko dan gudang pelanggan yang sering dikirimi.'}</p>
            {locSrc?.fatal && <span className="pill crit"><XCircle size={12} /> {locSrc.fatal}</span>}
            {locSrc && !locSrc.fatal && locSrc.rows.some((r) => r.issue) && (
              <p className="imp-res">{locSrc.rows.filter((r) => r.level === 'error').length} baris ditolak.
                {locSrc.rows.filter((r) => r.issue).slice(0, 3).map((r) => <span key={r.line} className={`imp-i ${r.level}`}>baris {r.line}: {r.issue}</span>)}</p>
            )}
          </div>
        </div>
        <div className="pad" style={{ paddingTop: 0 }}>
          <button className="btn" onClick={resetFleetVendors}><RotateCcw size={13} /> Pakai armada dan vendor contoh</button>
          <p className="fine">Daftar yang diunggah menggantikan daftar saat ini, dan rencana dihitung ulang. Akun driver dihubungkan ke kendaraan lewat kode; kendaraan baru belum punya akun driver. API untuk sinkronisasi otomatis menyusul setelah ada mitra.</p>
        </div>
      </div>

      <div className="card" style={{ flex: 1 }}>
        <div className="ch"><Database size={16} color="#64748B" /><div><div className="eyebrow">Hasil validasi</div><div className="ttl">{v || source.savedAt ? source.name : 'Belum ada unggahan'}</div></div>
          {v && !v.fatal && <span className="mono-sm right">{okN} diterima · {warnN} ditandai · {errN} ditolak</span>}</div>
        {v?.fatal && <div className="pad"><span className="pill crit"><XCircle size={12} /> {v.fatal}</span></div>}
        {!v && <div className="pad" style={{ color: 'var(--muted)', fontSize: 13 }}>{source.savedAt
          ? <>Tersimpan di server: {orders.length} order{source.kind === 'contoh' ? ' (simulasi)' : ''}, diunggah {source.by ? `oleh ${source.by} ` : ''}pukul {new Date(source.savedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}. Unggah lagi untuk melihat hasil validasi per baris.</>
          : <>Unggah CSV untuk melihat hasil validasi per baris. Saat ini solver memakai {orders.length} order data contoh (simulasi, belum disimpan).</>}</div>}
        {v && !v.fatal && (
          <div className="ctbl">
            <div className="gr h" style={{ gridTemplateColumns: '60px 110px 1fr 120px 80px 80px 120px 1.4fr' }}><span>Baris</span><span>Order</span><span>Klien</span><span>Tujuan</span><span>kg</span><span>Batas</span><span>Status</span><span>Catatan</span></div>
            {v.rows.map((r) => (
              <div className="gr" key={r.line} style={{ gridTemplateColumns: '60px 110px 1fr 120px 80px 80px 120px 1.4fr' }}>
                <span className="mono">{r.line}</span><span className="code">{r.id || '—'}</span><span>{r.client || '—'}</span><span>{r.dest || '—'}</span><span className="mono">{r.kg}</span><span className="mono">{r.dl}</span>
                <span><span className={`pill ${LV[r.level][0]}`}>{LV[r.level][1]}</span></span><span className="sm">{r.issues.join('; ') || '—'}</span>
              </div>
            ))}
          </div>
        )}
        {!v && (
          <div className="ctbl">
            <div className="gr h" style={{ gridTemplateColumns: '110px 1fr 110px 120px 90px 90px' }}><span>Order</span><span>Klien</span><span>Asal</span><span>Tujuan</span><span>kg</span><span>Batas</span></div>
            {orders.map((o) => <div className="gr" key={o.id} style={{ gridTemplateColumns: '110px 1fr 110px 120px 90px 90px' }}><span className="code">{o.id}</span><span>{o.client}</span><span>{HUBS.find((h) => h.id === o.hub)?.short ?? o.hub}</span><span>{o.dest}</span><span className="mono">{fmtN(o.kg)}</span><span className="mono">{fmtJam(o.deadline)}</span></div>)}
          </div>
        )}
      </div>
    </>
  )
}
