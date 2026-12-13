# 2. Alur Dispatcher

**Akun:** `dispatcher` (perusahaan A) atau `dispatcher-b` (perusahaan B), dibuat lewat `seed-demo` atau CLI. **Tujuan:** memutuskan armada sendiri atau vendor untuk setiap order, menyetujui rencana, lalu memantau pelaksanaannya.

Ada lima belas alur. Alur A sampai C membentuk jalur utama harian; H dan I adalah bantuan agen di atasnya; J adalah cara membuktikan nilai Lacakin tanpa risiko.

| Alur | Nama | Layar |
|---|---|---|
| A | Menyiapkan data | Data & Validasi |
| B | Menyusun dan menyetujui rencana | Rencana & Skenario, Pusat Keputusan |
| C | Memantau pelaksanaan | Pelacakan Armada |
| D | Memantau CCTV di sekitar hub | Pelacakan Armada atau Rencana & Skenario |
| E | Memantau driver dan berkirim pesan | Pengemudi |
| F | Menangani kendaraan rusak | Armada & Vendor, Pusat Keputusan |
| G | Melihat hasil dan laporan akhir hari | Laporan & Validasi, Layanan Pelanggan |
| H | Menyetujui rencana ulang dari prediksi | Pusat Keputusan atau LAKA |
| I | Bertanya dan mengelola dokumen lewat LAKA | LAKA |
| J | Mode bayangan: usulan vs keputusan nyata | Mode Bayangan |

---

## A. Menyiapkan data

**Tujuan:** memastikan hanya order yang layak yang dihitung solver.

```mermaid
flowchart TD
  a(["Buka Data & Validasi"]) --> b{"Sumber order"}
  b -- "Data contoh" --> c["30 order simulasi dipakai"]
  b -- "Unggah CSV" --> d["Unduh template bila perlu, isi, lalu tarik atau pilih file"]
  d --> e["Validasi tiap baris"]
  e --> f{"Hasil baris"}
  f -- "Diterima" --> g["Masuk ke solver"]
  f -- "Ditandai (misalnya klien baru, muatan sangat besar)" --> g
  f -- "Ditolak (hub, tujuan, kg, atau jam salah, ID kosong atau duplikat)" --> h["Dikeluarkan, alasan tampil di tabel"]
  g --> i["Solver menghitung ulang rencana"]
  c --> i
  h --> i
  i --> j(["Lanjut ke Rencana & Skenario"])
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Membuka *Data & Validasi* | Ringkasan: sumber aktif, order dihitung, jumlah ditandai/ditolak, tarif usang |
| 2 | Memilih **Pakai data contoh** atau mengunggah CSV | CSV diproses di browser; tidak dikirim ke server |
| 3 | Membaca tabel hasil validasi | Tiap baris berstatus Diterima, Ditandai, atau Ditolak beserta alasan |
| 4 | (Opsional) Memeriksa **umur tarif vendor** | Tarif lebih dari 14 hari ditandai *usang* |

Kolom CSV order wajib: `order_id, klien, asal_hub, tujuan, kg, batas_jam`.

**Armada dan vendor** juga bisa diimpor dari CSV pada kartu *Impor armada dan vendor* di halaman yang sama, supaya tidak perlu input ulang. Kolom armada: `id, jenis, kapasitas_kg, hub, liter_per_km` (jenis CDE, CDD, atau Fuso). Kolom vendor: `id, nama, tarif_dasar, per_km, per_kg, minimum, reliabilitas, maks_kg, slot, umur_tarif_hari`. Template terisi dengan data saat ini. Daftar yang diunggah **menggantikan** daftar lama dan rencana dihitung ulang; baris yang tidak layak ditolak dan ditampilkan. Kendaraan baru belum punya akun driver. API untuk sinkronisasi otomatis menyusul setelah ada mitra.

---

## B. Menyusun dan menyetujui rencana

**Tujuan:** memilih skenario terbaik lalu memberi persetujuan manusia sebelum rencana dipakai.

```mermaid
flowchart TD
  a(["Buka Rencana & Skenario"]) --> b["Solver menghitung 3 skenario"]
  b --> c{"Pilih skenario"}
  c -- "Biaya terendah" --> d["Tinjau peta dan tabel Mengapa rencana ini"]
  c -- "Seimbang" --> d
  c -- "Emisi & SLA ketat" --> d
  c -- "Geser slider bobot" --> k["Skenario Kustom dihitung ulang"] --> d
  d --> e{"Ada order Tidak layak atau pelanggaran?"}
  e -- "Ya" --> f["Ubah bobot, atau putuskan manual lewat kartu di Pusat Keputusan"]
  f --> d
  e -- "Tidak" --> g["Setujui rencana"]
  g --> h["Rencana ditandai disetujui, tercatat di log keputusan"]
  h --> i["Rencana dipublikasikan ke driver"]
  h --> j["Ekspor rencana CSV di Pusat Keputusan"]
  h -.-> v(["Driver melihat tugas di Tugas Saya"])
```

| # | Layar | Aksi | Respons sistem |
|---|---|---|---|
| 1 | Rencana & Skenario | Membuka halaman | Tiga kartu skenario dengan total biaya, jumlah order sendiri/vendor, estimasi emisi |
| 2 | Rencana & Skenario | Memilih skenario atau menggeser bobot (biaya, waktu, emisi, risiko SLA) | Rencana dihitung ulang; peta menampilkan rute per kendaraan dan order vendor |
| 3 | Rencana & Skenario | Membaca panel **Mengapa rencana ini** | Tabel manual vs skenario, serta penjelasan dari templat. Hard constraint tidak bisa dilanggar bobot |
| 4 | Rencana & Skenario atau Pusat Keputusan | Menekan **Setujui rencana** | Status berubah *Rencana disetujui*; kartu persetujuan diganti kartu hijau |
| 5 | Pusat Keputusan | Menekan **Ekspor rencana (CSV)** | Mengunduh `rencana-lacakin.csv` (dispatch dilakukan manusia di sistem pelanggan) |
| 6 | Rencana & Skenario | Memilih satu kendaraan di daftar **Rute kendaraan** | Peta hanya menampilkan titik kendaraan itu bernomor 1, 2, 3 menurut urutan pengantaran, plus garis dari hub; kendaraan lain disembunyikan. Klik lagi atau **Kembali ke semua order** untuk melepas. Tombol lapisan di kanan menampilkan semua rute sekaligus (bawaannya mati karena ramai) |
| 7 | Rencana & Skenario | Membuka panel **Mengapa rencana ini** (ikon panah) | Bawaannya ringkas satu kalimat; terbuka menampilkan tabel perbandingan, penjelasan lengkap, dan prediksi rute |

**Catatan data:** bobot skenario benar-benar memengaruhi hasil di data contoh; skenario Biaya terendah memakai lebih banyak vendor, skenario Emisi memakai lebih banyak armada sendiri. Bila suatu saat semua bobot menghasilkan rencana sama, panel di bawah slider menyebutkannya.

**Penting:** bila rencana berubah setelah disetujui (data diubah, kendaraan ditandai rusak, skenario diganti), persetujuan dianggap hilang dan harus diulang.

### Kotak masuk Pusat Keputusan

Pusat Keputusan memuat kartu yang menunggu keputusan manusia.

| Kartu | Kapan muncul | Tindakan dispatcher |
|---|---|---|
| Rencana alokasi harian | Rencana belum disetujui | **Setujui rencana** atau **Tinjau skenario** |
| Kendaraan X rusak | Kendaraan ditandai rusak | **Terima rencana baru** atau **Tinjau di peta** |
| N order tidak layak | Ada order tanpa opsi yang memenuhi constraint | **Putuskan manual** (membuka Rencana) |
| Tarif vendor usang | Vendor dipakai dan tarifnya lebih dari 14 hari | **Tandai: perbarui tarif** (konfirmasi ke vendor dilakukan manusia) |
| Usulan rencana ulang | Cuaca, banjir, atau CCTV memperlambat jalan dan ada alokasi dengan lebih sedikit order telat | **Setujui & kirim ke driver** atau **Abaikan** (lihat alur H) |
| N laporan driver mendesak | Ada tiket prioritas tinggi yang masih terbuka | **Buka Layanan Pelanggan** |

Setiap keputusan tercatat di **Log keputusan**.

---

## C. Memantau pelaksanaan

**Tujuan:** melihat apakah rencana berjalan sesuai jadwal dan siapa yang berisiko telat.

```mermaid
flowchart TD
  a(["Buka Pelacakan Armada"]) --> b["Peta penuh layar, kendaraan bergerak menurut jam simulasi"]
  b --> c["Atur timeline: putar atau jeda, kecepatan, seret kurva beban, Waktu kini"]
  b --> d["Filter: jenis (CDE, CDD, Fuso, Vendor), status, cari"]
  b --> e["Klik kendaraan"]
  e --> f["Detail: kecepatan, jarak, muatan, tabel stop dengan perkiraan tiba dan batas"]
  f --> g{"Driver kendaraan ini online?"}
  g -- "Ya" --> h["Posisi dan status dari driver (GPS ponsel atau simulasi driver)"]
  g -- "Tidak" --> i["Posisi dari simulasi jadwal rencana"]
  f --> j{"Perkiraan tiba melewati batas klien?"}
  j -- "Ya" --> k["Kendaraan merah: Berisiko telat"]
  j -- "Margin kurang dari 30 menit" --> l["Kendaraan kuning: Mepet"]
```

| Warna kendaraan | Arti |
|---|---|
| Biru | Berjalan |
| Teal | Bongkar |
| Abu-abu | Kembali ke hub |
| Hijau | Selesai |
| Kuning | Mepet (margin jendela kurang dari 30 menit) |
| Merah | Berisiko telat (perkiraan tiba melewati batas klien) |

Kontrol peta di kanan: zoom, kembali ke utara, **3D** (peta miring dengan gedung), layer rute, cuaca, dan CCTV AI.

### Panel kiri bertab

Panel kiri memuat lima tab berikon, masing-masing dengan keterangan singkat di atasnya, supaya peta tidak tertutup.

| Tab | Isi |
|---|---|
| Perjalanan | Daftar perjalanan dengan status, cari dan filter |
| Jenis di peta | Pilih jenis armada yang tampil |
| Cuaca & banjir | Titik hujan (model Open-Meteo, bukan radar), laporan banjir warga, peringatan BMKG. Tombol **Coba demo hujan & banjir** menampilkan titik contoh berlabel SIMULASI (data demo per perusahaan) |
| CCTV AI | **Pindai CCTV** memeriksa kamera publik dengan model berpenglihatan; hasilnya dugaan. Mode demo menampilkan kejadian contoh berlabel SIMULASI |
| Hub & CCTV | Lompat ke hub dan buka CCTV publik di sekitarnya (alur D) |

**Penanda di peta (CCTV AI):** macet, kecelakaan, demonstrasi, dan pekerjaan jalan ditandai dengan **ikon dan zona merah** (oranye untuk pekerjaan jalan) di sekitar titik kejadian. **Klik ikon** untuk keterangan: nama kamera, kondisi lalu lintas, frame, bukti, dan label dugaan AI atau SIMULASI. Dispatcher dapat menandai dugaan **Benar** atau **Abaikan** (yang diabaikan hilang dari peta dan prediksi).

---

## D. Memantau CCTV di sekitar hub

**Tujuan:** melihat kondisi jalan di sekitar hub (kamera jalan dan tol publik, bukan CCTV gudang).

```mermaid
flowchart TD
  a(["Klik ikon hub di peta, atau tombol hub di panel kiri"]) --> b["Panel Pemantauan Hub terbuka"]
  b --> c["Daftar kamera terdekat, diurutkan menurut jarak"]
  c --> d{"Ada kamera dengan stream terbaca?"}
  d -- "Ya" --> e["Putar kamera terdekat yang aktif"]
  d -- "Tidak" --> f["Putar kamera cadangan portal CCTV Publik DKI"]
  e --> g{"Stream gagal diputar?"}
  g -- "Ya" --> h["Pindah otomatis ke kamera berikutnya, atau tekan Coba kamera berikutnya"]
  g -- "Tidak" --> i["Siaran langsung berjalan"]
  h --> d
```

Katalog kamera publik saat ini hanya mencakup **Jabodetabek**. Untuk perusahaan B (Bandung Raya) panel menampilkan "Belum ada kamera publik" dan kamera cadangan DKI tidak dipakai.

Panel mencatat bahwa video ini **nyata dan langsung**, sedangkan posisi armada di peta adalah simulasi. Titik status per kamera: hijau (manifest terbaca), merah (tidak aktif atau diblokir browser), biru (portal resmi DKI).

---

## E. Memantau driver dan berkirim pesan

**Tujuan:** tahu siapa yang aktif, apa yang sudah dipindai, siapa yang berisiko telat, dan menghubungi driver.

```mermaid
flowchart TD
  a(["Buka Pengemudi"]) --> b["Ringkasan: N di aplikasi, M di jalan, K sudah memindai"]
  b --> c["Tabel: Aplikasi, Pindaian terakhir, Perkiraan tiba, Risiko SLA"]
  c --> d["Tekan Pratinjau pada satu driver"]
  d --> e["Pratinjau aplikasi driver (hanya pantauan)"]
  e --> e1["Tab Tugas: tujuan, batas, peringatan terlambat, langkah pindai"]
  e --> e2["Tab Rute: urutan stop dan status"]
  e --> e3["Tab Metrik: stop selesai, jarak, jam kerja, risiko"]
  e --> e4["Tab Pesan: percakapan"]
  e --> f["Kirim pesan: balasan cepat atau ketik sendiri"]
  f -.-> g(["Muncul di Tugas Saya milik driver, lencana N baru"])
  g -.-> h(["Driver membalas, balasan terlihat di tab Pesan pratinjau"])
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Membuka *Pengemudi* | Tabel semua driver; yang online berstatus **Aktif** |
| 2 | Membaca **Pindaian terakhir** | Langkah dan jam terakhir yang dipindai driver (Ambil muatan, Berangkat, Tiba di stop N, Selesai bongkar stop N, Tiba di hub) |
| 3 | Menekan **Pratinjau** | Panel kanan menampilkan tampilan aplikasi driver tersebut; tema gelap/terang bisa diganti |
| 4 | Mengirim pesan | Pesan masuk ke driver; satu percakapan per driver |
| 5 | Menekan **Kelola akun driver & CS** | Daftar akun tim: buat akun (kata sandi tampil sekali), ganti kendaraan, ganti kata sandi, nonaktifkan. Tercatat di jejak keputusan |

Risiko SLA adalah **perkiraan** dari margin jendela waktu tiap stop yang tersisa (data simulasi).
Pratinjau tidak bisa memindai atas nama driver; pindai dilakukan driver di halamannya sendiri.

---

## F. Menangani kendaraan rusak

**Tujuan:** mengeluarkan kendaraan yang tidak bisa jalan lalu menyetujui rencana pengganti.

```mermaid
flowchart TD
  a(["Armada & Vendor: Tandai rusak, atau tombol Demo di sidebar"]) --> b["Kendaraan dikeluarkan dari armada"]
  b --> c["Solver menghitung ulang tanpa kendaraan itu"]
  c --> d["Persetujuan lama hilang, kartu Kendaraan rusak muncul di Pusat Keputusan"]
  d --> e{"Keputusan dispatcher"}
  e -- "Terima rencana baru" --> f["Tercatat di log, setujui rencana baru"]
  e -- "Tinjau di peta" --> g["Buka Rencana & Skenario atau Pelacakan"] --> f
  f --> h(["Pulihkan kendaraan bila sudah beres"])
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Menekan **Tandai rusak** pada satu kendaraan (atau **Demo: simulasikan kendaraan rusak** untuk GO-CDD-01) | Solver menghitung ulang; header berubah menjadi "Rencana dihitung ulang" |
| 2 | Membuka Pusat Keputusan | Kartu *Kendaraan X rusak* dengan total biaya baru dan jumlah order armada sendiri |
| 3 | **Terima rencana baru**, lalu **Setujui rencana** | Rencana baru siap dan dipublikasikan |
| 4 | **Pulihkan** kendaraan | Solver menghitung ulang lagi |

Agent hanya mengusulkan; tidak ada tindakan otomatis ke luar sistem.

---

## G. Melihat hasil dan laporan

| Tujuan | Layar | Isi |
|---|---|---|
| Menutup hari | **Laporan & Validasi**, bagian *Kesimpulan perjalanan hari ini* | Untung/rugi terhadap rencana manual, biaya realisasi (rencana ditambah jam tambahan akibat keterlambatan), order terlambat, perbandingan tiga skenario, **usulan awal skenario besok** (bukan keputusan), dan tombol **Unduh CSV** |
| Memeriksa jejak keputusan | **Laporan & Validasi**, bagian *Jejak keputusan* | Siapa menyetujui apa, skenario, alasan, dan waktu; **Unduh CSV** untuk audit. Alasan diisi di kolom *Alasan memilih skenario ini* pada panel Rencana & Skenario sebelum menyetujui |
| Menilai hasil solver | **Laporan & Validasi** | Banner peringatan data simulasi, perbandingan solver vs manual (biaya, jarak kosong, utilisasi, emisi), rincian per komponen |
| Menangani laporan driver | **Layanan Pelanggan** | Tiket laporan driver, bisa dibalas dan ditutup (lihat [04-customer-service.md](04-customer-service.md)); lencana merah menunjukkan jumlah tiket terbuka |
| Memeriksa armada dan vendor | **Armada & Vendor** | Utilisasi muatan dan jam kerja tiap kendaraan, kartu tarif vendor, slot terpakai |

Angka selisih biaya adalah hasil asumsi pada data simulasi, **bukan klaim penghematan**. Target 5 sampai 10% adalah hipotesis yang harus diukur pada data nyata.

**Ekspor CSV akhir hari** (dua file, bernama menurut tanggal):

| File | Isi |
|---|---|
| `order-YYYY-MM-DD.csv` | Satu baris per order: klien, hub asal, tujuan, berat, batas jam, pelaksana (kendaraan atau vendor), jenis, total jarak rute pelaksana, biaya alokasi, margin jam, status rencana, hasil simulasi (tepat waktu, terlambat, atau tidak layak) |
| `ringkasan-YYYY-MM-DD.csv` | Skenario yang dipakai, jumlah order sendiri dan vendor, order terlambat, biaya rencana, jam tambahan, biaya realisasi, biaya manual, selisih, label untung atau rugi, emisi, perbandingan skenario, usulan besok |

**"Untung/rugi" di sini berarti selisih biaya terhadap rencana manual**, bukan margin, karena pendapatan per order belum ada di data. Realisasi disimulasikan dari kecepatan kendaraan yang sama dengan peta Pelacakan Armada.

---

## H. Menyetujui rencana ulang dari prediksi

**Tujuan:** menanggapi kondisi jalan yang berubah (hujan, banjir, kejadian CCTV) tanpa menunggu hari berikutnya, dan tetap memegang keputusan.

```mermaid
flowchart TD
  a["Data cuaca, banjir, atau deteksi CCTV berubah"] --> b["Rencana yang berlaku dihitung ulang di bawah kondisi itu"]
  b --> c{"Ada order terancam telat?"}
  c -- "Tidak" --> z(["Tidak ada usulan"])
  c -- "Ya" --> d["Cari perbaikan minimal: pindahkan order dari kendaraan yang bermasalah"]
  d --> e{"Lebih sedikit order telat?"}
  e -- "Tidak" --> z
  e -- "Ya" --> f["Kartu Usulan rencana ulang: telat sebelum dan sesudah, selisih biaya, order dipindah, driver terdampak"]
  f --> g{"Keputusan dispatcher"}
  g -- "Abaikan" --> h["Tercatat di log, rencana lama tetap berlaku"]
  g -- "Setujui & kirim ke driver" --> i["Rencana baru berlaku dan tercatat di log"]
  i --> j["Pesan chat dan banner ke driver yang armadanya berubah"]
  j -.-> k(["Driver menekan Terima rencana baru"])
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Menunggu, atau memicu lewat demo (Pelacakan Armada, tab Cuaca & banjir, atau CCTV AI mode demo) | Dalam sekitar satu detik kartu merah *Usulan rencana ulang: N order terancam telat* muncul di Pusat Keputusan dan LAKA |
| 2 | Membaca kartu | Kondisi jalan penyebab, order terlambat (misalnya 3 → 0), biaya total sebelum dan sesudah, jumlah order dipindah, kendaraan terdampak |
| 3 | **Setujui & kirim ke driver** | Rencana baru berlaku dan dianggap disetujui; Pelacakan Armada dan Rencana ikut berganti; tiap driver terdampak mendapat pesan dan banner (lihat [03-driver.md](03-driver.md) alur F) |
| 4 | **Abaikan** | Usulan disembunyikan; rencana lama tetap berlaku |

Penting:

- Rencana lama **berlaku sampai Anda menyetujui**. Usulan hanya berasal dari prediksi dan bukan keputusan.
- Order yang dipindah ke vendor hanya berubah di rencana; pemesanan ke vendor tetap dilakukan manusia.
- Bila skenario diganti, kendaraan ditandai rusak, atau data order berubah, rencana hasil usulan dibatalkan dan kembali ke rencana skenario.
- Cuaca nyata diperbarui tiap 5 menit dan pindai CCTV otomatis tiap 10 menit, jadi "realtime" berarti sebesar itu. Mode demo langsung berlaku.

---

## I. Bertanya dan mengelola dokumen lewat LAKA

**Tujuan:** mendapat jawaban cepat dari data konsol dan dokumen perusahaan, dengan sumber yang bisa dicek.

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Membuka tab **LAKA** | Aliran percakapan dengan kartu keputusan yang sama seperti Pusat Keputusan |
| 2 | Bertanya, misalnya "siapa manajer operasi?" atau "kenapa order ORD-3115 berisiko?" | Jawaban singkat dengan kutipan bernomor `[n]` dari dokumen perusahaan **yang sedang aktif** (perusahaan A dan B punya dokumen berbeda) dan dari data langsung konsol |
| 3 | Menekan tombol aksi pada jawaban | Hanya aksi daftar putih: membuka alur tarif vendor atau berpindah halaman |
| 4 | Membuka **Dokumen** | Mengunggah atau menghapus dokumen (md, txt, csv, json, html) untuk perusahaan aktif |
| 5 | Meminta tarif terbaru dari kartu *Tarif vendor usang* | Agen menyusun draf pesan ke vendor; **manusia** yang mengirim. Balasan vendor yang disimulasikan diberi label; tarif baru baru dipakai setelah dispatcher menyetujui |

Angka dalam jawaban dicek terhadap data konsol dan kutipan; yang tidak cocok ditandai belum terverifikasi. LAKA tidak menawar harga, tidak memesan kendaraan, dan tidak mengubah rencana (lihat [06](06-tujuan-dan-peran-agen.md)).

---

## J. Mode bayangan: usulan Lacakin vs keputusan nyata

**Tujuan:** membuktikan selisih biaya tanpa mengambil risiko operasional. Lacakin memberi usulan, dispatcher tetap bekerja seperti biasa, lalu keduanya dibandingkan.

| # | Layar | Aksi | Respons sistem |
|---|---|---|---|
| 1 | Mode Bayangan | **Nyalakan mode bayangan** | Penanda "Bayangan" di judul halaman. Persetujuan rencana dan rencana ulang hanya dicatat; **tidak ada tugas atau pesan yang sampai ke driver** |
| 2 | Mode Bayangan | **Unduh template**, isi kolom `pelaksana` (kode kendaraan, kode vendor, atau nama vendor), lalu **Unggah keputusan nyata** | Baris divalidasi: order tidak dikenal, duplikat, atau pelaksana tak dikenal ditolak dan ditampilkan; order tanpa pelaksana dilewati. **Isi contoh simulasi** memakai rencana manual sebagai pengganti (berlabel SIMULASI) |
| 3 | Mode Bayangan | Membaca perbandingan | Biaya total, order terlambat, order ke vendor, jarak kosong, dan pelanggaran constraint untuk keputusan nyata vs usulan, plus daftar order yang berbeda |
| 4 | Mode Bayangan | **Unduh CSV** | `bayangan-YYYY-MM-DD.csv`: per order, pelaksana nyata dan usulan, biaya, status |

Penting:

- Kedua alokasi dihitung dengan model biaya dan tarif yang sama di konsol, jadi perbandingannya adil tetapi tetap **perkiraan model, bukan tagihan**. Bukti penghematan akhir butuh biaya aktual dari pelanggan selama pilot.
- Hanya order yang punya keputusan nyata yang dibandingkan; jumlahnya tertera di judul tabel.
- Mematikan mode bayangan mengembalikan persetujuan seperti biasa (diteruskan ke driver).

---

## K. Buku tarif vendor

Halaman **Armada & Vendor**, panel *Buku tarif vendor*. Setiap tarif yang masuk (balasan vendor yang disetujui di LAKA, input **Catat tarif**, atau impor CSV vendor) disimpan sebagai catatan bertanggal dengan sumbernya.

| Hal | Perilaku |
|---|---|
| Harga acuan | Karena kartu tarif datar, tarif dibandingkan lewat biaya satu perjalanan standar 30 km dengan muatan 1.000 kg |
| Peringatan | Bila harga acuan baru lebih dari ambang (bawaan 15%, bisa diubah) di atas median riwayat vendor itu: "tarif lebih tinggi dari biasanya", di kartu persetujuan LAKA, di panel buku tarif, dan di daftar alokasi Pusat Keputusan |
| Riwayat kurang | Di bawah 3 catatan sebelumnya: "riwayat belum cukup", tanpa peringatan |
| Demo | Riwayat awal adalah contoh berlabel SIMULASI; riwayat tiap perusahaan terpisah |

## L. Laporan penghematan

Halaman **Laporan & Validasi**, bagian *Laporan penghematan*. Setiap persetujuan rencana mencatat rekomendasi per order; unggahan keputusan nyata di Mode Bayangan menambahkan patokannya.

- Penghematan = biaya patokan dikurangi biaya rekomendasi, **hanya untuk order yang punya keduanya**. Order tanpa patokan tidak dihitung dan jumlahnya ditampilkan.
- Tampilan mingguan (mulai Senin) dan bulanan: order dibandingkan, selisih biaya, tanpa patokan, dan persentase rekomendasi yang disetujui. Klik satu periode untuk melihat order, skenario asal, kedua keputusan, dan selisihnya.
- **Unduh CSV** memuat semua catatan. Banner "Data simulasi" tampil bila datanya simulasi; angka itu bukan klaim penghematan nyata.
- *Buat riwayat contoh 4 minggu (simulasi)* mengisi riwayat contoh untuk demo.

## M. Skor keandalan vendor

Halaman **Armada & Vendor**, panel *Skor keandalan vendor*; ringkasannya juga tampil di daftar alokasi Pusat Keputusan ("skor 56, terlemah: kecepatan membalas tarif").

| Hal | Perilaku |
|---|---|
| Komponen | Ketepatan waktu (bobot bawaan 50%), kecepatan membalas permintaan tarif (30%), kestabilan tarif dari Buku tarif (20%). Bobot bisa diubah di panel; skor dan rencana dihitung ulang |
| Syarat tampil | Minimal 5 pengiriman tercatat. Di bawah itu tampil "data belum cukup" dan penalti tidak diterapkan |
| Rumus | Tombol *Bagaimana skor ini dihitung* menampilkan rumus lengkap |
| Dipakai solver | Skenario **Seimbang** dan **Emisi & SLA ketat**: penalti = biaya tarif vendor × (100 − skor) ÷ 100 × bobot skenario (0,5 dan 1). Skenario **Biaya terendah** tidak berubah. Penalti hanya memengaruhi pilihan; biaya yang dilaporkan tetap tarif sebenarnya |
| Penjelasan | Panel *Mengapa rencana ini* menyebut penalti yang aktif dan skor tiap vendor |
| Demo | Catatan pengiriman dan permintaan tarif adalah simulasi; vendor ke-3 sengaja punya sedikit pengiriman agar "data belum cukup" terlihat. Belum ada saluran masuk untuk data pengiriman nyata |

## N. Margin per order

Kolom **Margin** di daftar alokasi Pusat Keputusan, ringkasan *Margin negatif* di baris atas, satu baris *Margin* di kartu "Rencana alokasi harian", dan panel *Margin per order dan asumsi biaya* di halaman **Armada & Vendor**.

| Hal | Perilaku |
|---|---|
| Rumus | Margin = tarif klien − biaya. Persen terhadap tarif klien. Dihitung kode, bukan model bahasa |
| Tarif klien | Kolom opsional `tarif_klien` di CSV order (format `1250000`, `1.250.000`, atau `Rp 1250000`), atau diketik langsung di kolom Margin. **Kosong = "tarif klien belum diisi"**: tidak ditebak, tidak ikut jumlah margin |
| Biaya armada sendiri | Liter solar × harga solar + km × tol dan perawatan + jam × sopir + biaya tetap per hari (penyusutan, gaji, asuransi per tipe). Km sudah memuat pulang kosong ke hub; porsinya tampil di panel. Biaya rute dibagi ke order menurut kg |
| Biaya vendor | Tarif vendor terpilih untuk order itu (tanpa penalti keandalan) |
| Asumsi | Bisa diubah di panel; angka bawaan sama dengan solver, jadi hasil awal identik. Mengubahnya hanya mengubah hitungan margin, **bukan** alokasi |
| Margin negatif | Ditandai merah (▼ dan teks "negatif") di daftar, di ringkasan, dan di kartu rekomendasi |
| Demo | Tombol *Isi tarif klien contoh (simulasi)* mengisi tarif tetap per order, sebagian sengaja di bawah biaya. Ekspor rencana (CSV) memuat `tarif_klien_rp` dan `margin_rp` |

## O. Lalu lintas langsung (API resmi)

Tab **Cuaca & lalu lintas** di panel kiri Pelacakan Armada. Menggantikan gagasan scraping kemacetan peta: Lacakin memakai API lalu lintas resmi (TomTom Traffic Flow), dipanggil dari server dengan kunci rahasia.

| Hal | Perilaku |
|---|---|
| Aktivasi | Isi `TRAFFIC_API_KEY` di file `.env` lalu jalankan ulang server. Tanpa kunci, panel menulis "Belum aktif" dan **tidak ada angka dikarang**; prediksi memakai cuaca dan CCTV seperti sebelumnya |
| Titik | Hub dan zona tujuan (titik yang sama dengan cuaca). Diperbarui tiap 15 menit; server menyimpan hasil 10 menit untuk menghemat kuota |
| Tingkat | Rasio kecepatan sekarang ÷ kecepatan lancar: ≥ 0,75 lancar, 0,5–0,75 padat, 0,25–0,5 macet, < 0,25 macet parah; ruas tertutup ditandai terpisah. Data berkeyakinan di bawah 0,6 dibuang |
| Dampak ke rencana | Hanya **macet, macet parah, dan jalan tertutup** memperlambat prediksi dan memicu usulan rencana ulang. Faktor = kecepatan sekarang ÷ kecepatan dasar solver (28 km/jam), dibatasi 0,3–1. "Padat" hanya informasi, agar tidak menghitung ganda |
| Peran CCTV | Tetap dipakai sebagai bukti visual dan penjelas penyebab. Bila keduanya melaporkan masalah di satu titik, faktor terburuk yang dipakai |
| Batas | Faktor di atas asumsi tim, belum dikalibrasi. Satu titik mewakili jalan dalam radius 3 km. Belum diuji terhadap API langsung karena kunci belum diisi; yang diuji adalah penguraian respons, klasifikasi, dan integrasi ke prediksi |
