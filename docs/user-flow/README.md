# Lacakin: User Flow

Dokumentasi alur pengguna untuk prototipe **Lacakin** (konsol keputusan armada 3PL).
Isinya menjelaskan apa yang dilakukan setiap peran, layar mana yang dibuka, dan bagaimana peran-peran itu saling terhubung.

> **Status:** prototipe dengan data simulasi. Alur di sini mengikuti apa yang **sudah dibangun**, bukan rencana.
> Dispatcher, driver, dan Customer Service bertukar data lewat penyimpanan browser, jadi **harus login di tab berbeda pada browser yang sama**.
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
| 1 | [01-login.md](01-login.md) | Masuk dan keluar, akun demo |
| 2 | [02-dispatcher.md](02-dispatcher.md) | Tiga belas alur dispatcher: data, rencana, persetujuan, pelacakan (cuaca dan CCTV AI), CCTV hub, pengemudi, kendaraan rusak, laporan akhir hari, rencana ulang, LAKA |
| 3 | [03-driver.md](03-driver.md) | Alur driver di halaman Tugas Saya: tugas, berbagi lokasi, pindai, pesan, laporan, menerima rencana baru |
| 4 | [04-customer-service.md](04-customer-service.md) | Siklus hidup tiket laporan driver |
| 5 | [05-kasus-khusus.md](05-kasus-khusus.md) | Kesalahan dan kondisi tak biasa, serta respons sistem |
| 6 | [06-tujuan-dan-peran-agen.md](06-tujuan-dan-peran-agen.md) | Tujuan proyek, peran tiap agen dan solver, batas agen, data nyata vs simulasi, arsitektur, dua perusahaan demo |

## Peran dan akun demo

Akun hanya untuk demo (PIN tersimpan di kode, bukan autentikasi yang aman). Ada **dua perusahaan demo**; perusahaan ditentukan oleh akun yang dipakai masuk, dan data keduanya terpisah (lihat [06](06-tujuan-dan-peran-agen.md)).

**Perusahaan A: PT Nusantara Lintas Logistik, Jabodetabek**

| Peran | Nama pengguna | PIN | Halaman setelah masuk |
|---|---|---|---|
| Dispatcher | `dispatcher` | `0000` | Konsol dengan 10 tab |
| Customer Service | `cs` | `5050` | Tiket Laporan |
| Driver, GO-CDE-01 | `budi` | `2411` | Tugas Saya |
| Driver, GO-CDE-02 | `siti` | `3592` | Tugas Saya |
| Driver, GO-CDD-01 | `agus` | `4803` | Tugas Saya |
| Driver, GO-CDD-02 | `dewi` | `5214` | Tugas Saya |
| Driver, GO-CDD-03 | `rizky` | `6325` | Tugas Saya |
| Driver, GO-FSO-01 | `hendra` | `7436` | Tugas Saya |

**Perusahaan B: PT Parahyangan Kargo Mandiri, Bandung Raya**

| Peran | Nama pengguna | PIN | Kendaraan |
|---|---|---|---|
| Dispatcher | `dispatcher-b` | `1111` | |
| Customer Service | `cs-b` | `6060` | |
| Driver | `asep` | `1357` | PKM-CDE-01 |
| Driver | `ujang` | `2468` | PKM-CDE-02 |
| Driver | `neng` | `3579` | PKM-CDE-03 |
| Driver | `dede` | `4680` | PKM-CDD-01 |
| Driver | `yayat` | `5791` | PKM-CDD-02 |
| Driver | `iis` | `6802` | PKM-CDD-03 |
| Driver | `cecep` | `7913` | PKM-FSO-01 |

## Cara mencoba alur lengkap (3 tab)

1. **Tab 1**, login `dispatcher`. Buka *Rencana & Skenario* lalu **Setujui rencana**.
2. **Tab 2**, login `budi`. Tugas muncul. Tekan *Pindai ambil muatan*, lalu *Mulai tugas*, lalu *Pakai simulasi rute*.
3. Kembali ke **Tab 1**, buka *Pengemudi* atau *Pelacakan Armada*: Budi tampil aktif dan bergerak.
4. Di **Tab 2**, kirim *Laporkan masalah*. Buka **Tab 3**, login `cs`: tiket masuk dan bisa dibalas.
5. **Rencana ulang:** di Tab 1 buka *Pelacakan Armada*, tab *Cuaca & banjir*, tekan **Coba demo hujan & banjir**. Kartu *Usulan rencana ulang* muncul di Pusat Keputusan dan LAKA. Setujui, lalu lihat banner *Rencana diperbarui* di Tugas Saya milik driver yang terdampak (alur H di [02](02-dispatcher.md), alur F di [03](03-driver.md)).

## Legenda diagram

| Bentuk | Arti |
|---|---|
| Persegi panjang | Langkah atau layar |
| Belah ketupat | Keputusan atau kondisi |
| Stadion (ujung membulat) | Awal atau akhir alur |
| Garis putus-putus | Efek ke peran lain (data berpindah antar-tab) |
