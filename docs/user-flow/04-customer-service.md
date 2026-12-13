# 4. Alur Customer Service

**Akun:** peran Customer Service (contoh `seed-demo`: `cs`). **Halaman:** Tiket Laporan. Dispatcher juga bisa membukanya lewat tab **Layanan Pelanggan** di konsolnya (dengan tombol tambahan *Lihat di Pelacakan*).

**Tujuan:** semua laporan driver diarahkan ke sini, ditinjau, dibalas, dan ditutup. Laporan **tidak** masuk ke kotak masuk dispatcher. Dispatcher hanya mendapat pengingat bila ada tiket berprioritas tinggi yang masih terbuka.

## Siklus hidup tiket

```mermaid
stateDiagram-v2
  [*] --> Baru: Driver mengirim laporan
  Baru --> Diproses: Customer Service membalas, atau menekan Tandai diproses
  Diproses --> Selesai: Tandai selesai (pesan penutup otomatis)
  Baru --> Selesai: Tandai selesai
  Selesai --> Diproses: Buka kembali
```

| Status | Arti | Warna |
|---|---|---|
| Baru | Belum ditangani | Merah |
| Diproses | Sudah dibalas atau sedang ditangani | Kuning |
| Selesai | Ditutup | Hijau |

## Alur kerja

```mermaid
flowchart TD
  a(["Login sebagai cs"]) --> b["Tiket Laporan: ringkasan dan daftar tiket"]
  b --> c["Saring: Terbuka, Baru, Diproses, Selesai, Semua, prioritas, atau cari"]
  c --> d["Pilih tiket"]
  d --> e["Detail: kategori, driver, kendaraan, stop dan order, prioritas, percakapan"]
  e --> f{"Perlu mengubah prioritas?"}
  f -- "Ya" --> g["Ubah prioritas"] --> h
  f -- "Tidak" --> h["Balas driver di percakapan"]
  h --> i["Status otomatis Diproses, waktu respons pertama dicatat"]
  i --> j{"Masalah teratasi?"}
  j -- "Belum" --> h
  j -- "Sudah" --> k["Tandai selesai"]
  k --> l(["Driver melihat status Selesai"])
  l --> m{"Masalah muncul lagi?"}
  m -- "Ya" --> n["Buka kembali"] --> h
```

| # | Aksi | Respons sistem |
|---|---|---|
| 1 | Membuka *Tiket Laporan* | Empat ringkasan: Baru, Diproses, Selesai, dan rata-rata respons pertama (menit) |
| 2 | Menyaring dan mencari tiket | Daftar diurutkan: belum selesai dulu, lalu prioritas tinggi ke rendah, lalu terbaru |
| 3 | Memilih tiket | Detail dan percakapan; pesan pertama adalah laporan driver |
| 4 | Mengirim balasan | Tiket baru otomatis menjadi *Diproses* dan waktu respons pertama dicatat; balasan langsung terlihat di halaman driver |
| 5 | Mengubah prioritas | Urutan daftar menyesuaikan |
| 6 | **Tandai selesai** | Pesan penutup otomatis ditambahkan; kolom balasan dinonaktifkan |
| 7 | **Buka kembali** | Tiket kembali *Diproses* dan bisa dibalas |

## Prioritas

Prioritas terisi otomatis dari kategori (misalnya *Kendaraan mogok* dan *Kecelakaan* = tinggi) dan menjadi tinggi bila driver menandai **mendesak**. Customer Service bisa mengubahnya.

## Efek ke peran lain

| Peran | Yang terlihat |
|---|---|
| Driver | Status tiket (Menunggu, Diproses, Selesai) dan semua balasan di kartu *Laporan saya* |
| Dispatcher | Lencana merah jumlah tiket terbuka di tab *Layanan Pelanggan*; kartu pengingat di *Pusat Keputusan* bila ada prioritas tinggi yang terbuka |

## Belum ada

Lampiran foto, penugasan tiket ke petugas tertentu, dan notifikasi di luar aplikasi.
