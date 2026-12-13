# 1. Masuk dan keluar

**Pelaku:** semua peran. **Hasil:** pengguna diarahkan ke halaman sesuai perannya.

```mermaid
flowchart TD
  a(["Buka Lacakin"]) --> b["Layar login: kolom nama pengguna dan kata sandi"]
  b --> e["Ketik nama pengguna dan kata sandi dari dispatcher atau admin"]
  e --> f["Tekan Masuk"]
  f --> g{"Cocok?"}
  g -- "Tidak" --> h["Pesan merah: nama pengguna atau kata sandi salah"] --> b
  g -- "5 kali salah dalam 15 menit" --> x["Dikunci sementara"] --> b
  g -- "Ya" --> i{"Peran akun"}
  i -- "dispatcher" --> j["Konsol dispatcher, tab Pusat Keputusan"]
  i -- "cs" --> k["Tiket Laporan"]
  i -- "driver" --> l["Tugas Saya (kendaraan dari akun)"]
  j --> m["Keluar: tombol di sidebar kiri bawah"]
  k --> m
  l --> m
  m --> n(["Kembali ke layar login"])
```

## Langkah

| # | Layar | Aksi pengguna | Respons sistem |
|---|---|---|---|
| 1 | Login | Mengisi nama pengguna dan kata sandi | Tidak ada daftar akun di layar login |
| 2 | Login | Menekan **Masuk** | Akun cocok: masuk sesuai peran. Tidak cocok: pesan galat, kolom tetap terisi |
| 3 | Setelah masuk | Memakai aplikasi | Sesi disimpan server (cookie httpOnly): berakhir setelah 12 jam tanpa aktivitas, paling lama 7 hari. Satu browser memegang satu akun |
| 4 | Sidebar kiri bawah | Menekan **Keluar** | Sesi dihapus, kembali ke login. Driver yang sedang berbagi lokasi berhenti berbagi |

## Catatan

- **Asal akun.** Dispatcher dibuat admin lewat CLI (`npm run admin -- user add ...`). Driver dan Customer Service dibuat dispatcher di *Pengemudi* → *Kelola akun driver & CS*; kata sandi tampil sekali. Untuk percobaan, `npm run admin -- seed-demo` membuat akun contoh di kedua perusahaan (lihat [README](README.md)).
- **Perusahaan ditentukan oleh akun.** Semua data, dokumen LAKA, dan peta mengikuti perusahaan akun yang masuk.
- **Satu browser, satu akun.** Untuk memperagakan dispatcher dan driver bersamaan, pakai dua browser, jendela penyamaran, atau perangkat berbeda (mis. ponsel untuk driver).
- Akun yang dinonaktifkan dispatcher langsung keluar dari semua perangkatnya.
- Layar login di ponsel menampilkan pita merek di atas dan form di bawahnya.
