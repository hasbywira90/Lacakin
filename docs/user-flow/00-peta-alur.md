# 0. Peta alur

## Peran dan layarnya

```mermaid
flowchart LR
  start(["Buka Lacakin"]) --> login["Layar login"]
  login --> valid{"Nama pengguna dan kata sandi benar?"}
  valid -- "Tidak" --> login
  valid -- "Ya" --> role{"Peran akun"}

  role -- "Dispatcher" --> D["Konsol dispatcher"]
  role -- "Customer Service" --> C["Tiket Laporan"]
  role -- "Driver" --> V["Tugas Saya"]

  D --> D1["Pusat Keputusan"]
  D --> D0["LAKA (asisten dan kotak masuk)"]
  D --> D2["Rencana & Skenario"]
  D --> D3["Pelacakan Armada"]
  D --> D4["Pengemudi"]
  D --> D5["Data & Validasi"]
  D --> D6["Armada & Vendor"]
  D --> D9["Mode Bayangan"]
  D --> D7["Layanan Pelanggan"]
  D --> D8["Laporan & Validasi"]

  V --> V1["Daftar stop dan peta rute"]
  V --> V2["Kontrol tugas dan pindai status"]
  V --> V3["Pesan dari dispatcher"]
  V --> V5["Banner rencana diperbarui"]
  V --> V4["Laporkan masalah dan riwayat tiket"]

  C --> C1["Daftar tiket dan filter"]
  C --> C2["Detail tiket dan percakapan"]
```

| Peran | Tujuan utama | Dokumen |
|---|---|---|
| **Dispatcher** | Memutuskan armada sendiri atau vendor, menyetujui rencana, memantau pelaksanaan | [02-dispatcher.md](02-dispatcher.md) |
| **Driver** | Menjalankan tugas, berbagi lokasi, memindai status, melapor masalah | [03-driver.md](03-driver.md) |
| **Customer Service** | Menangani semua laporan driver | [04-customer-service.md](04-customer-service.md) |

Untuk tujuan proyek dan pembagian kerja antara manusia, kode, dan model bahasa, lihat [06-tujuan-dan-peran-agen.md](06-tujuan-dan-peran-agen.md).

## Alur lintas peran dari awal hari

Garis antar-peran berjalan lewat server: perubahan disimpan di PostgreSQL dan dikirim langsung ke layar peran lain (Server-Sent Events). Setiap peran boleh memakai perangkat sendiri.

```mermaid
sequenceDiagram
  autonumber
  actor Dsp as Dispatcher
  participant Sys as Lacakin (solver)
  actor Drv as Driver
  actor CS as Customer Service

  Dsp->>Sys: Unggah CSV order atau pakai data contoh
  Sys-->>Dsp: Hasil validasi per baris
  Sys->>Sys: Hitung alokasi armada sendiri vs vendor
  Dsp->>Sys: Pilih skenario, tinjau peta dan penjelasan
  Dsp->>Sys: Setujui rencana
  Sys-->>Drv: Rencana dipublikasikan, tugas muncul di Tugas Saya

  opt Cuaca, banjir, atau CCTV memperlambat jalan
    Sys->>Sys: Hitung ulang rencana yang berlaku di bawah kondisi baru
    Sys-->>Dsp: Kartu usulan rencana ulang (LAKA dan Pusat Keputusan)
    Dsp->>Sys: Setujui atau abaikan
    Sys-->>Drv: Hanya driver terdampak: banner dan pesan rencana baru
    Drv->>Sys: Terima rencana baru
  end

  Drv->>Sys: Pindai ambil muatan
  Drv->>Sys: Mulai tugas, izinkan berbagi lokasi (GPS atau simulasi)
  Sys-->>Dsp: Driver tampil Aktif, posisi bergerak di peta

  loop Setiap stop
    Drv->>Sys: Tiba di stop
    Drv->>Sys: Selesai bongkar
    Sys-->>Dsp: Pindaian terakhir dan perkiraan tiba diperbarui
  end

  Dsp->>Drv: Kirim pesan atau balasan cepat
  Drv-->>Dsp: Balas pesan

  Drv->>Sys: Laporkan masalah (kategori, stop, keterangan)
  Sys-->>CS: Tiket baru masuk, prioritas otomatis
  Sys-->>Dsp: Pengingat bila prioritas tinggi
  CS->>Drv: Balas di tiket (status menjadi Diproses)
  CS->>Sys: Tandai selesai
  Sys-->>Drv: Status tiket Selesai

  Drv->>Sys: Tiba di hub, akhiri tugas
  Sys-->>Dsp: Driver Tidak aktif, rute selesai
  Sys-->>Dsp: Penutup hari: untung/rugi, usulan awal besok, ekspor CSV
```

## Peta layar dispatcher

| Tab | Fungsi singkat |
|---|---|
| Pusat Keputusan | Ringkasan, daftar alokasi, kotak masuk keputusan, log, ekspor rencana |
| LAKA | Asisten chat: bertanya soal data konsol dan dokumen perusahaan, kotak masuk keputusan, kelola dokumen |
| Rencana & Skenario | Bandingkan skenario, atur bobot, lihat rute per kendaraan, setujui rencana |
| Pelacakan Armada | Peta penuh layar dengan panel bertab (Perjalanan, Jenis di peta, Cuaca & banjir, CCTV AI, Hub & CCTV), timeline, detail kendaraan |
| Pengemudi | Status tiap driver, pratinjau aplikasi driver, jalur pesan |
| Data & Validasi | Impor CSV order, armada, dan vendor; validasi; umur tarif |
| Armada & Vendor | Utilisasi armada, tandai rusak, kartu tarif vendor |
| Mode Bayangan | Usulan Lacakin dibandingkan dengan keputusan nyata dispatcher tanpa mengirim apa pun ke driver |
| Layanan Pelanggan | Tiket laporan driver |
| Laporan & Validasi | Kesimpulan akhir hari (untung/rugi, usulan besok, ekspor CSV) dan selisih terhadap rencana manual, dan jejak keputusan (siapa, apa, alasan; ekspor CSV) |
