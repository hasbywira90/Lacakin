# 5. Kasus khusus dan kesalahan

Kondisi tak biasa yang bisa dialami pengguna, dan respons sistem pada versi prototipe ini.

## Login

| Kondisi | Respons sistem |
|---|---|
| Nama pengguna atau PIN salah | Pesan merah "Nama pengguna atau PIN salah." Kolom tidak dikosongkan |
| Tab ditutup | Sesi berakhir; login ulang di tab baru |
| Dua peran di satu tab | Tidak didukung; satu tab untuk satu peran |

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
| Ketiga skenario menghasilkan rencana sama | Panel *Mengapa rencana ini* menyebutkannya; geser bobot untuk melihat trade-off |

## Driver dan lokasi

| Kondisi | Respons sistem |
|---|---|
| Rencana belum disetujui | Banner "Menunggu persetujuan dispatcher"; tombol mulai belum aktif |
| Kendaraan tidak dipakai di rencana | Banner "Belum ada tugas" |
| Izin lokasi (GPS) ditolak, atau lokasi tidak terbaca | Banner di atas halaman dengan petunjuk; driver bisa mengakhiri tugas lalu memilih **simulasi rute** |
| Browser tidak mendukung GPS | Banner galat; pakai simulasi rute |
| Driver tidak mengirim pembaruan lebih dari 15 detik | Dispatcher melihat driver **Tidak aktif**, dan posisi kembali memakai simulasi jadwal |
| Driver menekan *Akhiri* atau *Keluar* | Berbagi lokasi berhenti; driver tidak lagi tampil aktif |
| Driver menutup tab tanpa keluar | Setelah 15 detik dianggap tidak aktif |

## Pelacakan dan CCTV

| Kondisi | Respons sistem |
|---|---|
| Perkiraan tiba melewati batas klien | Kendaraan **merah**, "Berisiko telat" |
| Margin jendela kurang dari 30 menit | Kendaraan **kuning**, "Mepet" |
| Stream CCTV gagal diputar | Pindah otomatis ke kamera berikutnya yang aktif; ada tombol *Coba kamera berikutnya* dan *Muat ulang* |
| Tidak ada kamera dekat hub yang aktif (kasus Cikarang saat ini) | Memakai kamera cadangan portal CCTV Publik DKI; panel menulis bahwa lokasinya pusat kota |
| Stream operator memblokir browser (CORS) | Titik status merah; tidak diputar |

## Layanan Pelanggan

| Kondisi | Respons sistem |
|---|---|
| Tiket sudah selesai | Kolom balasan (CS dan driver) dinonaktifkan; CS bisa **Buka kembali** |
| Belum ada laporan | Pesan kosong: laporan driver akan muncul di sini |
| Tidak ada tiket yang cocok filter | Pesan "Tidak ada tiket yang cocok dengan filter" |

## Batas prototipe

- Dispatcher, driver, dan Customer Service harus berada di **browser yang sama**; lintas perangkat butuh backend.
- Data, tarif, dan posisi kendaraan adalah **simulasi**. Hanya video CCTV publik yang nyata.
- Penjelasan rencana dari templat; LLM belum dipasang.
- Login adalah demo, bukan keamanan sungguhan.
