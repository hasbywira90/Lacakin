# Lacakin: empat fitur baru

Ringkasan apa yang ditambahkan, di mana letaknya di aplikasi dan kode, cara mencobanya, dan batasnya.
Semua data di prototipe ini **simulasi** dan berlabel SIMULASI. Angka dihitung kode, bukan model bahasa. Keputusan tetap di tangan dispatcher.

## Ringkasan

| # | Fitur | Di mana di aplikasi | Kode utama | Tes |
|---|---|---|---|---|
| 1 | Buku tarif vendor | Armada & Vendor, panel *Buku tarif vendor*; kartu di Pusat Keputusan; alur tarif LAKA | `packages/core/src/pricing/tarifBook.js`, `apps/web/src/features/dispatcher/TarifBook.jsx` | `packages/core/test/tarifBook.test.mjs` (9) |
| 2 | Skor keandalan vendor | Armada & Vendor, panel *Skor keandalan vendor*; daftar alokasi di Pusat Keputusan; Rencana & Skenario | `packages/core/src/pricing/vendorScore.js`, `apps/web/src/features/dispatcher/VendorScore.jsx` | `packages/core/test/vendorScore.test.mjs` (11) |
| 3 | Margin per order | Pusat Keputusan (kolom *Margin*); Armada & Vendor, panel *Margin per order dan asumsi biaya* | `packages/core/src/pricing/margin.js`, `apps/web/src/features/dispatcher/MarginPanel.jsx` | `packages/core/test/margin.test.mjs` (13) |
| 4 | Laporan penghematan | Laporan & Validasi, panel *Laporan penghematan*; patokan dari Mode Bayangan | `packages/core/src/pricing/savings.js`, `apps/web/src/features/dispatcher/SavingsReport.jsx` | `packages/core/test/savings.test.mjs` (8) |

Jalankan semua tes: `npm test`. Fitur ini dicakup 41 tes; tes logika ada di `packages/core/test/`, tes API di `apps/api/test/`. Penomoran mengikuti brief; urutan pengerjaannya 1 → 4 → 2 → 3.

Dikerjakan bersama fitur pendukung yang juga ditambahkan: **Mode Bayangan**, **jejak keputusan**, dan **impor CSV armada dan vendor**. Ketiganya dijelaskan di bagian "Fitur pendukung".

## 1. Buku tarif vendor

**Tujuan.** Tarif vendor berubah lewat WhatsApp dan jarang dicatat. Buku tarif menyimpan tiap tarif yang pernah diberikan, lalu memperingatkan bila tarif terbaru jauh di atas kebiasaan vendor itu.

**Cara kerja.**
- Setiap tarif dicatat sebagai satu *quote*: vendor, tanggal, tarif dasar, per km, per kg, minimum, sumber (input manual, balasan LAKA, impor CSV) dan harga acuan.
- **Harga acuan** = biaya satu perjalanan standar 30 km dengan muatan 1.000 kg: `maks(minimum, dasar + per km × 30 + per kg × 1000)`. Dengan begitu tarif vendor yang strukturnya berbeda tetap bisa dibandingkan, tanpa perlu tarif per rute atau per kendaraan.
- **Penilaian**: harga acuan terbaru dibandingkan dengan **median** harga acuan catatan sebelumnya. Bila lebih dari ambang (bawaan 15%, bisa diubah di panel), statusnya *di atas biasanya*.
- Syarat: minimal 3 catatan sebelumnya. Kurang dari itu: *riwayat belum cukup*, tidak ada peringatan.

**Di mana terlihat.**
- Armada & Vendor: tabel riwayat per vendor, tombol *Catat tarif*, kolom ambang peringatan.
- Pusat Keputusan: baris alokasi vendor memuat "tarif +27% dari biasanya" bila melewati ambang.
- LAKA: setelah dispatcher menyetujui balasan vendor, tarif masuk ke buku dan hasil penilaiannya ditampilkan.

**Cara mencoba.** Buka Armada & Vendor, panel Buku tarif. Vendor Mitra Cargo di data demo sengaja memicu peringatan (27% di atas biasanya). Klik *Catat tarif* untuk menambah catatan.

**Batas.** Riwayat demo adalah simulasi. Kolom rute dan kendaraan pada catatan disimpan kosong (belum dipakai). Tidak ada saluran otomatis dari vendor: tarif masuk karena manusia mencatatnya.

## 2. Skor keandalan vendor

**Tujuan.** Vendor termurah belum tentu terbaik. Skor 0–100 dari kinerja nyata membuat rencana tidak hanya mengejar harga.

**Cara kerja.**
- Tiga komponen, bobot bawaan 50 / 30 / 20 (bisa diubah di panel dan dinormalkan):
  - **Ketepatan waktu**: pengiriman tepat waktu dibanding total.
  - **Kecepatan membalas** permintaan tarif: 30 menit = 100, 24 jam = 0, tidak dibalas = 0.
  - **Kestabilan tarif**: dari variasi harga acuan di Buku tarif (butuh minimal 3 catatan).
- Komponen tanpa data dilewati dan bobot sisanya dinormalkan. Komponen **terlemah** ditampilkan.
- Skor baru tampil bila ada **minimal 5 pengiriman** tercatat. Di bawah itu: *data belum cukup*, tidak ada penalti.
- **Dipakai solver** sebagai penalti: `biaya vendor × (100 − skor) ÷ 100 × r`, dengan r = 0 (Biaya terendah), 0,5 (Seimbang), 1 (Emisi & SLA ketat). Penalti hanya memengaruhi pilihan; biaya yang dilaporkan tetap tarif sebenarnya.
- Skenario **Biaya terendah tidak berubah** oleh fitur ini (diuji).

**Di mana terlihat.** Armada & Vendor (panel skor dan rumus lengkap), baris alokasi di Pusat Keputusan ("skor 56, terlemah: kecepatan membalas tarif"), dan penjelasan penalti di Rencana & Skenario.

**Batas.** Pengiriman dan balasan vendor di demo adalah simulasi (vendor ke-3 sengaja kurang data). Bobot skor dan besar penalti adalah tebakan tim. Belum ada saluran masuk untuk data pengiriman nyata.

## 3. Margin per order

**Tujuan.** Menunjukkan order yang rugi: margin = tarif klien − biaya.

**Cara kerja.**
- **Tarif klien** dari kolom opsional `tarif_klien` di CSV order (`1250000`, `1.250.000`, atau `Rp 1250000`), atau diketik di kolom Margin. **Kosong berarti "tarif klien belum diisi"**: tidak ditebak dan tidak ikut jumlah margin.
- **Biaya armada sendiri** = liter solar × harga solar + km × tol dan perawatan + jam × sopir + biaya tetap harian per tipe kendaraan (penyusutan, gaji, asuransi). Km memuat perjalanan pulang kosong ke hub; porsinya ditampilkan terpisah. Biaya rute dibagi ke order menurut kg.
- **Biaya vendor** = tarif vendor terpilih.
- Asumsi bisa diubah di panel. Angka bawaan sama dengan solver, jadi hasil awal identik (diuji). Mengubah asumsi hanya mengubah hitungan margin, **bukan** alokasi.
- Margin negatif ditandai ▼, teks "negatif" dan warna merah, di daftar, ringkasan atas, dan kartu rekomendasi.

**Di mana terlihat.**
- Pusat Keputusan: kolom *Margin*, ringkasan *Margin negatif*, dan baris *Margin* di kartu rencana harian.
- Armada & Vendor: panel *Margin per order dan asumsi biaya* (ringkasan, daftar order rugi, asumsi yang bisa diubah, tombol tarif contoh).
- Ekspor rencana (CSV): kolom `tarif_klien_rp` dan `margin_rp`.

**Cara mencoba.** Armada & Vendor → *Isi tarif klien contoh (simulasi)*; 7 dari 30 order demo bermargin negatif. Ubah harga solar dan lihat margin berubah.

**Batas.** Angka bawaan asumsi tim, bukan data perusahaan. Tol belum dipisah dari perawatan. Biaya per order armada sendiri adalah porsi biaya rute menurut kg, perkiraan.

## 4. Laporan penghematan

**Tujuan.** Bukti nilai: seberapa jauh rencana yang diusulkan Lacakin lebih murah daripada patokan, per minggu dan per bulan.

**Cara kerja.**
- Setiap order per hari disimpan sebagai **decision record**: biaya rekomendasi, biaya patokan, skenario, siapa yang memutuskan, disetujui atau tidak.
- **Patokan** bisa berupa rencana manual (asumsi dispatcher berpengalaman) atau keputusan nyata yang diunggah lewat Mode Bayangan.
- Penghematan **hanya dihitung untuk order yang punya kedua biaya**. Order tanpa patokan dihitung terpisah ("tanpa patokan") dan tidak mengisi angka hemat.
- Pengelompokan mingguan (Senin) dan bulanan. Ekspor CSV tersedia.
- Menampilkan persentase rekomendasi yang disetujui dan order dengan selisih terbesar.

**Di mana terlihat.** Laporan & Validasi, panel *Laporan penghematan*. Tombol *Buat riwayat contoh (simulasi)* mengisi 4 minggu data simulasi untuk demo.

**Batas.** Angka hemat adalah **perkiraan model**, bukan tagihan nyata. Data contoh bukan bukti. Bukti sungguhan baru ada bila perusahaan pilot mengunggah keputusan dan biaya aktualnya. Prototipe tidak mengklaim penghematan nyata.

## Fitur pendukung

| Fitur | Isi | Di mana | Kode |
|---|---|---|---|
| Mode Bayangan | Usulan dihitung tapi tidak dikirim ke driver. Dispatcher mengunggah keputusan nyata (CSV `order_id,pelaksana`); Lacakin membandingkan biaya, order telat, pemakaian vendor, dan km kosong dengan model biaya yang sama | Tab *Mode Bayangan* | `packages/core/src/pilot/shadow.js`, `Shadow.jsx` |
| Uji mundur dengan riwayat | Riwayat beberapa minggu (`tanggal`, order, `pelaksana`, `biaya_aktual`): usulan vs keputusan nyata per hari, kalibrasi model biaya terhadap biaya aktual, putusan hipotesis dengan ambang terbuka | Tab *Mode Bayangan*, panel *Uji mundur dengan riwayat* | `packages/core/src/pilot/backtest.js`, `Backtest.jsx` |
| Jarak jalan (OSRM) | Matriks jarak jalan lewat backend (`ROUTING_URL`); tanpa itu garis lurus × 1,3 dengan label | Sidebar, label *Jarak* | `apps/api/src/modules/routing/routing.service.js`, `packages/core/src/planning/roads.js`, `useRoads.js` |
| Tujuan koordinat dan master lokasi | Order boleh memakai `tujuan_lat`/`tujuan_lng` atau `kode_lokasi`; master lokasi diunggah sekali | Data & Validasi | `packages/core/src/ingest/validate.js`, `packages/core/src/ingest/locations.js` |
| Jejak keputusan | Siapa memutuskan apa, di skenario mana, dengan alasan; disimpan per perusahaan, bisa diekspor | Laporan & Validasi; kolom alasan di Rencana & Skenario | `AuditTrail.jsx`, `App.jsx` |
| Impor CSV armada dan vendor | Mengganti daftar armada dan vendor dari CSV, dengan validasi per baris | Data & Validasi | `packages/core/src/ingest/importFleet.js`, `DataPage.jsx` |

## Cakupan data dan batas umum

- Data tersimpan **di browser** per perusahaan (`lacakin.<perusahaan>.*`). Tidak berpindah antarperangkat, dan data perusahaan A tidak tampil di perusahaan B (diuji).
- Semua angka biaya, tarif, riwayat, dan kejadian pengiriman adalah simulasi sampai diganti data pilot.
- Di luar cakupan: TMS lengkap, kirim pesan otomatis ke vendor, integrasi API pihak ketiga (impor CSV diperbolehkan), model harga atau penagihan, klaim penghematan nyata.
- Fitur AI (LAKA, RAG, vision) dan proksi BMKG butuh backend Express berjalan (`npm run dev` atau `npm start`) dengan kunci API di `apps/api/.env`.

## Pertanyaan terbuka

- Bobot skor (50/30/20), ambang peringatan tarif (15%), dan besar penalti keandalan masih tebakan; perlu dikalibrasi dengan data pilot.
- Apakah solver sebaiknya memakai asumsi biaya yang bisa diubah (saat ini hanya margin yang memakainya)?
- Saluran masuk untuk balasan vendor dan data pengiriman nyata (tautan formulir, impor CSV, atau WhatsApp Business API).
