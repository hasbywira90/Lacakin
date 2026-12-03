# Lacakin: User Flow

Dokumentasi alur pengguna untuk prototipe **Lacakin** (konsol keputusan armada 3PL).
Isinya menjelaskan apa yang dilakukan setiap peran, layar mana yang dibuka, dan bagaimana peran-peran itu saling terhubung.

> **Status:** prototipe dengan data simulasi. Alur di sini mengikuti apa yang **sudah dibangun**, bukan rencana.
> Dispatcher, driver, dan Customer Service bertukar data lewat penyimpanan browser, jadi **harus login di tab berbeda pada browser yang sama**.

## Cara membaca

| Cara | Langkah |
|---|---|
| **Lihat di browser** | Buka [index.html](index.html). Diagram tampil langsung (butuh internet untuk memuat pustaka diagram). |
| **Baca file Markdown** | Diagram memakai Mermaid. Tampil otomatis di GitHub, atau di VS Code dengan ekstensi *Markdown Preview Mermaid Support*. |

## Daftar dokumen

| # | Dokumen | Isi |
|---|---|---|
| 0 | [00-peta-alur.md](00-peta-alur.md) | Peta besar: peran, layar tiap peran, dan alur lintas peran dari awal hari sampai laporan ditutup |
| 1 | [01-login.md](01-login.md) | Masuk dan keluar, akun demo |
| 2 | [02-dispatcher.md](02-dispatcher.md) | Tujuh alur dispatcher: data, rencana, persetujuan, pelacakan, CCTV, pengemudi, kendaraan rusak |
| 3 | [03-driver.md](03-driver.md) | Alur driver di halaman Tugas Saya: tugas, berbagi lokasi, pindai, pesan, laporan |
| 4 | [04-customer-service.md](04-customer-service.md) | Siklus hidup tiket laporan driver |
| 5 | [05-kasus-khusus.md](05-kasus-khusus.md) | Kesalahan dan kondisi tak biasa, serta respons sistem |

## Peran dan akun demo

Akun hanya untuk demo (PIN tersimpan di kode, bukan autentikasi yang aman).

| Peran | Nama pengguna | PIN | Halaman setelah masuk |
|---|---|---|---|
| Dispatcher | `dispatcher` | `0000` | Konsol dengan 8 tab |
| Customer Service | `cs` | `5050` | Tiket Laporan |
| Driver, GO-CDE-01 | `budi` | `2411` | Tugas Saya |
| Driver, GO-CDE-02 | `siti` | `3592` | Tugas Saya |
| Driver, GO-CDD-01 | `agus` | `4803` | Tugas Saya |
| Driver, GO-CDD-02 | `dewi` | `5214` | Tugas Saya |
| Driver, GO-CDD-03 | `rizky` | `6325` | Tugas Saya |
| Driver, GO-FSO-01 | `hendra` | `7436` | Tugas Saya |

## Cara mencoba alur lengkap (3 tab)

1. **Tab 1**, login `dispatcher`. Buka *Rencana & Skenario* lalu **Setujui rencana**.
2. **Tab 2**, login `budi`. Tugas muncul. Tekan *Pindai ambil muatan*, lalu *Mulai tugas*, lalu *Pakai simulasi rute*.
3. Kembali ke **Tab 1**, buka *Pengemudi* atau *Pelacakan Armada*: Budi tampil aktif dan bergerak.
4. Di **Tab 2**, kirim *Laporkan masalah*. Buka **Tab 3**, login `cs`: tiket masuk dan bisa dibalas.

## Legenda diagram

| Bentuk | Arti |
|---|---|
| Persegi panjang | Langkah atau layar |
| Belah ketupat | Keputusan atau kondisi |
| Stadion (ujung membulat) | Awal atau akhir alur |
| Garis putus-putus | Efek ke peran lain (data berpindah antar-tab) |
