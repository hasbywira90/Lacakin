# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pengguna utama (dikonfirmasi): dispatcher 3PL menengah di Jabodetabek. Tiap pagi mereka memutuskan, di depan layar komputer, order mana dikerjakan armada sendiri dan mana disewakan ke vendor. Pemutus aturan alokasi adalah manajer operasi; pembayar adalah perusahaan.

Pengguna pendukung (dikonfirmasi): driver, yang memakai aplikasi di ponsel untuk melihat tugas, memindai status, berbagi lokasi, dan melapor kendala di jalan; serta customer service, yang menangani tiket laporan driver.

## Product Purpose

Lacakin membantu dispatcher memutuskan armada sendiri atau vendor dengan bantuan agen AI yang bekerja, sementara manusia yang menyetujui. Keberhasilan diukur dari selisih biaya per order terhadap keputusan aktual (hipotesis: turun minimal 5% tanpa melanggar batas keras; gagal bila di bawah 2%).

Fungsi saat ini: solver alokasi dengan tiga skenario, kotak masuk keputusan, pelacakan armada di peta, cuaca dan banjir, CCTV, tiket layanan pelanggan, aplikasi driver, dan asisten LAKA yang menjawab dari data konsol dan dokumen perusahaan.

## Positioning

Keputusan sendiri atau vendor sebagai inti produk, bukan sekadar optimasi rute. Tarif vendor dikejar aktif oleh agen, dan setiap tindakan agen menunggu persetujuan dispatcher serta tercatat di log keputusan. Pesaing terkuat: MileApp; pembanding lain: Locus, Routific, OptimoRoute, dan cara manual (spreadsheet dan WhatsApp).

## Operating Context

- Dispatcher bekerja di layar komputer pada jam sibuk pagi: rencana harus disetujui sekitar pukul 08.00, armada berangkat 08.30, vendor 09.00.
- Driver bekerja di lapangan, di bawah cahaya terang, dengan ponsel.
- Seluruh antarmuka berbahasa Indonesia; ada tombol ID/EN yang hanya mengganti navigasi, judul, dan status.
- Data order, tarif, armada, dan posisi kendaraan adalah simulasi. Satu-satunya data nyata: video CCTV publik, data cuaca terbuka (Open-Meteo, BMKG), dan laporan banjir warga (PetaBencana.id).

## Capabilities and Constraints

- Hard constraint solver: kapasitas muatan, jam kerja sopir 9 jam, jendela waktu klien. Order tanpa opsi layak ditandai, tidak dihitung diam-diam.
- Agen tidak boleh menawar harga, memesan kendaraan, mengubah rute tanpa persetujuan, atau mengarang angka. Hasil AI berstatus dugaan sampai manusia memutuskan.
- Frontend (React 18, Vite) dan backend (Express) terpisah. Perhitungan berjalan di peramban; backend memegang kunci API dan melayani agen LLM, dokumen, CCTV, BMKG, dan lalu lintas.
- Belum diputuskan: sumber data perbaikan jalan dan demonstrasi, backend permanen, dan model prediksi terlatih (menunggu data pengiriman nyata).

## Brand Commitments

Mengikat (dikonfirmasi pengguna): maskot burung hantu LAKA (burung hantu biru, rompi oranye, papan klip dengan tanda centang), dan Bahasa Indonesia yang ringkas.

Tidak ditandai mengikat: logo pin hijau Lacakin yang sudah ada (assets/lacakin-ikon.svg) dan nama produk "Lacakin" ada di kode, tetapi pengguna tidak memilihnya sebagai batasan visual.

## Evidence on Hand

- Proposal Lacakin Tech League 2026 dan dokumen rencana perubahan: knowledge/ (salinan teks).
- Dokumentasi alur pengguna: docs/user-flow/.
- Tidak ada pelanggan, testimoni, hasil uji bayangan, atau data transaksi nyata. Jangan dibuat-buat. Semua angka biaya dan penghematan adalah simulasi atau proyeksi.

## Product Principles

1. Manusia memutuskan, agen mengusulkan: tidak ada tindakan otomatis tanpa persetujuan yang jelas.
2. Jujur tentang sumber dan keraguan: setiap angka dan dugaan diberi label (simulasi, estimasi, dugaan AI) beserta sumber dan waktunya.
3. Bisa dipindai sekilas oleh dispatcher yang terburu-buru: hal yang butuh keputusan harus menonjol tanpa menyembunyikan konteks.
4. Tahan di lapangan: tampilan driver terbaca di cahaya terang dan dipakai satu tangan.

## Accessibility & Inclusion

Standar WCAG AA wajib (dikonfirmasi): kontras, ukuran target sentuh, dan operasi lewat keyboard. Tampilan padat informasi harus tetap terbaca sekilas, dan tampilan driver harus terbaca di cahaya terang pada ponsel.
