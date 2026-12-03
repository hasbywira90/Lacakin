# 2. Alur Dispatcher

**Akun:** `dispatcher` / `0000`. **Tujuan:** memutuskan armada sendiri atau vendor untuk setiap order, menyetujui rencana, lalu memantau pelaksanaannya.

Ada tujuh alur. Alur A sampai C membentuk jalur utama harian.

| Alur | Nama | Layar |
|---|---|---|
| A | Menyiapkan data | Data & Validasi |
| B | Menyusun dan menyetujui rencana | Rencana & Skenario, Pusat Keputusan |
| C | Memantau pelaksanaan | Pelacakan Armada |
| D | Memantau CCTV di sekitar hub | Pelacakan Armada atau Rencana & Skenario |
| E | Memantau driver dan berkirim pesan | Pengemudi |
| F | Menangani kendaraan rusak | Armada & Vendor, Pusat Keputusan |
| G | Melihat hasil dan laporan | Laporan & Validasi, Layanan Pelanggan |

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

Kolom CSV wajib: `order_id, klien, asal_hub, tujuan, kg, batas_jam`.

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

**Penting:** bila rencana berubah setelah disetujui (data diubah, kendaraan ditandai rusak, skenario diganti), persetujuan dianggap hilang dan harus diulang.

### Kotak masuk Pusat Keputusan

Pusat Keputusan memuat kartu yang menunggu keputusan manusia.

| Kartu | Kapan muncul | Tindakan dispatcher |
|---|---|---|
| Rencana alokasi harian | Rencana belum disetujui | **Setujui rencana** atau **Tinjau skenario** |
| Kendaraan X rusak | Kendaraan ditandai rusak | **Terima rencana baru** atau **Tinjau di peta** |
| N order tidak layak | Ada order tanpa opsi yang memenuhi constraint | **Putuskan manual** (membuka Rencana) |
| Tarif vendor usang | Vendor dipakai dan tarifnya lebih dari 14 hari | **Tandai: perbarui tarif** (konfirmasi ke vendor dilakukan manusia) |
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

Kontrol peta di kanan: zoom, kembali ke utara, **3D** (peta miring dengan gedung), dan layer rute.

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
| 5 | Menekan **Buka Aplikasi Driver** | Halaman login terbuka di tab baru |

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
| Menilai hasil solver | **Laporan & Validasi** | Banner peringatan data simulasi, perbandingan solver vs manual (biaya, jarak kosong, utilisasi, emisi), rincian per komponen, hipotesis H1 sampai H5, aturan keputusan |
| Menangani laporan driver | **Layanan Pelanggan** | Tiket laporan driver, bisa dibalas dan ditutup (lihat [04-customer-service.md](04-customer-service.md)); lencana merah menunjukkan jumlah tiket terbuka |
| Memeriksa armada dan vendor | **Armada & Vendor** | Utilisasi muatan dan jam kerja tiap kendaraan, kartu tarif vendor, slot terpakai |

Angka selisih biaya adalah hasil asumsi pada data simulasi, **bukan klaim penghematan**. Target 5 sampai 10% adalah hipotesis yang harus diukur pada data nyata.
