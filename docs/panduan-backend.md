# Lacakin: panduan menambah backend

Untuk pengembang yang akan menambahkan backend ke prototipe Lacakin. Dokumen ini menjelaskan apa yang ada sekarang, alur data, stack, titik di kode yang harus diganti, dan usulan API serta skema database.

> **Status saat ini (Tahap 2 selesai):** frontend (React + Vite), backend (Express), dan PostgreSQL. Dispatcher login lewat server (scrypt, sesi cookie httpOnly) dan semua data konsol dispatcher tersimpan di PostgreSQL per perusahaan (lihat 4.2). Jejak keputusan hanya bisa ditambah (trigger database).
> Yang **belum** pindah: rencana untuk driver, posisi, pindaian, tiket, dan pesan (`packages/core/src/store/store.js`, `localStorage` antar-tab), serta login driver dan CS (PIN demo). Ini Tahap 4. Deploy: [deploy.md](deploy.md).
> Bagian yang bertanda **Usulan** adalah rancangan, bukan kode yang sudah ada.

## 1. Gambaran sistem

```mermaid
flowchart LR
  subgraph B["Peramban (satu perangkat, tab berbeda)"]
    D["Konsol Dispatcher<br/>App.jsx + fitur dispatcher"]
    R["Aplikasi Driver<br/>features/driver"]
    C["Layanan Pelanggan<br/>features/customer-service"]
    S[("localStorage<br/>packages/core/src/store/store.js")]
    D <--> S
    R <--> S
    C <--> S
  end
  subgraph V["API Express (apps/api, bawaan 127.0.0.1:8787)"]
    AU["/api/auth/*<br/>login dispatcher, sesi"]
    DT["/api/state, /api/docs, /api/orders,<br/>/api/audit, /api/decisions"]
    A["/api/agent/*<br/>LAKA, draf tarif, prediksi"]
    K["/api/kb/*<br/>dokumen perusahaan, BM25"]
    VI["/api/vision/*<br/>CCTV: ffmpeg + model visual"]
    W["/api/wx/alerts<br/>proksi BMKG"]
    T["/api/traffic/flow<br/>proksi TomTom"]
  end
  D -- "fetch /api/* (cookie sesi)" --> V
  DT --> PG[("PostgreSQL<br/>per perusahaan")]
  AU --> PG
  A --> L["LLM (API kompatibel OpenAI)"]
  VI --> L
  VI --> CC["Video CCTV publik (HLS)"]
  W --> BM["BMKG"]
  T --> TT["TomTom Traffic Flow"]
  D -- "langsung dari browser" --> OM["Open-Meteo, PetaBencana.id"]
```

Poin penting:
- **Data konsol dispatcher ada di PostgreSQL**: dimuat sekali lewat `GET /api/state` sebelum konsol tampil, lalu disimpan per perubahan (`apps/web/src/shared/server/serverState.js`).
- **Dispatcher, driver, dan CS masih bertukar rencana, posisi, tiket, dan pesan lewat `localStorage`** di browser yang sama (tab berbeda). Ini diganti di Tahap 4.
- **Hitungan (solver, margin, skor, penghematan) berjalan di browser**, di modul murni `packages/core`. Masukan dan keputusannya disimpan di server; rencana hasil solver tidak.
- **Backend Express** memegang login dan data per perusahaan, rahasia (kunci LLM dan lalu lintas), dokumen perusahaan, frame CCTV, dan proksi BMKG. Saat dev, Vite meneruskan `/api/*` ke backend; di produksi backend menyajikan `apps/web/dist` sekaligus.
- Hosting statis saja (mis. Vercel tanpa server) tidak cukup: `/api/*` butuh proses Node yang menjalankan backend.

### Alur satu hari kerja (yang ditiru backend)

```mermaid
sequenceDiagram
  participant Disp as Dispatcher
  participant UI as Konsol (browser)
  participant Drv as Driver
  participant CS as Customer Service
  Disp->>UI: impor order (CSV), cek armada dan vendor
  UI->>UI: solver menyusun 3 skenario + rencana manual (pembanding)
  Disp->>UI: pilih skenario, beri alasan, setujui
  UI->>UI: catat decision_record + jejak keputusan
  UI-->>Drv: publishPlan (rute per kendaraan) [store.js]
  Drv-->>UI: postDriver (posisi, fase), postScan (ambil/tiba/selesai)
  Drv-->>CS: createTicket (laporan masalah)
  CS-->>Drv: addMessage (balasan tiket)
  UI->>UI: cuaca + CCTV + lalu lintas -> usulan rencana ulang
  Disp->>UI: setujui rencana ulang -> postChat ke driver terdampak
  UI->>Disp: laporan akhir hari + laporan penghematan
```

## 2. Stack

| Lapisan | Dipakai | Catatan |
|---|---|---|
| Front-end | React 18, Vite 5 (JavaScript, tanpa TypeScript) | Tanpa pustaka state atau router; state ada di `App.jsx` dan dibagikan lewat context (`useApp`) |
| Peta | MapLibre GL | Ubin OpenFreeMap/OSM |
| Video | hls.js | Memutar stream CCTV |
| Ikon | lucide-react | |
| Backend | Express 5 (`apps/api`), Node ESM, Node 20.12+ | Satu modul per fitur (`src/modules/<fitur>/`: `.routes.js` + `.service.js`), dirangkai di `src/app.js`; batas badan permintaan 20 KB / 2 MB / 3 MB (`middleware/body.js`), galat selalu JSON `{ error }` |
| Struktur repo | npm workspaces: `apps/web` (`@lacakin/web`), `apps/api` (`@lacakin/api`), `packages/core` (`@lacakin/core`) | Web mengimpor core per domain (`@lacakin/core/planning`); API mengimpor berkasnya langsung (`@lacakin/core/pricing/savings.js`) |
| CCTV | `ffmpeg-static` | Mengambil frame dari segmen HLS |
| LLM | API kompatibel OpenAI (`/chat/completions`), saat ini Netra | Kunci hanya di server |
| Pengujian | `node --test` bawaan, tanpa pustaka tambahan | `npm test` (`packages/core/test/` dan `apps/api/test/`; per bagian: `test:core`, `test:api`) |
| Penyimpanan | PostgreSQL (`pg`), migrasi SQL di `apps/api/src/db/migrations/` | Data konsol dispatcher; data antar-peran masih `localStorage` |
| Autentikasi | `node:crypto` scrypt, sesi di tabel `user_session` (hash SHA-256 token), cookie httpOnly SameSite=Strict | Hanya dispatcher; akun lewat `apps/api/scripts/admin.js` |

Backend memakai Express. Kode `packages/core` adalah JavaScript ESM murni (tanpa React dan Express) sehingga dipakai ulang di backend tanpa salinan.

### Variabel lingkungan (`apps/api/.env`, tidak di-commit; contoh di `apps/api/.env.example`)

| Nama | Fungsi |
|---|---|
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | LLM untuk LAKA, draf tarif, pembacaan balasan vendor, prediksi, dan CCTV AI |
| `TRAFFIC_API_KEY` | TomTom Traffic Flow. Kosong berarti lapisan lalu lintas "belum aktif" |
| `ROUTING_URL`, `ROUTING_PROFILE` | Mesin rute kompatibel OSRM (Table service) untuk jarak jalan; kosong berarti garis lurus × 1,3. Koordinat tujuan dikirim ke alamat ini: server demo publik (`https://router.project-osrm.org`) hanya untuk data contoh, data pelanggan wajib memakai OSRM sendiri |
| `PORT`, `HOST` | Alamat backend (bawaan `8787`, `127.0.0.1`). Jangan buka ke jaringan publik sebelum ada autentikasi |

## 3. Peta kode

| Lokasi | Isi | Tergantung browser? |
|---|---|---|
| `packages/core/src/planning/solver.js` | Solver alokasi (greedy + local search), biaya, penalti, `replay`, `manualPlan` | Tidak (tapi impor `data.js`, lihat 6.3) |
| `packages/core/src/pricing/margin.js`, `savings.js`, `shadow.js`, `tarifBook.js`, `vendorScore.js`, `predict.js`, `replan.js`, `dayEnd.js`, `importFleet.js`, `validate.js` | Logika murni fitur | Tidak |
| `packages/core/src/store/store.js` | **Satu-satunya lapisan penyimpanan**; `readShared`/`subscribeShared` untuk data lintas peran | Ya (`localStorage`, event `window`), tanpa React |
| `packages/core/src/data/data.js` + `companies/a.js`, `b.js` | Data demo per perusahaan, akun demo | Ya (perusahaan aktif dari `sessionStorage`) |
| `packages/core/src/conditions/weather.js`, `traffic.js`, `vision.js` | Klien sumber kondisi jalan: pengambilan, cache, langganan (`subscribe*`) | Ya (`fetch`), tanpa React |
| `packages/core/src/conditions/` | Katalog kamera publik dan kamera per hub (juga dipakai `apps/api/src/modules/vision/vision.service.js`) | Tidak |
| `apps/web/src/shared/hooks/` | Hook React tipis (`useShared`, `useWeather`, `useTraffic`, `useVision`) di atas langganan `@lacakin/core/conditions` dan `/store` | Ya |
| `apps/web/src/app/App.jsx` | State utama konsol, turunan (rencana, skor, margin), semua aksi (`approvePlan`, `decide`, `importFleet`, ...) | Ya |
| `apps/web/src/features/*` | Layar: dispatcher, driver, customer-service, laka, cctv, auth | Ya |
| `apps/api/src/` | Express: `server.js` (titik masuk), `app.js` (merangkai modul), `config/`, `db/` (pool, migrasi), `middleware/`, `modules/<fitur>/` (auth, state, settings, orders, audit, decisions, agent, knowledge, vision, weather, traffic, routing) | Tidak (Node) |
| `packages/core/test/`, `apps/api/test/` | Uji logika murni (menstub `localStorage`/`sessionStorage`); uji API terhadap PostgreSQL (server Express di port acak) | Tidak |

Aturan yang membuat migrasi mudah: **UI hanya memanggil fungsi di `store.js` dan `persist`, dan menerima data lewat `useApp()`/`useShared()`.** Jangan menyebar `fetch` ke komponen. `packages/core` tidak boleh mengimpor React (dijaga `packages/core/test/core-murni.test.mjs`), supaya logikanya bisa dijalankan di Node.

## 4. Titik penggantian: dari browser ke backend

Ini daftar lengkap apa yang sekarang di `localStorage` dan padanannya di backend. Kunci memakai awalan `lacakin.<id perusahaan>.` sehingga data perusahaan tidak bercampur; di backend ini menjadi kolom `company_id`.

### 4.1 Data bersama lintas peran (`store.js`, dibaca lewat `useShared`)

| Fungsi sekarang | Kunci | Pembuat → pembaca | Padanan backend (Usulan) |
|---|---|---|---|
| `publishPlan(snap)` | `plan` | Dispatcher → Driver | `PUT /plans/current` + dorong ke driver |
| `postDriver(u)` | `drivers` | Driver → Dispatcher | `POST /drivers/:id/position` (tiap beberapa detik), disimpan sebagai posisi terakhir + riwayat |
| `postScan(sc)` | `scans` | Driver → Dispatcher | `POST /scans` |
| `postChat(driverId, msg)` | `chats` | Dispatcher ↔ Driver | `POST /drivers/:id/messages` |
| `createTicket`, `updateTicket`, `addMessage` | `tickets` | Driver ↔ CS | `POST /tickets`, `PATCH /tickets/:id`, `POST /tickets/:id/messages` |
| `getAck`, `setAck` | `ack.<driver>` | Driver | Kolom `plan_rev_ack` di driver |
| sesi login | `sessionStorage` `lacakin.session` | Per tab | Token sesi (cookie httpOnly atau JWT) |

`useShared` (`apps/web/src/shared/hooks/useShared.js`) hanya membungkus `readShared(name)` dan `subscribeShared(name, onChange)` di `store.js`, yang sekarang memakai event `storage` supaya tab lain ikut menyegarkan. Backend cukup menyediakan dua fungsi itu dengan bentuk yang sama (ambil awal lewat REST, lalu perubahan lewat kanal waktu nyata); hook dan layar tidak perlu berubah. **Penggantinya perlu kanal waktu nyata** (SSE atau WebSocket) untuk `plan`, `drivers`, `chats`, dan `tickets`; `FRESH_MS = 15000` (posisi dianggap basi bila lebih tua dari 15 detik) boleh dipertahankan.

### 4.2 Data konsol dispatcher (sudah di server)

`App.jsx` membaca dan menyimpan lewat `remote.get/set`, `appendAudit`, `saveDecisions`, dan `saveOrders` (`apps/web/src/shared/server/serverState.js`). Kolom kanan adalah tempatnya sekarang; dokumen `company_doc` boleh dipecah ke tabel sendiri bila perlu kueri.

| Kunci | Isi | Tabel |
|---|---|---|
| `audit` | Jejak keputusan: siapa, kapan, skenario, teks, alasan | `audit_log` (hanya tambah, dijaga trigger; pelaku dari sesi) |
| `decisions` | `decision_record` per order per hari | `decision_record` (digabung dengan `mergeRecords` di server; hanya catatan simulasi yang bisa dihapus) |
| order harian | Unggahan CSV order (atau data contoh berlabel simulasi) | `order_upload` (semua unggahan disimpan; yang terakhir per hari berlaku) |
| `fleet`, `vendors` | Armada dan vendor yang diimpor atau diperbarui | `company_doc` |
| `actual`, `shadow` | Keputusan nyata yang diunggah (dengan `day` dan `costs` biaya aktual), status mode bayangan | `company_doc` |
| `pilot` | Periode pilot bayangan (`start`, `weeks`) dan status manual H4/H5 (`{status, note}`) | `company_doc` |
| `frozenPlan` | Usulan yang dibekukan saat disetujui: `day`, `assign`, `scenario`, `at`, `by` | `company_doc` |
| `quotes`, `tariffThreshold` | Buku tarif vendor, ambang peringatan | `company_doc` (usulan berikutnya: `vendor_quote`) |
| `vendorEvents`, `scoreWeights` | Kejadian pengiriman dan balasan vendor, bobot skor | `company_doc` (usulan berikutnya: `vendor_event`) |
| `clientTariffs`, `costAssump` | Tarif klien per order, asumsi biaya (dipakai margin **dan** solver) | `company_doc` |
| `locations` | Master lokasi pelanggan: `kode_lokasi` → nama dan koordinat | `company_doc` |

### 4.3 State yang masih hanya di memori `App.jsx`

`orders`, `fleet`, dan `vendors` sudah tersimpan di server (Tahap 2). Yang masih hanya di memori: `broken` (kendaraan rusak, demo), hasil validasi per baris CSV terakhir, skenario terpilih, dan rencana hasil solver (dihitung ulang dari data tersimpan saat halaman dimuat).

### 4.4 Data demo yang harus dibuang

- `companies/a.js` dan `b.js` memuat hub, zona, klien, armada dan vendor contoh, driver, dan **akun driver/CS dengan PIN di kode**. Akun dispatcher sudah dihapus dari sana (pindah ke server). Hub, zona, dan klien perlu pindah ke tabel.
- `genOrders()` hanya dipakai bila hari itu belum ada unggahan order; datanya berlabel simulasi, dan bila disimpan (*Pakai data contoh*) tercatat `simulated = true`.

## 5. Model data

Bentuk yang dipakai kode sekarang (nama kolom Usulan mengikuti ini, Rupiah dalam bilangan bulat):

| Entitas | Field utama |
|---|---|
| `order` | `id`, `client`, `hub`, `dest` (zona), `kg`, `deadline` (jam), `tariff` (Rp, opsional) |
| `vehicle` | `id`, `type` (CDE/CDD/Fuso), `capKg`, `hub`, `lPerKm` |
| `vendor` | `id`, `name`, `base`, `perKm`, `perKg`, `min`, `reliability` (0–1), `maxKg`, `slots`, `rateAgeDays` |
| `hub` / `zone` / `client` | `hub`: `id`, `name`, `pos[lat,lng]`; `zone`: nama → `pos`; `client`: nama → penalti SLA per jam |
| `plan` (keluaran solver) | `assign {orderId: resourceId}`, `rows[]`, `routes[]`, `vendorTrips[]`, `totals` |
| `decision_record` | `id` (`hari|orderId`), `day`, `orderId`, `recommendedScenario`, `recommendedResource`, `recommendedCostIdr`, `baselineDecision`, `baselineCostIdr` (boleh null), `baselineSimulated`, `chosenBy`, `chosenAt`, `approved`, `mode` (`shadow`/`live`), `simulated`; pilot: `frozen`, `lateRecommended`, `lateBaseline`, `actualCostIdr` (boleh null), `feedback {reasonable, reason, note, by, at}` |
| `vendor_quote` | `id`, `vendorId`, `priceIdr` (harga acuan), `rates {base,perKm,perKg,min}`, `quotedAt`, `validUntil`, `source` (`manual`/`csv`/`agent_reply`), `requestId`, `note`, `simulated`, `origin`/`destination`/`vehicleType` (belum dipakai, null) |
| `vendor_event` | `id`, `vendorId`, `orderId`, `promisedAt`, `deliveredAt`, `quoteRequestedAt`, `quoteRepliedAt`, `simulated` |
| `driver_status` | `driverId`, `vehicle`, `lat`, `lng`, `speed`, `phase`, `stopIdx`, `source` (`sim`/`gps`), `accuracy`, `ts` |
| `ticket` | `id` (`TKT-0001`), `status` (baru/diproses/selesai), `priority`, `category`, `description`, `driverId`, `orderId`, `messages[]`, `firstReplyTs` |
| `audit_entry` | `ts`, `who`, `scenario`, `text`, `reason` (opsional) |

Aturan dalam kode yang harus dipertahankan: patokan lama pada `decision_record` tidak boleh terhapus oleh catatan tanpa patokan (`mergeRecords`), catatan nyata yang sudah punya patokan tidak boleh ditimpa catatan simulasi, `feedback` dan `actualCostIdr` bertahan selama pasangan usulan/keputusan nyata sama, dan order tanpa patokan tidak dihitung dalam penghematan.

## 6. Usulan rancangan backend

### 6.1 API (REST) dan waktu nyata

Semua dengan `company_id` dari sesi, bukan dari parameter, supaya data tidak bocor antar perusahaan.

Yang **sudah ada** (Tahap 2): `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/health`, `GET /api/state?day=`, `PUT /api/docs/:key` (kunci di `apps/api/src/modules/settings/settings.service.js`), `POST /api/orders`, `POST /api/audit`, `POST /api/decisions`, `DELETE /api/decisions?simulated=1`. Permintaan pengubah data dari asal lain ditolak (403). Tabel di bawah adalah rancangan lanjutan.

| Area | Endpoint (Usulan) |
|---|---|
| Data induk | `GET/PUT /hubs`, `/zones`, `/clients`; `GET/POST/PATCH /vehicles`; `GET/POST/PATCH /vendors`; impor massal `POST /vehicles/import`, `POST /vendors/import` (format sama dengan CSV sekarang) |
| Order | `GET /orders?day=`, `POST /orders/import` (CSV, validasi per baris seperti `validate.js`), `PATCH /orders/:id` (mis. `client_tariff_idr`) |
| Rencana | `GET /plans/current`, `PUT /plans/current` (setujui), `POST /plans/:id/replan/accept` |
| Keputusan | `GET /decision-records?from=&to=`, `POST /decision-records` (upsert dengan aturan `mergeRecords`), `GET /audit-log`, `POST /audit-log` |
| Bayangan | `POST /shadow/actual` (unggah `order_id,pelaksana`), `GET/PUT /settings/shadow` |
| Tarif vendor | `GET/POST /vendor-quotes`, `GET/PUT /settings/tariff-threshold` |
| Kinerja vendor | `POST /vendor-events` (ingest), `GET /vendors/:id/score`, `PUT /settings/score-weights` |
| Driver | `POST /drivers/:id/position`, `POST /scans`, `GET/POST /drivers/:id/messages` |
| Tiket | `GET/POST /tickets`, `PATCH /tickets/:id`, `POST /tickets/:id/messages` |
| Waktu nyata | SSE atau WebSocket: kanal `plan`, `drivers`, `chats`, `tickets` per perusahaan |
| AI (sudah ada, lokal) | `POST /api/agent/{draft,parse,predict,chat}`, `/api/kb/*`, `/api/vision/*`, `GET /api/wx/alerts`, `POST /api/traffic/flow` |

Rincian jalur `/api/*` yang sudah ada:

| Jalur | Permintaan | Respons | Catatan |
|---|---|---|---|
| `POST /api/agent/draft` | `{vendor, ageDays, route}` | `{text}` | Draf pesan permintaan tarif; **tidak dikirim otomatis** |
| `POST /api/agent/parse` | `{vendor, reply, current}` | tarif terstruktur | Membaca balasan bebas vendor; dispatcher menyetujui sebelum masuk buku tarif |
| `POST /api/agent/predict` | `{routes, weather}` | `{overview, routes[]}` | LLM hanya menafsirkan angka yang sudah dihitung kode |
| `POST /api/agent/chat` | `{messages, context, company}` | `{reply, actions[], sources[], docCount}` | LAKA; RAG BM25 atas dokumen perusahaan; hanya membaca |
| `POST /api/kb/upload`, `/delete`; `GET /api/kb/list` | `?co=` | | Dokumen di `knowledge/perusahaan-<id>/` (diabaikan git) |
| `POST /api/vision/scan`; `GET /api/vision/list` | `{ids}` | dugaan per kamera | Butuh `ffmpeg` dan LLM visual |
| `GET /api/wx/alerts` | | `{xml}` BMKG | Proksi karena CORS |
| `POST /api/traffic/flow` | `{points:[[lat,lng]]}` | `{source, ts, points[]}` | Cache 10 menit; 503 bila kunci kosong |
| `POST /api/route/table` | `{points:[[lat,lng]]}` (maks 200) | `{source, host, ts, km[][], unreachable}` | Jarak jalan (km); `null` = tidak terjangkau. Dipecah per blok 50 titik; cache 24 jam; 503 bila `ROUTING_URL` kosong |
| `GET /api/route/status` | | `{enabled, source, host, profile}` | Dipakai frontend untuk label sumber jarak |

Batas bawaan: badan permintaan maksimal 20 KB (3 MB untuk unggah dokumen).

### 6.2 Skema database (Usulan, PostgreSQL)

Semua tabel memuat `company_id` (indeks dan kebijakan akses per perusahaan). Uang disimpan sebagai `bigint` Rupiah.

| Tabel | Kolom penting |
|---|---|
| `company` | `id`, `name`, `region`, `settings jsonb` (ambang tarif, bobot skor, asumsi biaya, mode bayangan) |
| `app_user` | `id`, `company_id`, `role` (dispatcher/driver/cs), `name`, `password_hash`, `vehicle_id` (driver) |
| `hub`, `zone`, `client` | sesuai 5. Model data |
| `vehicle`, `vendor` | sesuai 5; `vendor.rate_updated_at` menggantikan `rateAgeDays` (umur dihitung, jangan disimpan) |
| `orders` | sesuai 5, plus `day`, `client_tariff_idr` |
| `plan`, `plan_assignment` | versi rencana, skenario, status, `approved_by/at`; satu baris per order dan sumber daya |
| `decision_record` | sesuai 5; kunci unik `(company_id, day, order_id)` |
| `audit_log` | **hanya tambah**; tanpa update/delete |
| `vendor_quote`, `vendor_event` | sesuai 5 |
| `driver_position` | posisi terakhir per driver + riwayat (partisi per hari bila besar) |
| `scan`, `ticket`, `ticket_message`, `chat_message` | sesuai 4.1 |
| `kb_document`, `kb_chunk` | opsional, bila dokumen LAKA dipindah dari folder ke basis data (BM25 bisa diganti pgvector) |

### 6.3 Di mana solver dijalankan

Sekarang solver jalan di browser (±100–300 ms per skenario, tiga skenario + satu pembanding). Dua pilihan:

1. **Tetap di browser (paling sedikit perubahan).** Backend hanya menyuplai data masuk dan menyimpan hasil. Cocok untuk pilot kecil.
2. **Pindah ke server.** Modul `packages/core` bisa dijalankan di Node apa adanya, **dengan satu pekerjaan**: `solver.js` mengimpor `HUBS`, `ZONES`, `CLIENTS` dari `data.js`, yang memilih perusahaan dari `sessionStorage`. Refaktor agar data itu masuk lewat argumen `ctx` (sudah ada `ctx.orders/vehicles/vendors`), lalu hapus pembacaan `sessionStorage` dari jalur server. Hasil harus tetap deterministik agar tes (`tests/`) bisa dipakai sebagai kontrak.

Angka biaya di `K` (`solver.js`) adalah asumsi tim dan harus diganti data perusahaan lewat pengaturan, bukan konstanta.

## 7. Autentikasi dan tenant

- **Dispatcher: sudah** (Tahap 2) — `apps/api/src/modules/auth/`: scrypt, sesi di database (hanya hash token), cookie httpOnly SameSite=Strict (Secure di HTTPS), 12 jam tanpa aktivitas / maks 7 hari, 5 kali gagal per 15 menit dikunci, permintaan pengubah data dari asal lain ditolak. Akun dibuat admin lewat CLI. **Driver dan CS: belum** (PIN demo di `companies/*.js`).
- Tiga peran: **dispatcher** (semua konsol), **driver** (hanya tugas dan pesan miliknya), **cs** (tiket). Terapkan di API, bukan hanya di UI.
- Isolasi perusahaan harus dijamin di server (filter `company_id` di setiap query, atau Row Level Security). Tes isolasi yang ada (`tarifBook.test.mjs`, "penyimpanan terpisah per perusahaan") menjelaskan perilaku yang diharapkan.
- Jalan pintas `?as=dispatcher` sudah dihapus (login dispatcher wajib lewat server). Sisa parameter dev `?tab=`, `?co=`, `?wxdemo=1` hanya aktif saat `import.meta.env.DEV`.

## 8. Aturan yang harus tetap berlaku (jangan dilonggarkan oleh backend)

1. **Angka dihitung kode, bukan LLM.** LLM hanya menyusun draf dan menafsirkan; setiap angka bisa ditelusuri ke rumusnya.
2. **Manusia memutuskan.** Agen tidak menawar harga, tidak memesan kendaraan, tidak mengubah rute tanpa persetujuan, dan tidak mengirim pesan ke vendor secara otomatis.
3. **Data simulasi selalu berlabel SIMULASI**, termasuk di database (kolom `simulated`). Jangan campur dengan data nyata tanpa penanda.
4. **Tidak mengarang angka.** Bila sumber tidak ada (kunci kosong, riwayat kurang), tampilkan "belum aktif" atau "data belum cukup".
5. **Jejak keputusan hanya tambah**, dan penghematan hanya dihitung untuk order yang punya patokan.
6. **Kunci API tetap di server**, tidak pernah dikirim ke browser atau di-commit.
7. **Hak data eksternal:** CCTV publik milik operator (periksa syarat pakai di luar demo), laporan banjir PetaBencana adalah laporan warga yang belum tentu terverifikasi, hujan Open-Meteo adalah model bukan radar.

## 9. Urutan migrasi yang disarankan

1. ~~**Autentikasi dan tenant**~~ (Tahap 2, dispatcher): `company`, `app_user`, `user_session`, penegakan `company_id` dari sesi.
2. **Data induk dan order**: order harian, armada, dan vendor sudah di server (Tahap 2). Belum: hub, zona, dan klien masih dari `packages/core/src/data/companies/*.js`; validasi CSV order masih di browser (server hanya memeriksa bentuk).
3. ~~**Ganti `persist` dengan API**~~ (Tahap 2): semua kunci konsol dispatcher.
4. **Ganti `store.js` dengan klien API + waktu nyata** untuk `plan`, `drivers`, `chats`, `tickets`. Pertahankan nama fungsi agar layar tidak berubah.
5. **Jalur masuk data nyata**: `POST /vendor-events` (pengiriman dan balasan vendor) menggantikan data simulasi yang membuat skor keandalan bisa dipercaya.
6. **Produksi**: Docker Compose dan panduan VPS sudah ada ([deploy.md](deploy.md)). Belum: login driver/CS, pemulihan kata sandi, Content-Security-Policy, `knowledge/` ke penyimpanan objek.
7. **Opsional**: solver ke server (6.3), kalibrasi faktor kecepatan lalu lintas dan bobot skor dengan data pilot.

## 10. Menjalankan dan menguji

```bash
npm install                            # ketiga workspace
npm run db:start                       # PostgreSQL lokal (.pgdata/, 127.0.0.1:54329): database lacakin dan lacakin_test
cp apps/api/.env.example apps/api/.env   # DATABASE_URL dan TEST_DATABASE_URL sudah benar untuk db:start; isi kunci API bila ada
npm run admin -- seed-demo             # perusahaan a, b + akun dispatcher (kata sandi tampil sekali)
npm run dev                            # backend :8787 + frontend :5173 (proksi /api)
npm test                               # uji logika core dan API backend (API butuh TEST_DATABASE_URL; skemanya dihapus tiap tes)
npm run build                          # hasil di apps/web/dist/
npm start                              # backend menyajikan API + apps/web/dist
```

- Demo tiga peran: login di tiga tab pada browser yang sama (dispatcher, driver, CS). Akun demo ada di `packages/core/src/data/companies/README.md`.
- **OSRM sendiri untuk data pelanggan** (contoh dengan Docker dan data OpenStreetMap Jawa dari Geofabrik):
  ```bash
  docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-extract -p /opt/car.lua /data/java-latest.osm.pbf
  docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-partition /data/java-latest.osrm
  docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-customize /data/java-latest.osrm
  docker run -t -p 5000:5000 -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-routed --algorithm mld --max-table-size 200 /data/java-latest.osrm
  ```
  lalu `ROUTING_URL=http://127.0.0.1:5000` di `apps/api/.env`.
- Pengujian menstub `localStorage`, `sessionStorage`, `location`, dan `window` di awal berkas tes; bila `store.js` berganti ke API, stub inilah yang diganti dengan tiruan klien.

## 11. Pertanyaan terbuka untuk tim backend

- Satu basis data bersama (multi-tenant) atau satu skema per perusahaan?
- Waktu nyata lewat SSE (cukup untuk dorongan satu arah) atau WebSocket (dua arah, mis. posisi driver)?
- Solver tetap di browser atau pindah ke server (6.3)?
- Ke mana saluran data vendor nyata masuk: formulir tautan, impor CSV, atau WhatsApp Business API?
- Hosting backend Express: server Node sendiri (VPS/container) atau platform yang mendukung proses Node dan `ffmpeg`?
