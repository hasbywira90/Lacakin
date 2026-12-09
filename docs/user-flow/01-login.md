# 1. Masuk dan keluar

**Pelaku:** semua peran. **Hasil:** pengguna diarahkan ke halaman sesuai perannya.

```mermaid
flowchart TD
  a(["Buka Lacakin"]) --> b["Layar login: kolom nama pengguna dan PIN"]
  b --> c{"Ingin pakai akun demo?"}
  c -- "Ya" --> d["Buka daftar Akun demo, klik satu akun, kolom terisi"]
  c -- "Tidak" --> e["Ketik nama pengguna dan PIN"]
  d --> f["Tekan Masuk"]
  e --> f
  f --> g{"Akun dan PIN cocok?"}
  g -- "Tidak" --> h["Pesan merah: Nama pengguna atau PIN salah"] --> b
  g -- "Ya" --> i{"Peran"}
  i -- "dispatcher" --> j["Konsol dispatcher, tab Pusat Keputusan"]
  i -- "cs" --> k["Tiket Laporan"]
  i -- "driver" --> l["Tugas Saya"]
  j --> m["Keluar: tombol di sidebar kiri bawah"]
  k --> m
  l --> m
  m --> n(["Kembali ke layar login"])
```

## Langkah

| # | Layar | Aksi pengguna | Respons sistem |
|---|---|---|---|
| 1 | Login | Mengisi nama pengguna dan PIN, atau klik akun pada daftar *Akun demo* | Kolom terisi otomatis bila akun demo dipilih |
| 2 | Login | Menekan **Masuk** | Akun cocok: masuk sesuai peran. Tidak cocok: pesan galat, kolom tetap terisi |
| 3 | Setelah masuk | Memakai aplikasi | Sesi berlaku **per tab**; menutup tab mengakhiri sesi |
| 4 | Sidebar kiri bawah | Menekan **Keluar** | Sesi dihapus, kembali ke login. Driver yang sedang berbagi lokasi berhenti berbagi |

## Catatan

- Akun demo dan PIN tertera di layar login, dikelompokkan per perusahaan (A dan B). Ini **bukan autentikasi yang aman**.
- **Perusahaan ditentukan oleh akun.** Masuk dengan akun perusahaan lain memuat ulang halaman; seluruh data, dokumen LAKA, peta, dan penyimpanan lokal ikut berganti. Satu tab memegang satu perusahaan, jadi dispatcher A dan B bisa dibuka berdampingan di tab berbeda.
- Satu tab untuk satu peran. Untuk memperagakan alur lengkap, buka tiga tab (lihat [README](README.md)).
- Layar login di ponsel menampilkan pita merek di atas dan form di bawahnya.
