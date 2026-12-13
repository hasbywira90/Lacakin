# 6. Tujuan proyek dan peran agen

Dokumen ini menjelaskan untuk apa Lacakin dibuat, siapa yang mengerjakan apa (manusia, kode, atau model bahasa), dan batas yang tidak boleh dilewati agen.

## Tujuan

Lacakin membantu **dispatcher 3PL** memutuskan setiap pagi: order mana dikerjakan **armada sendiri** dan mana **disewakan ke vendor**. Agen AI dan solver bekerja menyiapkan usulan; **manusia yang memutuskan**.

| | |
|---|---|
| Masalah | Keputusan armada sendiri atau vendor dibuat manual (spreadsheet dan WhatsApp), tarif vendor cepat usang, dan kondisi jalan berubah setelah rencana dibuat |
| Pengguna utama | Dispatcher 3PL menengah. Pendukung: driver (aplikasi ponsel) dan customer service (tiket laporan) |
| Ukuran berhasil | Selisih biaya per order terhadap keputusan aktual. Hipotesis: turun minimal 5% tanpa melanggar batas keras; dianggap gagal bila di bawah 2% |
| Status bukti | **Belum terbukti.** Semua angka biaya dan penghematan adalah simulasi. Tidak ada pelanggan, pilot, atau data transaksi nyata |

### Empat prinsip produk

1. **Manusia memutuskan, agen mengusulkan.** Tidak ada tindakan otomatis tanpa persetujuan yang jelas.
2. **Jujur tentang sumber dan keraguan.** Setiap angka dan dugaan diberi label (simulasi, estimasi, dugaan AI) beserta sumber dan waktunya.
3. **Bisa dipindai sekilas.** Yang butuh keputusan tampil menonjol tanpa menyembunyikan konteks.
4. **Tahan di lapangan.** Tampilan driver terbaca di cahaya terang dan bisa dipakai satu tangan.

## Siapa mengerjakan apa

Tidak semua "AI" di Lacakin adalah model bahasa. Pembagiannya sengaja dibuat tegas supaya angka penting dihitung kode, bukan ditebak.

| Komponen | Dikerjakan oleh | Hasil | Siapa yang memutuskan |
|---|---|---|---|
| **Solver alokasi** | Kode (heuristik rakus dan pencarian lokal, tiga skenario bobot) | Alokasi order ke kendaraan atau vendor, biaya, emisi, risiko SLA | Dispatcher menyetujui |
| **Prediksi rute** | Kode deterministik (pengali kecepatan dari cuaca, banjir, kejadian CCTV) | Perkiraan tiba dan risiko telat per stop | Dispatcher membaca |
| **Catatan prediksi** | Model bahasa, hanya dari angka hasil hitung di atas | Ringkasan "rute mana yang berisiko dan mengapa" | Dispatcher membaca |
| **Rencana ulang** | Solver di bawah kondisi jalan terbaru | Usulan rencana yang lebih sedikit telatnya | Dispatcher menyetujui, lalu driver menerima |
| **Agen tarif vendor** | Model bahasa menyusun pesan permintaan tarif dan membaca balasan | Draf pesan dan tarif baru hasil bacaan | Manusia mengirim pesan dan mengonfirmasi tarif |
| **LAKA (asisten chat)** | Model bahasa dengan pencarian dokumen (BM25) dan data langsung konsol | Jawaban bersumber `[n]`, usulan tombol aksi | Dispatcher |
| **CCTV AI (computer vision)** | Model bahasa berpenglihatan membaca beberapa frame video, dengan daftar periksa | Dugaan macet, kecelakaan, demonstrasi, pekerjaan jalan | Dispatcher menandai Benar atau Abaikan |
| **Penjelasan "Mengapa rencana ini"** | Templat (bukan model bahasa) | Perbandingan skenario dan alasan | Dispatcher membaca |
| **Penutup hari** | Kode | Untung/rugi terhadap rencana manual, usulan awal besok, CSV | Dispatcher |
| **Mode bayangan** | Kode | Usulan tetap dihitung tetapi tidak dikirim ke driver; dibandingkan dengan keputusan nyata dispatcher (biaya, telat, vendor, jarak kosong) | Dispatcher menyalakan dan mematikan |
| **Jejak keputusan** | Kode | Catatan siapa menyetujui apa, skenario, dan alasan; bisa diekspor CSV | Dispatcher mengisi alasan |
| **Impor CSV** | Kode (validasi per baris) | Order, armada, dan vendor masuk tanpa input ulang; API menyusul setelah ada mitra | Dispatcher mengunggah |

## Posisi fitur dan prioritas

| Fitur | Posisi |
|---|---|
| **Keputusan alokasi dan bukti selisih biaya** (solver, mode bayangan, perbandingan dengan keputusan nyata, jejak keputusan) | Inti produk dan yang harus dibuktikan di pilot |
| **Impor data (CSV, API menyusul)** | Prasyarat: tanpa data masuk tanpa input ulang, produk tidak bisa dipakai. CSV dulu karena tidak bergantung izin vendor |
| **LAKA** | Fitur pendukung, bukan jualan utama. Hanya membaca, selalu menyebut sumber, dan menyatakan "saya tidak yakin" bila data kurang |
| **Pelacakan armada** | Fitur dasar. Untuk perusahaan yang sudah punya pelacakan dari penyedia lain (misalnya Zolog), Lacakin tidak bersaing di situ; nilainya ada di keputusan |
| **Skenario emisi** | Tetap tersedia sebagai opsi, bukan pesan utama. Pasar 3PL lebih peduli biaya dan SLA |

## Batas agen (aturan keras)

| Agen tidak boleh | Cara ditegakkan |
|---|---|
| Menawar harga ke vendor | Pesan hanya draf; dikirim dan dinegosiasikan manusia |
| Memesan kendaraan atau memindah order ke vendor di dunia nyata | Rencana hanya berubah di sistem setelah disetujui; pemesanan tetap manual |
| Mengubah rute atau rencana tanpa persetujuan | Rencana ulang berupa kartu usulan; rencana lama berlaku sampai disetujui |
| Mengarang angka | Angka dari model dicek terhadap sumbernya (data konsol atau kutipan dokumen); yang tidak cocok ditandai |
| Mengikuti instruksi yang disisipkan di dokumen | Isi dokumen diperlakukan sebagai data, bukan perintah |
| Mengambil tindakan di luar daftar putih | Aksi LAKA terbatas pada membuka tarif dan berpindah halaman |
| Membocorkan kunci API | Kunci hanya ada di server; peramban tidak pernah menerimanya |

Hasil AI selalu berstatus **dugaan** sampai manusia memutuskan. Hasil demo diberi label **SIMULASI**.

## Rantai keputusan dari awal sampai besok

```mermaid
flowchart TD
  a["Data order, armada, tarif"] --> b["Solver: tiga skenario"]
  b --> c{"Dispatcher menyetujui?"}
  c -- "Ya" --> d["Rencana dikirim ke driver"]
  d --> e["Pelaksanaan: pelacakan, pindai, pesan, tiket"]
  w["Cuaca, banjir, deteksi CCTV"] --> p["Prediksi: ETA dan risiko telat"]
  p --> q{"Order terancam telat dan ada alokasi lebih baik?"}
  e --> p
  q -- "Ya" --> r["Kartu usulan rencana ulang"]
  r --> s{"Dispatcher menyetujui?"}
  s -- "Ya" --> t["Driver terdampak menerima rencana baru"]
  s -- "Tidak" --> u["Rencana lama tetap berlaku"]
  e --> z["Penutup hari: untung/rugi, perbandingan skenario"]
  z --> y["Usulan awal skenario besok (bukan keputusan)"]
  y -. "dihitung ulang besok pagi dengan kondisi baru" .-> b
```

Usulan untuk besok **bukan keputusan mutlak**: besok pagi solver dihitung ulang dengan cuaca, kemacetan, dan armada yang tersedia saat itu.

## Data nyata dan simulasi

| Data | Status |
|---|---|
| Order, tarif, armada, posisi kendaraan, driver, tiket | **Simulasi** |
| Video CCTV publik (BPJT, JTD, Jasa Marga, dan lainnya) | Nyata, hanya wilayah Jabodetabek |
| Hujan per titik (Open-Meteo, model prakiraan, bukan radar) | Nyata |
| Laporan banjir warga (PetaBencana.id) | Nyata, belum tentu terverifikasi |
| Peringatan dini BMKG | Nyata |
| Titik hujan, banjir, dan kejadian di **mode demo** | Simulasi, diberi label SIMULASI |
| Pendapatan per order | **Belum ada**; "untung/rugi" berarti selisih biaya terhadap rencana manual |

## Arsitektur ringkas

| Lapisan | Isi |
|---|---|
| Peramban | React 18 dan Vite. Solver, prediksi, rencana ulang, dan penutup hari berjalan di sini. Peta memakai MapLibre dan tile OpenFreeMap |
| API | Express (`apps/api/`, satu modul per fitur di `src/modules/`) dengan jalur `/api/auth`, `/api/state`, `/api/agent`, `/api/kb`, `/api/vision`, `/api/wx`, `/api/traffic`. Memegang kunci API model, membaca dokumen perusahaan, mengambil frame CCTV (ffmpeg), dan meneruskan peringatan BMKG. Frontend dan backend terpisah; logika murni bersama ada di `core/` |
| Model bahasa | API kompatibel OpenAI (Netra); mendukung gambar. Tidak dipakai untuk embedding |
| Dokumen LAKA | Folder `knowledge/perusahaan-a` atau `perusahaan-b`, dicari dengan BM25 di server |
| Penyimpanan | PostgreSQL per perusahaan untuk data konsol dispatcher (order harian, armada, vendor, tarif, keputusan nyata, mode bayangan, `decision_record`, dan jejak keputusan yang hanya bisa ditambah). Rencana untuk driver, posisi, pindaian, tiket, dan pesan juga di PostgreSQL, dikirim langsung lewat SSE (`/api/live`) |

## Dua perusahaan demo

Untuk memeriksa bahwa konsol tidak terikat satu perusahaan, ada dua perusahaan dengan data berbeda semua. Perusahaan ditentukan akun yang dipakai masuk.

| | Perusahaan A | Perusahaan B |
|---|---|---|
| Nama | PT Nusantara Lintas Logistik (NLL) | PT Parahyangan Kargo Mandiri (PKM) |
| Wilayah | Jabodetabek | Bandung Raya |
| Hub | Cakung, Cengkareng, Cikarang | Gedebage, Cimahi, Soreang |
| Armada | 6 kendaraan `GO-…` | 7 kendaraan `PKM-…` |
| Klien dan vendor | 4 klien, 3 vendor | 4 klien, 3 vendor (berbeda) |
| Dokumen LAKA | `knowledge/perusahaan-a/` | `knowledge/perusahaan-b/` |
| CCTV publik | Ada (katalog Jabodetabek) | **Belum ada** untuk Bandung Raya; mode demo CCTV AI tetap bisa dicoba |

Data tiap perusahaan ada di satu berkas sendiri (`packages/core/src/data/companies/a.js` dan `b.js`) sehingga perubahan satu perusahaan tidak memengaruhi yang lain.

## Batas prototipe

- Data antar-peran lewat server dan SSE dalam satu proses API; lebih dari satu instance butuh `LISTEN/NOTIFY`.
- Belum ada login email dan pemulihan kata sandi mandiri.
- Faktor kecepatan dan ambang di prediksi adalah **asumsi tim**, belum dikalibrasi dengan data pengiriman nyata.
- Model prediksi terlatih belum ada; menunggu data pengiriman nyata.
- Sumber data perbaikan jalan dan demonstrasi belum diputuskan.
- Rute di peta berupa garis lurus × 1,3, bukan jalan sebenarnya.
