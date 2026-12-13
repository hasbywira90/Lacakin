# 5. Kasus khusus dan kesalahan

Kondisi tak biasa yang bisa dialami pengguna, dan respons sistem pada versi prototipe ini.

## Login

| Kondisi | Respons sistem |
|---|---|
| Nama pengguna atau kata sandi salah | Pesan merah, kolom tidak dikosongkan. Lima kali salah dalam 15 menit: dikunci sementara |
| Tab ditutup | Sesi berakhir; login ulang di tab baru |
| Dua peran di satu tab | Tidak didukung; satu tab untuk satu peran |
| Masuk dengan akun perusahaan lain | Halaman dimuat ulang dengan data perusahaan itu; satu tab tetap satu perusahaan |

## Data dan rencana (dispatcher)

| Kondisi | Respons sistem |
|---|---|
| Kolom CSV wajib tidak ada | Pesan galat di tabel validasi; tidak ada order yang diganti |
| Baris CSV tidak valid (hub, tujuan, kg, jam salah, ID kosong atau duplikat) | Baris **Ditolak** dengan alasan, dikeluarkan dari perhitungan; tidak diperbaiki diam-diam |
| Klien belum dikenal, atau muatan lebih dari 8.000 kg | Baris **Ditandai**, tetap dihitung (klien baru memakai penalti default Rp 300.000 per jam) |
| Order tanpa opsi yang memenuhi constraint | Ditandai **Tidak layak**; kartu di Pusat Keputusan meminta keputusan manusia |
| Tarif vendor lebih dari 14 hari | Ditandai **usang**; kartu meminta konfirmasi ke vendor (dilakukan manusia) |
| Rencana berubah setelah disetujui | Persetujuan hilang; harus disetujui ulang |
| Kendaraan ditandai rusak | Solver menghitung ulang; kartu *Kendaraan rusak* muncul (lihat alur F di [02-dispatcher.md](02-dispatcher.md)) |
| Solver masih menghitung | Header menampilkan "Solver menghitung…"; halaman memuat setelah selesai |
| Ketiga skenario menghasilkan rencana sama | Catatan di bawah slider bobot menyebutkannya; geser bobot untuk melihat trade-off |
| Kondisi jalan memperlambat rute, tetapi tidak ada alokasi yang lebih baik | Tidak ada usulan rencana ulang; peringatan tetap tampil di prediksi rute |
| Usulan rencana ulang diabaikan | Tercatat di log; rencana lama tetap berlaku |
| Skenario diganti, kendaraan rusak, atau data order berubah setelah rencana ulang disetujui | Rencana hasil usulan dibatalkan; kembali ke rencana skenario dan perlu disetujui ulang |
| Order terpindah ke vendor oleh rencana ulang | Hanya berubah di rencana; pemesanan ke vendor dilakukan manusia |

## Driver dan lokasi

| Kondisi | Respons sistem |
|---|---|
| Rencana belum disetujui | Banner "Menunggu persetujuan dispatcher"; tombol mulai belum aktif |
| Kendaraan tidak dipakai di rencana | Banner "Belum ada tugas" |
| Izin lokasi (GPS) ditolak, atau lokasi tidak terbaca | Banner di atas halaman dengan petunjuk; driver bisa mengakhiri tugas lalu memilih **simulasi rute** |
| Browser tidak mendukung GPS | Banner galat; pakai simulasi rute |
| Driver tidak mengirim pembaruan lebih dari 15 detik | Dispatcher melihat driver **Tidak aktif**, dan posisi kembali memakai simulasi jadwal |
| Driver menekan *Akhiri* atau *Keluar* | Berbagi lokasi berhenti; driver tidak lagi tampil aktif |
| Rencana diperbarui saat driver belum membuka aplikasi | Banner *Rencana diperbarui* tampil saat driver membuka Tugas Saya, sampai ia menekan **Terima rencana baru** |
| Rencana diperbarui tetapi rute driver tidak berubah | Tidak ada banner |
| Driver menutup tab tanpa keluar | Setelah 15 detik dianggap tidak aktif |

## Pelacakan dan CCTV

| Kondisi | Respons sistem |
|---|---|
| Perkiraan tiba melewati batas klien | Kendaraan **merah**, "Berisiko telat" |
| Margin jendela kurang dari 30 menit | Kendaraan **kuning**, "Mepet" |
| Stream CCTV gagal diputar | Pindah otomatis ke kamera berikutnya yang aktif; ada tombol *Coba kamera berikutnya* dan *Muat ulang* |
| Tidak ada kamera dekat hub yang aktif (kasus Cikarang saat ini) | Memakai kamera cadangan portal CCTV Publik DKI; panel menulis bahwa lokasinya pusat kota |
| Stream operator memblokir browser (CORS) | Titik status merah; tidak diputar |
| Perusahaan B (Bandung Raya) membuka CCTV hub | Pesan "Belum ada kamera publik"; katalog kamera hanya mencakup Jabodetabek. Mode demo CCTV AI tetap bisa dipakai |
| Pindai CCTV di wilayah tanpa kamera | Pesan bahwa belum ada kamera publik; mode demo tetap tersedia |
| Cuaca nyata sedang cerah | Tab Cuaca & banjir menyatakan tidak ada hujan; **Coba demo hujan & banjir** menampilkan titik contoh berlabel SIMULASI |
| Kamera CCTV mati atau tidak mengirim video | Hasil pindai berstatus offline dan tidak dipakai di peta maupun prediksi |
| Dugaan CCTV keliru | Dispatcher menandai **Abaikan**; hilang dari peta dan prediksi |

## Mode bayangan, keputusan nyata, dan impor

| Kondisi | Respons sistem |
|---|---|
| Mode bayangan menyala lalu rencana disetujui | Hanya tercatat di jejak keputusan; driver tidak menerima tugas, banner, atau pesan |
| CSV keputusan nyata memuat order yang tidak ada di data aktif, duplikat, atau pelaksana tak dikenal | Baris itu ditolak dan ditampilkan; baris lain tetap dipakai |
| Pelaksana dikosongkan | Order dianggap belum diputuskan dan tidak ikut dibandingkan |
| Data order diganti setelah keputusan nyata diunggah | Hanya order yang masih ada yang dibandingkan; jumlahnya tertera di judul tabel |
| Tombol *Isi contoh simulasi* | Memakai rencana manual sebagai keputusan nyata palsu, berlabel SIMULASI; bukan bukti |
| Impor armada atau vendor dengan kolom salah | Seluruh file ditolak dengan nama kolom yang kurang |
| Baris armada atau vendor tidak valid (jenis, hub, angka di luar batas) | Baris ditolak; baris lain diterima dan daftar lama diganti |
| Kendaraan hasil impor | Belum punya akun driver; ikut dihitung solver |
| Jejak keputusan | Tersimpan di peramban per perusahaan (500 terakhir); hilang bila data peramban dihapus |

## LAKA dan agen

| Kondisi | Respons sistem |
|---|---|
| Kunci API model belum diisi di server | Fitur LAKA, agen tarif, catatan prediksi, dan pindai CCTV menampilkan galat; solver, prediksi, dan rencana ulang tetap jalan karena tidak memakai model bahasa |
| Data atau kutipan kurang untuk menjawab pasti | LAKA memulai dengan "Saya tidak yakin" dan menyebut apa yang kurang |
| Jawaban LAKA memuat angka yang tidak ada di konteks atau kutipan | Angka ditandai belum terverifikasi |
| Pertanyaan di luar isi dokumen perusahaan aktif | LAKA menyatakan tidak menemukan sumbernya; tidak mengarang |
| Dokumen berisi kalimat perintah (prompt injection) | Diperlakukan sebagai data, bukan instruksi |
| Dokumen perusahaan lain | Tidak dibaca; tiap perusahaan hanya mencari di foldernya |
| Balasan vendor yang disimulasikan | Diberi label simulasi; tarif baru butuh persetujuan dispatcher |

## Layanan Pelanggan

| Kondisi | Respons sistem |
|---|---|
| Tiket sudah selesai | Kolom balasan (CS dan driver) dinonaktifkan; CS bisa **Buka kembali** |
| Belum ada laporan | Pesan kosong: laporan driver akan muncul di sini |
| Tidak ada tiket yang cocok filter | Pesan "Tidak ada tiket yang cocok dengan filter" |

## Batas prototipe

- Satu browser hanya memegang satu akun; dispatcher dan driver di perangkat atau browser berbeda.
- Data, tarif, dan posisi kendaraan adalah **simulasi**. Hanya video CCTV publik yang nyata.
- Penjelasan "Mengapa rencana ini" berasal dari templat; model bahasa dipakai di LAKA, agen tarif, catatan prediksi, dan CCTV AI (lihat [06](06-tujuan-dan-peran-agen.md)).
- "Untung/rugi" akhir hari adalah selisih biaya terhadap rencana manual, bukan margin, karena pendapatan per order belum ada.
- Login adalah demo, bukan keamanan sungguhan.
