# Lacakin: User Flow

Dokumentasi alur pengguna untuk prototipe **Lacakin** (konsol keputusan armada 3PL).
Isinya menjelaskan apa yang dilakukan setiap peran, layar mana yang dibuka, dan bagaimana peran-peran itu saling terhubung.

> **Status:** prototipe dengan data simulasi. Alur di sini mengikuti apa yang **sudah dibangun**, bukan rencana.
> Dispatcher, driver, dan Customer Service bertukar data lewat server, jadi bisa memakai perangkat berbeda. Satu browser hanya bisa memegang satu akun.
> Mulai dari [06-tujuan-dan-peran-agen.md](06-tujuan-dan-peran-agen.md) bila Anda baru mengenal proyek ini: tujuan, siapa mengerjakan apa (manusia, kode, atau model bahasa), dan batas agen.

## Cara membaca

| Cara | Langkah |
|---|---|
| **Lihat di browser** | Buka [index.html](index.html). Diagram tampil langsung (butuh internet untuk memuat pustaka diagram). |
| **Baca file Markdown** | Diagram memakai Mermaid. Tampil otomatis di GitHub, atau di VS Code dengan ekstensi *Markdown Preview Mermaid Support*. |

## Daftar dokumen

| # | Dokumen | Isi |
|---|---|---|
| 0 | [00-peta-alur.md](00-peta-alur.md) | Peta besar: peran, layar tiap peran, dan alur lintas peran dari awal hari sampai laporan ditutup |
| 1 | [01-login.md](01-login.md) | Masuk dan keluar, asal akun |
| 2 | [02-dispatcher.md](02-dispatcher.md) | Lima belas alur dispatcher: data, rencana, persetujuan, pelacakan (cuaca dan CCTV AI), CCTV hub, pengemudi, kendaraan rusak, laporan akhir hari, rencana ulang, LAKA |
| 3 | [03-driver.md](03-driver.md) | Alur driver di halaman Tugas Saya: tugas, berbagi lokasi, pindai, pesan, laporan, menerima rencana baru |
| 4 | [04-customer-service.md](04-customer-service.md) | Siklus hidup tiket laporan driver |
| 5 | [05-kasus-khusus.md](05-kasus-khusus.md) | Kesalahan dan kondisi tak biasa, serta respons sistem |
| 6 | [06-tujuan-dan-peran-agen.md](06-tujuan-dan-peran-agen.md) | Tujuan proyek, peran tiap agen dan solver, batas agen, data nyata vs simulasi, arsitektur, dua perusahaan demo |

## Peran dan akun contoh

Semua akun ada di server (kata sandi ter-hash). `npm run admin -- seed-demo` membuat akun contoh untuk **dua perusahaan demo**; kata sandinya acak dan tampil sekali di terminal (atau atur `SEED_PASSWORD`). Perusahaan ditentukan oleh akun yang dipakai masuk, dan data keduanya terpisah (lihat [06](06-tujuan-dan-peran-agen.md)).

| Peran | Perusahaan A (Jabodetabek) | Perusahaan B (Bandung Raya) | Halaman setelah masuk |
|---|---|---|---|
| Dispatcher | `dispatcher` | `dispatcher-b` | Konsol dispatcher |
| Customer Service | `cs` | `cs-b` | Tiket Laporan |
| Driver | `budi` (GO-CDE-01), `siti`, `agus`, `dewi`, `rizky`, `hendra` | `asep` (PKM-CDE-01), `ujang`, `neng`, `dede`, `yayat`, `iis`, `cecep` | Tugas Saya |

Di luar contoh, dispatcher membuat akun driver dan CS sendiri di *Pengemudi* → *Kelola akun driver & CS*.

## Cara mencoba alur lengkap (3 browser atau perangkat)

1. **Browser 1**, login `dispatcher`. Buka *Rencana & Skenario* lalu **Setujui rencana**.
2. **Browser 2** (mis. jendela penyamaran atau ponsel), login `budi`. Tugas muncul. Tekan *Pindai ambil muatan*, lalu *Mulai tugas*, lalu *Pakai simulasi rute*.
3. Kembali ke **Browser 1**, buka *Pengemudi* atau *Pelacakan Armada*: Budi tampil aktif dan bergerak.
4. Di **Browser 2**, kirim *Laporkan masalah*. Buka **Browser 3**, login `cs`: tiket masuk dan bisa dibalas.
5. **Rencana ulang:** di Browser 1 buka *Pelacakan Armada*, tab *Cuaca & banjir*, tekan **Coba demo hujan & banjir**. Kartu *Usulan rencana ulang* muncul di Pusat Keputusan dan LAKA. Setujui, lalu lihat banner *Rencana diperbarui* di Tugas Saya milik driver yang terdampak (alur H di [02](02-dispatcher.md), alur F di [03](03-driver.md)).

## Legenda diagram

| Bentuk | Arti |
|---|---|
| Persegi panjang | Langkah atau layar |
| Belah ketupat | Keputusan atau kondisi |
| Stadion (ujung membulat) | Awal atau akhir alur |
| Garis putus-putus | Efek ke peran lain (data berpindah lewat server) |
