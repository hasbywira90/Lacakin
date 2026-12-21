# Data simulasi untuk diimpor

Berkas Excel berisi data **fiktif** untuk mencoba Lacakin dari awal sampai akhir seperti perusahaan sungguhan:
nama tempat, tarif, dan biaya semuanya dikarang. Formatnya sama persis dengan template di aplikasi (sheet Data,
Panduan, dan Daftar), jadi bisa juga dipakai sebagai contoh cara mengisi.

| Folder | Perusahaan demo | Login |
|---|---|---|
| `nll/` | PT Nusantara Lintas Logistik (Jabodetabek) | akun dispatcher perusahaan A |
| `pkm/` | PT Parahyangan Kargo Mandiri (Bandung Raya) | akun dispatcher perusahaan B |

Aplikasi tidak membawa data perusahaan apa pun: setelah login, konsol masih kosong sampai data induk diunggah.
Unggah berkas sesuai perusahaan yang sedang login; hub, klien, dan lokasi kedua perusahaan berbeda.

## Urutan impor

| No | Berkas | Isi | Unggah di |
|---|---|---|---|
| 1 | `01-hub` | 3 hub/depo dengan koordinat | Data & Validasi → Data induk → 1. Hub dan depo |
| 2 | `02-klien` | 4 klien dengan penalti telat per jam | … → 2. Klien dan penalti telat |
| 3 | `03-lokasi-pelanggan` | 32 toko dan gudang pelanggan | … → 3. Lokasi pelanggan |
| 4 | `04-armada` | 9 kendaraan | … → 4. Armada sendiri |
| 5 | `05-vendor` | 4 vendor dengan tarif yang baru dikonfirmasi | … → 5. Vendor dan kartu tarif |
| 6 | `06-order-hari-ini` | 36–42 order; tujuan ditulis dengan tiga cara (kode lokasi, nama lokasi, koordinat), sebagian besar dengan tarif klien | Data & Validasi → Impor order |
| 7 | `07-keputusan-nyata-hari-ini` | Siapa yang benar-benar mengantar order no. 6, dengan tagihan vendor | Mode Bayangan → Keputusan nyata dispatcher |
| 8 | `08-riwayat-4-minggu` | 24 hari kerja order dan keputusan (±750–800 baris) | Mode Bayangan → Uji mundur dengan riwayat |
| 9 | `09-kejadian-vendor` | Pengiriman vendor (janji vs tiba) dan permintaan tarif | Armada & Vendor → Skor keandalan vendor |

Langkah 1–5 cukup sekali (data induk). Langkah 6 adalah pekerjaan harian. Langkah 7–9 untuk mencoba pilot
(Mode Bayangan, Pilot Bayangan, skor vendor). Urutannya penting: order dicocokkan dengan hub, klien, dan lokasi yang
sudah diunggah, dan berkas 7 hanya cocok dengan order di berkas 6.

## Yang perlu diketahui

- Kode kendaraan sama dengan akun driver demo (`npm run admin -- seed-demo`), jadi driver demo langsung terhubung.
  Kendaraan tambahan belum punya akun driver.
- Biaya aktual hanya ada untuk order vendor (tagihan vendor). Biaya armada sendiri per order memang jarang dimiliki
  perusahaan; kosong berarti tidak dipakai untuk kalibrasi.
- Data ini masuk sebagai **unggahan**. Nama berkas `simulasi-…` tetap tampil sebagai sumber data di layar dan di
  jejak keputusan, jadi jelas bahwa angkanya dari data fiktif.
- Perusahaan fiktif ini disimpan sebagai fixture uji di `packages/core/test/fixtures/`, bukan di kode aplikasi.

## Membuat ulang

Tanggal riwayat dan kejadian vendor dihitung mundur dari hari pembuatan. Bila berkasnya sudah lama, buat ulang:

```bash
node scripts/data-simulasi.mjs
```

Isinya sama setiap kali (angka acak dengan seed tetap); hanya tanggalnya yang ikut hari ini.
