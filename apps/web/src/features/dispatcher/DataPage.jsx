import { useMemo, useRef, useState } from 'react'
import { Database, Truck, FileUp, CheckCircle2, TriangleAlert, XCircle, Clock } from 'lucide-react'
import { useApp, FoldCard, HowTo } from '../../shared/components/ui.jsx'
import { templateSpecs } from '@lacakin/core/ingest'
import { HUBS, RATE_STALE_DAYS, fmtN, fmtJam, orderPos } from '@lacakin/core/data'
import { pointKey } from '@lacakin/core/planning'
import { TemplateButtons, UploadButton, UploadNote, useTableUpload } from '../../shared/components/TableFile.jsx'
import { TABLE_ACCEPT } from '../../shared/utils/sheet.js'

// satu kolom impor data induk: unggah, template, dan ringkasan hasil. src dari App (armada, vendor) atau dari unggahan
// terakhir di halaman ini (hub, klien). count = jumlah yang sudah tersimpan saat ini.
function ImportCol({ title, spec, onText, src: given, unit, count }) {
  const [own, setOwn] = useState(null)
  const up = useTableUpload((text, name) => { const r = onText(text, name); if (r) setOwn({ name, ...r }); return r })
  const src = given ?? own
  return (
    <div className="imp-col">
      <b>{title}</b>
      <div className="imp-act">
        <UploadButton onFile={up.read} label="Unggah" />
        <TemplateButtons spec={spec} label="Template (data saat ini)" />
      </div>
      <UploadNote note={up.note} />
      {!src && <p className="imp-res">{count ? `${count} ${unit} tersimpan.` : `Belum ada ${unit}.`}</p>}
      {src?.fatal && <span className="pill crit"><XCircle size={12} /> {src.fatal}</span>}
      {src && !src.fatal && (
        <p className="imp-res"><b>{src.name}</b>: {src.items.length} {unit} diterima{src.rows.filter((r) => r.level === 'error').length ? `, ${src.rows.filter((r) => r.level === 'error').length} ditolak` : ''}.
          {src.rows.filter((r) => r.issues.length).slice(0, 3).map((r) => <span key={r.line} className={`imp-i ${r.level}`}>baris {r.line}: {r.issues.join('; ')}</span>)}</p>
      )}
    </div>
  )
}

const LV = { ok: ['good', 'Diterima'], warn: ['warn', 'Ditandai'], error: ['crit', 'Ditolak'] }

export default function DataPage() {
  const { source, loadCsv, orders, vendors, vehicles, P, fleetSrc, vendorSrc, importFleet, importVendors, locations, importLocations, clearLocations, roads, hubs, clients, importHubs, importClients } = useApp()
  const [locSrc, setLocSrc] = useState(null)
  const nLoc = Object.keys(locations.items).length
  const fileRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const v = source.validation
  const specs = useMemo(() => templateSpecs({ vehicles, vendors, orders }), [vehicles, vendors, orders, hubs, clients, locations]) // eslint-disable-line
  const missing = [!hubs.length && 'hub', !vehicles.length && 'armada'].filter(Boolean)
  // hub dan order yang titiknya di luar peta mesin rute (lihat MAX_SNAP_M di API): jaraknya perkiraan
  const off = new Set(roads.mode === 'jalan' ? roads.outside : [])
  const isOff = (p) => !!p && off.has(pointKey(p))
  const offNames = off.size ? [...hubs.filter((h) => isOff(h.pos)).map((h) => `hub ${h.name}`), ...orders.filter((o) => isOff(orderPos(o))).map((o) => o.id)] : []
  const orderUp = useTableUpload(loadCsv)
  const locUp = useTableUpload((text, name) => setLocSrc({ name, ...importLocations(text, name) }))
  const onFile = orderUp.read
  const n = v?.rows ?? []
  const okN = n.filter((r) => r.level === 'ok').length, warnN = n.filter((r) => r.level === 'warn').length, errN = n.filter((r) => r.level === 'error').length
  const stale = vendors.filter((x) => x.rateAgeDays > RATE_STALE_DAYS)

  return (
    <>
      <div className="kpis">
        <div className="kpi"><div className="ic"><Database size={18} /></div><div><small>Sumber aktif</small><b style={{ fontSize: 16 }}>{source.name}</b><div className="sub">{source.kind === 'contoh' ? 'data simulasi' : source.kind === 'kosong' ? 'unggah order hari ini' : 'diunggah pengguna'}</div></div></div>
        <div className="kpi"><div className="ic"><CheckCircle2 size={18} /></div><div><small>Order dihitung solver</small><b>{P.ctx.orders.length}</b><div className="sub">lolos validasi</div></div></div>
        <div className="kpi"><div className="ic"><TriangleAlert size={18} /></div><div><small>Ditandai · Ditolak</small><b>{v ? `${warnN} · ${errN}` : '—'}</b><div className="sub">{v ? 'dari unggahan terakhir' : 'belum ada unggahan'}</div></div></div>
        <div className="kpi"><div className="ic"><Clock size={18} /></div><div><small>Tarif usang</small><b>{stale.length}</b><div className="sub">lebih dari {RATE_STALE_DAYS} hari</div></div></div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="ch"><FileUp size={16} color="#64748B" /><div><div className="eyebrow">Masuk data</div><div className="ttl">Impor order (Excel atau CSV)</div></div></div>
          <div className="pad">
            <div className={`drop ${drag ? 'on' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]) }} onClick={() => fileRef.current?.click()}>
              <FileUp size={28} />
              <b>Tarik berkas Excel atau CSV ke sini, atau klik untuk memilih</b>
              <span>Belum punya formatnya? Unduh template di bawah; cara mengisi ada di dalamnya.</span>
              <input ref={fileRef} type="file" accept={TABLE_ACCEPT} hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = '' }} />
            </div>
            <div className="actions">
              <TemplateButtons spec={specs.order} />
            </div>
            {(P.skipped?.orders.length > 0 || P.skipped?.vehicles.length > 0) && <p className="imp-i error">Tidak dihitung solver karena hub atau tujuannya tidak ada di data induk: {[P.skipped.orders.length && `${P.skipped.orders.length} order`, P.skipped.vehicles.length && `${P.skipped.vehicles.length} kendaraan`].filter(Boolean).join(' dan ')}. Periksa data hub dan lokasi, atau unggah ulang.</p>}
            {missing.length > 0 && <p className="imp-i warn">Unggah data {missing.join(' dan ')} dulu (Data induk di bawah): order dicocokkan dengan hub, dan solver butuh armada.</p>}
            {offNames.length > 0 && <p className="imp-i warn">Di luar area peta jalan: {offNames.slice(0, 8).join(', ')}{offNames.length > 8 ? `, dan ${offNames.length - 8} lainnya` : ''}. Jaraknya memakai perkiraan garis lurus × 1,3, bukan jarak jalan.</p>}
            <UploadNote note={orderUp.note} />
            <HowTo label="Apa yang terjadi setelah unggah">Baris yang tidak layak ditandai dan tidak dioptimasi diam-diam. Hanya baris diterima atau ditandai yang masuk ke solver. Order yang diterima disimpan di server perusahaan Anda (setiap unggahan disimpan, yang terakhir berlaku untuk hari ini){roads.mode === 'jalan' || roads.mode === 'memuat' ? <>; koordinat hub dan tujuan juga dikirim ke mesin rute <b>{roads.host}</b> untuk menghitung jarak jalan</> : ''}.</HowTo>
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
            <p className="fine">Lebih dari {RATE_STALE_DAYS} hari = usang, dan ditandai di rencana.</p>
          </div>
        </div>
      </div>

      <FoldCard id="masterdata" icon={Truck} eyebrow="Data induk · jarang berubah" title="Hub, klien, lokasi, armada, dan vendor" defaultOpen={!hubs.length || !vehicles.length}
        meta={`${hubs.length} hub · ${clients.length} klien · ${nLoc} lokasi · ${vehicles.length} kendaraan · ${vendors.length} vendor`}>
        <div className="pad imp">
          <ImportCol title="1. Hub dan depo" spec={specs.hub} onText={importHubs} unit="hub" count={hubs.length} />
          <ImportCol title="2. Klien dan penalti telat" spec={specs.klien} onText={importClients} unit="klien" count={clients.length} />
          <div className="imp-col">
            <b>3. Lokasi pelanggan</b>
            <div className="imp-act">
              <UploadButton onFile={locUp.read} label="Unggah" />
              <TemplateButtons spec={specs.lokasi} label="Template" />
              {nLoc > 0 && <button className="btn" onClick={() => { clearLocations(); setLocSrc(null) }}>Kosongkan</button>}
            </div>
            <UploadNote note={locUp.note} />
            <p className="imp-res">{nLoc ? <><b>{locations.name}</b>: {nLoc} lokasi tersimpan. Order dengan <code>kode_lokasi</code> memakai koordinatnya.</> : 'Belum ada. Kolom: kode_lokasi, nama, lat, lng. Isi sekali untuk toko dan gudang pelanggan yang sering dikirimi.'}</p>
            {locSrc?.fatal && <span className="pill crit"><XCircle size={12} /> {locSrc.fatal}</span>}
            {locSrc && !locSrc.fatal && locSrc.rows.some((r) => r.issue) && (
              <p className="imp-res">{locSrc.rows.filter((r) => r.level === 'error').length} baris ditolak.
                {locSrc.rows.filter((r) => r.issue).slice(0, 3).map((r) => <span key={r.line} className={`imp-i ${r.level}`}>baris {r.line}: {r.issue}</span>)}</p>
            )}
          </div>
          <ImportCol title="4. Armada sendiri" spec={specs.armada} onText={importFleet} src={fleetSrc} unit="kendaraan" count={vehicles.length} />
          <ImportCol title="5. Vendor dan kartu tarif" spec={specs.vendor} onText={importVendors} src={vendorSrc} unit="vendor" count={vendors.length} />
        </div>
        <div className="pad" style={{ paddingTop: 0 }}>
          <HowTo label="Apa yang terjadi setelah unggah">Daftar yang diunggah menggantikan daftar saat ini, dan rencana dihitung ulang. Akun driver dihubungkan ke kendaraan lewat kode; kendaraan baru belum punya akun driver. API untuk sinkronisasi otomatis menyusul setelah ada mitra.</HowTo>
        </div>
      </FoldCard>

      <div className="card" style={{ flex: 1 }}>
        <div className="ch"><Database size={16} color="#64748B" /><div><div className="eyebrow">Hasil validasi</div><div className="ttl">{v || source.savedAt ? source.name : 'Belum ada unggahan'}</div></div>
          {v && !v.fatal && <span className="mono-sm right">{okN} diterima · {warnN} ditandai · {errN} ditolak</span>}</div>
        {v?.fatal && <div className="pad"><span className="pill crit"><XCircle size={12} /> {v.fatal}</span></div>}
        {!v && <div className="pad" style={{ color: 'var(--muted)', fontSize: 13 }}>{source.savedAt
          ? <>Tersimpan di server: {orders.length} order{source.kind === 'contoh' ? ' (simulasi)' : ''}, diunggah {source.by ? `oleh ${source.by} ` : ''}pukul {new Date(source.savedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}. Unggah lagi untuk melihat hasil validasi per baris.</>
          : <>Belum ada order hari ini. Unggah berkas Excel atau CSV untuk melihat hasil validasi per baris.</>}</div>}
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
