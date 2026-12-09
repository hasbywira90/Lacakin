# 3. Alur Driver

**Akun contoh:** `budi` / `2411` (GO-CDE-01, perusahaan A) atau `asep` / `1357` (PKM-CDE-01, perusahaan B). **Halaman:** Tugas Saya. **Tujuan:** menjalankan tugas hari ini, berbagi lokasi ke dispatcher, memindai status, membaca pesan, dan melaporkan masalah.

Satu driver terhubung ke satu armada sendiri. Truk vendor tidak punya akun driver.

| Alur | Nama |
|---|---|
| A | Menunggu dan memulai tugas |
| B | Menjalankan stop (mode GPS atau mode simulasi) |
| C | Pindai status |
| D | Membaca dan membalas pesan dispatcher |
| E | Melaporkan masalah |
| F | Menerima rencana baru dari dispatcher |

---

## A. Menunggu dan memulai tugas

```mermaid
flowchart TD
  a(["Login sebagai driver"]) --> b["Halaman Tugas Saya"]
  b --> c{"Kendaraan dipakai di rencana?"}
  c -- "Tidak" --> d["Banner: Belum ada tugas"]
  c -- "Ya" --> e{"Dispatcher sudah menyetujui rencana?"}
  e -- "Belum" --> f["Banner: Menunggu persetujuan dispatcher, tombol mulai belum aktif"]
  f -.-> e
  e -- "Sudah" --> g["Daftar stop, peta rute, dan tombol aktif"]
  g --> h["Pindai ambil muatan di hub (opsional)"]
  h --> i["Mulai tugas"]
  g --> i
  i --> j["Dialog: Bagikan lokasi ke dispatcher?"]
  j --> k{"Pilihan"}
  k -- "Izinkan GPS ponsel" --> l["Mode GPS: lokasi sungguhan dari browser"]
  k -- "Pakai simulasi rute" --> m["Mode simulasi: digerakkan sepanjang rute rencana"]
  k -- "Tutup dialog" --> g
  l --> n(["Tugas berjalan, status Online"])
  m --> n
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Login sebagai driver | Tiga ringkasan: status tugas, stop selesai, lokasi dibagikan |
| 2 | Membaca daftar stop | Tiap stop: tujuan, order, klien, muatan, jam rencana tiba, batas klien |
| 3 | Menekan **Pindai ambil muatan di hub** | Pindaian *Ambil muatan* tercatat |
| 4 | Menekan **Mulai tugas** | Dialog persetujuan berbagi lokasi |
| 5 | Memilih GPS atau simulasi | Tugas dimulai, pindaian *Berangkat* tercatat otomatis, header menjadi **Online** |

Lokasi **hanya dibagikan selama tugas aktif** dan berhenti saat tugas diakhiri atau driver keluar.

---

## B. Menjalankan stop

Fase tugas yang dilalui driver:

```mermaid
stateDiagram-v2
  [*] --> BelumMulai
  BelumMulai --> MenujuStop: Mulai tugas
  MenujuStop --> Bongkar: Tiba di stop
  Bongkar --> MenujuStop: Selesai bongkar (masih ada stop)
  Bongkar --> KembaliKeHub: Selesai bongkar (stop terakhir)
  KembaliKeHub --> Selesai: Tiba di hub
  Selesai --> BelumMulai: Akhiri tugas
  MenujuStop --> BelumMulai: Akhiri dan berhenti berbagi lokasi
  Bongkar --> BelumMulai: Akhiri dan berhenti berbagi lokasi
```

| Mode | Cara berjalan |
|---|---|
| **GPS ponsel** | Driver menekan sendiri: **Tiba di stop N**, lalu **Selesai bongkar**, diulang tiap stop, lalu **Tiba di hub, akhiri tugas**. Lokasi dikirim tiap kali GPS memberi titik baru, plus detak tiap 5 detik agar tetap terlihat online saat diam |
| **Simulasi rute** | Berjalan otomatis sepanjang rute rencana dengan kecepatan yang bisa dipilih (1, 5, atau 15 menit per detik). Fase dan stop berganti sendiri; tugas selesai otomatis di hub |

Di peta rute halaman ini, driver melihat rute, nomor stop, dan posisinya sendiri.

---

## C. Pindai status

Kartu **Kontrol tugas** memuat daftar *Pindai status*, urutan langkah di lapangan. Langkah yang sedang menunggu ditandai biru, yang selesai hijau.

| Langkah | Kapan tercatat |
|---|---|
| Ambil muatan | Driver menekan *Pindai ambil muatan di hub* |
| Berangkat | Otomatis saat tugas dimulai |
| Tiba di stop N | Saat tiba di stop (tombol atau simulasi) |
| Selesai bongkar stop N | Saat bongkar selesai |
| Tiba di hub | Saat kembali ke hub |

Pindaian terlihat oleh dispatcher di kolom **Pindaian terakhir** pada tab Pengemudi dan menaikkan hitungan "sudah memindai".

---

## D. Membaca dan membalas pesan dispatcher

```mermaid
flowchart LR
  a["Dispatcher mengirim pesan dari tab Pengemudi"] -.-> b["Kartu Pesan dari dispatcher: lencana N baru"]
  b --> c["Driver membaca"]
  c --> d["Driver mengetik balasan, Kirim"]
  d -.-> e["Balasan terlihat di tab Pesan pratinjau milik dispatcher"]
```

Satu percakapan per driver. Lencana *N baru* menghitung pesan dispatcher setelah balasan terakhir driver.

---

## E. Melaporkan masalah

**Tujuan:** menyampaikan kendala di jalan. Laporan menjadi tiket yang ditangani Customer Service (lihat [04-customer-service.md](04-customer-service.md)).

```mermaid
flowchart TD
  a(["Kartu Laporkan masalah"]) --> b["Pilih kategori"]
  b --> c["Pilih stop terkait, bawaan: stop saat ini"]
  c --> d["Tulis keterangan"]
  d --> e{"Mendesak?"}
  e -- "Ya" --> f["Prioritas tinggi"]
  e -- "Tidak" --> g["Prioritas mengikuti kategori"]
  f --> h["Kirim ke Layanan Pelanggan"]
  g --> h
  h --> i["Banner: terkirim sebagai tiket TKT-xxxx"]
  i --> j["Muncul di kartu Laporan saya"]
  j --> k["Lihat status dan balasan Customer Service, tambah keterangan"]
  h -.-> cs(["Tiket baru masuk ke Customer Service"])
```

| Kategori | Prioritas otomatis |
|---|---|
| Macet parah | Rendah |
| Jalan tertutup | Sedang |
| Kendaraan mogok | Tinggi |
| Ban bocor | Sedang |
| Penerima tidak ada | Sedang |
| Muatan bermasalah | Sedang |
| Kecelakaan | Tinggi |
| Lainnya | Rendah |

Status tiket di sisi driver: **Menunggu** (belum dibalas), **Diproses**, **Selesai**. Pada tiket yang sudah selesai, kolom balasan driver dinonaktifkan.

---

## F. Menerima rencana baru dari dispatcher

**Tujuan:** driver tahu bahwa tugasnya berubah karena kondisi jalan, dan menerima perubahan itu dengan sadar. Hanya driver yang armadanya berubah yang menerima ini.

```mermaid
flowchart TD
  a["Dispatcher menyetujui rencana ulang"] -.-> b["Pesan chat: Rencana diperbarui (versi N)"]
  a -.-> c["Banner oranye di Tugas Saya"]
  c --> d["Baca: penyebab, order ditambahkan, order dialihkan"]
  d --> e["Tekan Terima rencana baru"]
  e --> f["Pindaian Menerima rencana baru tercatat, terlihat oleh dispatcher"]
  e --> g["Tugas diatur ulang, rute baru dimulai dari stop 1"]
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Membuka Tugas Saya setelah dispatcher menyetujui | Banner *Rencana diperbarui dispatcher* berisi jam, penyebab (hujan, banjir, kejadian CCTV), order yang **ditambahkan**, dan order yang **dialihkan** ke kendaraan atau vendor lain |
| 2 | Menekan **Terima rencana baru** | Banner hilang; daftar stop dan peta memakai rute baru; pindaian *Menerima rencana baru (versi N)* tercatat dan tampil di tab Pengemudi milik dispatcher |

Driver yang rutenya tidak berubah tidak melihat banner. Pada prototipe, menerima rencana baru mengatur ulang tugas ke stop 1 (penyederhanaan demo).
