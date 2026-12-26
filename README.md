# Lacakin

Konsol keputusan harian untuk dispatcher 3PL: **pakai armada sendiri atau sewa vendor?**
Lacakin menghitung alokasi order ke armada sendiri dan vendor, membandingkannya dengan rencana manual,
memantau pelaksanaannya di peta, dan **selalu menunggu persetujuan manusia** sebelum rencana diekspor.

> **Status: prototipe.** Seluruh data order, armada, tarif, dan posisi kendaraan adalah **simulasi**.
> Angka biaya dan emisi memakai asumsi tim yang harus diganti dengan data pelanggan saat pilot.
> Satu-satunya hal yang nyata adalah video CCTV publik di panel pemantauan hub.

---

## Menjalankan

```bash
npm install                              # memasang semua workspace (apps/*, packages/*) sekaligus
npm run db:start                         # PostgreSQL lokal di .pgdata/ (127.0.0.1:54329), memakai binary PostgreSQL di mesin ini
cp apps/api/.env.example apps/api/.env   # DATABASE_URL dan TEST_DATABASE_URL sudah menunjuk ke PostgreSQL lokal itu;
                                         # opsional: LLM_API_KEY (fitur AI), TRAFFIC_API_KEY (lalu lintas), ROUTING_URL (jarak jalan)
npm run admin -- seed-demo               # perusahaan demo a dan b + akun dispatcher, CS, dan driver per armada (kata sandi tampil sekali)
npm run dev                              # API http://127.0.0.1:8787 + web http://localhost:5173 (proksi /api ke API)
npm test                                 # uji core dan API (API dilewati bila TEST_DATABASE_URL kosong); test:core, test:api
npm run build                            # hasil web di apps/web/dist/
npm start                                # API menyajikan /api dan apps/web/dist di http://127.0.0.1:8787
npm run db:stop                          # hentikan PostgreSQL lokal
```

Butuh Node 20.12 atau lebih baru, PostgreSQL (binary `initdb`/`pg_ctl` untuk `db:start`, atau server PostgreSQL sendiri lewat
`DATABASE_URL`), dan koneksi internet untuk font, tile peta, video CCTV, dan data cuaca. Akun dikelola lewat CLI:
`npm run admin -- user add <perusahaan> <username> "<nama>" [dispatcher|driver|cs] [kendaraan]`, `user password <username>`,
`user disable <username>`, `user list`. Akun driver dan CS juga bisa dibuat dispatcher di konsol (*Pengemudi* → *Kelola akun driver & CS*).
Deploy ke VPS dengan Docker: [docs/deploy.md](docs/deploy.md).

**Web, API, dan database.** Web (`apps/web`, React + Vite) menjalankan perhitungan (solver, margin, skor vendor, penghematan,
prediksi) di browser memakai `packages/core`. API (`apps/api`, Express + PostgreSQL) memegang login semua peran, menyimpan data konsol per perusahaan (order
harian, armada, vendor, tarif, asumsi biaya, keputusan nyata, `decision_record`, dan jejak keputusan yang hanya bisa ditambah),
dan melayani fitur AI, proksi BMKG, lalu lintas, dan jarak jalan. Semua `/api` kecuali login butuh sesi, dan data selalu dibatasi
pada perusahaan akun yang login. Tanpa kunci API, fitur AI dan lalu lintas menampilkan "belum aktif"; solver tetap jalan.
Rencana untuk driver, posisi driver, pindaian, pesan, dan tiket tersimpan di server dan dikirim langsung ke layar lain lewat
`/api/live/stream` (Server-Sent Events), jadi dispatcher, driver, dan CS bisa memakai perangkat berbeda. Tiap peran hanya
menerima datanya sendiri: driver hanya rute kendaraannya, CS hanya tiket.

CCTV AI butuh `ffmpeg`: dari sistem lewat `FFMPEG_PATH`, atau dari paket `ffmpeg-static` (bila npm memblokir skrip instalasinya, jalankan `npm install-scripts approve ffmpeg-static` lalu `npm install` lagi).

---

## Ringkasan alur kerja

1. **Data & Validasi** — masukkan order, armada, dan vendor (CSV) dan periksa mana yang layak dihitung.
2. **Rencana & Skenario** — solver menghitung alokasi; bandingkan skenario dengan bobot prioritas berbeda.
3. **Pusat Keputusan / LAKA** — tinjau rencana dan pengecualian di kotak masuk, lalu **setujui** (dengan alasan).
4. **Pelacakan Armada** — pantau pelaksanaan rencana di peta, cuaca, lalu lintas, dan CCTV; setujui atau abaikan usulan rencana ulang.
5. **Mode Bayangan** — bila sedang uji coba: usulan tidak dikirim ke driver, lalu dibandingkan dengan keputusan nyata dispatcher.
   **Pilot Bayangan** — langkah harian pilot 2–4 minggu dan putusan hipotesis H1–H5 dari data nyata.
6. **Laporan & Validasi** — penutup hari, laporan penghematan, jejak keputusan, dan status hipotesis.

Konsol dispatcher punya 10 halaman: Pusat Keputusan, LAKA, Rencana & Skenario, Pelacakan Armada, Pengemudi, Data & Validasi,
Armada & Vendor, Mode Bayangan, Layanan Pelanggan, dan Laporan & Validasi. Data tiap perusahaan terpisah dan
ditentukan akun yang dipakai masuk. Konsol mulai kosong sampai data induk diunggah; berkas contoh untuk dua perusahaan fiktif ada di
[docs/data-simulasi/](docs/data-simulasi/README.md).

Rincian fitur tambahan (buku tarif, skor keandalan vendor, margin per order, laporan penghematan, mode bayangan, jejak keputusan,
impor armada/vendor) ada di [docs/empat-fitur-baru.md](docs/empat-fitur-baru.md). Alur per peran ada di [docs/user-flow/](docs/user-flow/).

Header halaman dispatcher: tombol **ID/EN** (mengganti navigasi, judul, dan status; isi halaman tetap Bahasa Indonesia),
chip **Persetujuan manusia: wajib**, dan status solver.

---

## Fitur per halaman

### Layar login
Halaman pertama. Semua peran (**dispatcher**, **driver**, **Customer Service**) masuk dengan nama pengguna dan kata sandi dari server; lima kali salah dalam 15 menit dikunci sementara. Akun dispatcher dibuat admin lewat CLI; akun driver dan CS dibuat dispatcher di konsol atau lewat CLI. Peran akun menentukan halaman yang dibuka.

### 1. Pusat Keputusan
Halaman kerja utama dispatcher.

| Bagian | Fungsi |
|---|---|
| **Empat kartu ringkasan** | Jumlah keputusan yang menunggu, jumlah order hari ini (berapa ke armada sendiri dan vendor), selisih biaya terhadap rencana manual (berlabel simulasi), dan estimasi emisi. |
| **Daftar alokasi** | Setiap order: klien, muatan, tujuan, batas jam, dialokasikan ke siapa, biaya, dan status (Layak, Berisiko, Tidak layak). Bisa difilter (Semua, Perlu perhatian, Sendiri, Vendor) dan dicari. Order bermasalah diurutkan paling atas. |
| **Kartu estimasi emisi** | Total kg CO₂e, setara liter solar, dan selisih terhadap rencana manual. Selalu berlabel *estimasi*, bukan pengukuran. |
| **Kotak masuk keputusan** | Daftar hal yang butuh manusia: (a) **rencana alokasi harian** yang menunggu disetujui; (b) **kendaraan rusak** dan rencana hasil hitung ulang; (c) **order tidak layak** yang tidak bisa dipenuhi constraint; (d) **tarif vendor usang** (lebih dari 14 hari). Tiap kartu punya tombol tindakan, atau bisa ditunda. |
| **Setujui rencana** | Menyetujui rencana yang sedang dipilih. Setelah itu muncul tombol **Ekspor rencana (CSV)** (`rencana-lacakin.csv`). Jika rencana berubah setelah disetujui, persetujuan dianggap hilang dan harus diulang. |
| **Log keputusan** | Catatan waktu untuk setiap persetujuan atau penundaan hari ini. |

Agent/solver **tidak pernah** mengirim dispatch atau menghubungi vendor. Kartu tarif usang hanya menandai bahwa
konfirmasi ke vendor harus dilakukan manusia.

### 2. Rencana & Skenario
Tempat membandingkan alternatif sebelum menyetujui. Peta penuh layar dengan panel kiri.

- **Tiga skenario** dengan bobot berbeda: *Biaya terendah*, *Seimbang*, *Emisi & SLA ketat*. Tiap kartu menampilkan total biaya, jumlah order sendiri/vendor, dan estimasi emisi.
- **Slider bobot kustom** untuk rumus tujuan `Z = αC + βT + γE + δR` (biaya, waktu, emisi, risiko SLA). Menggeser slider membuat skenario *Kustom* yang dihitung ulang otomatis.
- **Hard constraint** (tidak bisa dikompensasi bobot): kapasitas muatan, jam kerja sopir ≤ 9 jam, dan jendela waktu pengiriman klien.
- **Peta**: order berwarna menurut kendaraan (armada sendiri), oranye untuk vendor, merah untuk tidak layak; rute tiap kendaraan; garis putus-putus untuk perjalanan vendor. Kontrol di kanan: zoom, utara, **3D** (peta miring dengan gedung), dan layer rute.
- **Panel "Mengapa rencana ini"**: tabel perbandingan manual vs ketiga skenario (biaya, kg CO₂e, km kosong, risiko) dan paragraf penjelasan. Teks ini disusun dari **templat** yang hanya merujuk angka solver, bukan dari model bahasa.
- **Prediksi rute**: perkiraan tiba dan risiko telat per stop dari faktor cuaca, banjir, lalu lintas, dan kejadian CCTV (dihitung kode), plus catatan ringkas dari model bahasa yang hanya menafsirkan angka itu. Bila ada alokasi yang lebih sedikit telatnya, muncul kartu **usulan rencana ulang** yang harus disetujui.
- **Setujui rencana** langsung dari panel ini.
- **Klik ikon hub** di peta untuk membuka CCTV di sekitarnya (lihat bagian Pemantauan CCTV).

### 3. Pelacakan Armada
Memantau pelaksanaan rencana yang sedang dipilih. **Posisi kendaraan adalah simulasi**: dihitung dari jadwal rencana
ditambah faktor kemacetan tetap per kendaraan (1,00–1,35× lebih lambat dari rencana). Bukan GPS nyata.

- **Peta penuh layar** dengan kendaraan yang bergerak. Warna menunjukkan keadaan: biru berjalan, teal bongkar, abu-abu kembali ke hub, hijau selesai, **kuning mepet** (margin jendela < 30 menit), **merah berisiko telat** (perkiraan tiba melewati batas klien). Truk vendor ditandai kotak, armada sendiri bulat.
- **Panel kiri**: ringkasan (perjalanan, di jalan, berisiko telat), kolom cari, **filter jenis** (CDE, CDD, Fuso, Vendor; bisa dinyalakan/dimatikan), filter status, dan daftar perjalanan.
- **Detail kendaraan** (klik di daftar atau di peta): kecepatan, jarak ditempuh, muatan tersisa, dan tabel stop dengan jam rencana, perkiraan tiba, batas klien, tanda ✓ untuk yang sudah selesai. Rute rencana digambar putus-putus, bagian yang sudah dilewati digambar tebal.
- **Timeline di bawah**: tombol putar/jeda, kecepatan simulasi (1×/2×/3×), **kurva beban armada** (jumlah kendaraan di jalan sepanjang hari) yang bisa diseret untuk melompat ke jam tertentu, jam simulasi, dan tombol **Waktu kini**.
- **Lompatan pilihan**: tombol per hub untuk terbang ke hub sekaligus membuka CCTV-nya.
- **Cuaca & lalu lintas**: hujan per titik (Open-Meteo, model bukan radar), laporan banjir warga (PetaBencana.id), peringatan BMKG, dan lalu lintas TomTom bila kuncinya diisi. Tombol **Coba demo hujan & banjir** menampilkan titik contoh berlabel SIMULASI.
- **CCTV AI**: model penglihatan membaca beberapa frame kamera publik dan menduga macet, kecelakaan, demonstrasi, atau pekerjaan jalan. Dispatcher menandai **Benar** atau **Abaikan**; yang diabaikan tidak dipakai di peta maupun prediksi.

### 4. Data & Validasi
Menjamin hanya data yang layak yang dihitung solver.

- **Unggah CSV** (tarik file atau klik) dengan kolom wajib `order_id, klien, asal_hub, kg, batas_jam` dan tujuan dalam salah satu bentuk (urutan prioritas): `tujuan_lat` + `tujuan_lng` (koordinat, seperti aplikasi ojol yang menyimpan titik saat order dibuat), `kode_lokasi` dari master lokasi, atau nama zona di `tujuan`. **Unduh template** tersedia. **Pakai data contoh** mengembalikan 30 order simulasi.
- **Aturan validasi** per baris: `order_id` wajib dan unik; `asal_hub` harus Cakung, Cengkareng, atau Cikarang; koordinat harus berada dalam 150 km dari salah satu hub (menangkap lat/lng tertukar), `kode_lokasi` harus ada di master lokasi, nama zona harus ada di kamus 16 zona; `kg` 1–15.000; `batas_jam` 09:00–22:00 (boleh `14`, `14:30`, atau `14,5`); klien yang belum dikenal **ditandai** (penalti SLA default Rp 300.000/jam); muatan > 8.000 kg ditandai.
- **Status baris**: Diterima, Ditandai (tetap dihitung), Ditolak (dikeluarkan). Baris yang ditolak ditampilkan dengan alasannya dan **tidak dioptimasi diam-diam**.
- **Umur tarif vendor**: tarif lebih dari 14 hari ditandai *usang*.
- Kolom opsional `tarif_klien` untuk menghitung margin per order.
- **Impor CSV armada dan vendor** menggantikan daftar bawaan, dengan validasi per baris.
- **Master lokasi pelanggan** (CSV `kode_lokasi,nama,lat,lng`): diisi sekali untuk toko dan gudang yang sering dikirimi, lalu order cukup menyebut `kode_lokasi`. Tersimpan per perusahaan di browser.

### 5. Armada & Vendor
- **Armada sendiri**: tiap kendaraan dengan tipe, hub, utilisasi muatan, jam kerja terpakai, km tempuh (dan km kosong), serta jumlah order menurut rencana aktif. Tombol **Tandai rusak / Pulihkan** mengeluarkan kendaraan dan memaksa solver menghitung ulang (hasilnya muncul sebagai usulan di kotak masuk, bukan tindakan otomatis).
- **Kartu tarif vendor** (nama dan tarif fiktif): tarif dasar, per km, per kg, minimum, keandalan, maksimum muatan, slot, dan umur tarif. Harga per order = `maks(minimum, dasar + per km × jarak + per kg × muatan)`.
- **Margin per order dan asumsi biaya**: margin = tarif klien − biaya; order rugi ditandai. Asumsi biaya bisa diubah, tetapi hanya memengaruhi hitungan margin, bukan alokasi solver.
- **Skor keandalan vendor** 0–100 (ketepatan waktu, kecepatan membalas, kestabilan tarif); dipakai solver sebagai penalti di skenario Seimbang dan SLA ketat.
  - **Kejadian vendor nyata**: unggah CSV `vendor,order_id,janji_tiba,tiba,minta_tarif,balas_tarif` (vendor boleh kode atau nama; waktu `2026-12-01 14:30`). Baris yang salah ditolak dengan alasannya; unggah ulang berkas yang sama tidak menggandakan data.
  - Begitu ada satu kejadian nyata, skor hanya memakai data nyata (contoh simulasi diabaikan, tarif contoh tidak ikut menilai kestabilan). **Skor yang dasarnya simulasi berlabel SIMULASI dan tidak pernah dipakai solver.**
- **Buku tarif vendor**: riwayat setiap tarif, dengan peringatan bila tarif terbaru di atas kebiasaan vendor (bawaan 15%).

### 6. Laporan & Validasi
- **Banner peringatan**: ini keluaran prototipe pada data simulasi, bukan hasil lapangan. Target hemat 5–10% adalah hipotesis.
- **Empat kartu perbandingan** solver vs manual: biaya total, jarak tanpa muatan (armada sendiri), utilisasi muatan, dan estimasi emisi.
- **Rincian**: biaya operasional, penalti SLA (nilai harapan), biaya per order, jumlah order ke vendor, jam kendaraan, pelanggaran constraint. *Waktu planning* ditandai belum diukur (butuh pilot).
- Hipotesis H1–H5 dan aturan keputusan ada di halaman **Pilot Bayangan**, dihitung hanya dari data nyata.
- **Penutup hari**: selisih biaya terhadap rencana manual dan usulan awal untuk besok (bukan keputusan; besok dihitung ulang).
- **Uji solver vs solusi optimal** (SIMULASI): kasus kecil acak dari data contoh (5–7 order, 3 kendaraan dari hub berbeda, 2 vendor). Solusi optimal dicari dengan pencarian lengkap (semua alokasi dan semua urutan stop) memakai model biaya dan batasan yang sama dengan solver. Hasil: berapa kasus yang optimal, rata-rata, median, dan selisih terburuk, dipecah menjadi selisih karena **alokasi** dan karena **urutan stop**, plus tabel per kasus dan CSV. Logika di `packages/core/src/planning/benchmark.js`.
- **Laporan penghematan** mingguan dan bulanan dari *decision record*. Penghematan hanya dihitung untuk order yang punya patokan.
- **Jejak keputusan**: siapa menyetujui apa, di skenario mana, dengan alasan; bisa diekspor CSV.

### LAKA (kotak masuk dan asisten AI)
- **Kotak masuk keputusan** yang sama dengan Pusat Keputusan, termasuk alur tarif: LAKA menyusun **draf** pesan permintaan tarif dan membaca balasan vendor; manusia yang mengirim pesan dan menyetujui tarif baru sebelum masuk buku tarif.
- **Tanya-jawab** dari data konsol dan dokumen perusahaan (`knowledge/perusahaan-<id>/`, tidak di-commit), dengan sumber `[n]`. Hanya membaca; aksinya terbatas pada membuka halaman dan alur tarif. Bila data kurang, LAKA menyatakan "Saya tidak yakin".
- Butuh `LLM_API_KEY` di server lokal.

### Mode Bayangan
- Saat menyala, rencana yang disetujui **tidak dikirim ke driver**; hanya tercatat.
- Dispatcher mengunggah keputusan nyata (CSV `order_id,pelaksana,biaya_aktual`; `biaya_aktual` dalam Rupiah dan boleh kosong, nilai yang bukan angka dilewati dengan peringatan). Lacakin membandingkan biaya, order telat, pemakaian vendor, dan km kosong dengan model biaya yang sama. Ini alat utama untuk menguji hipotesis hemat pada pilot.
- **Usulan dibekukan**: saat rencana disetujui, usulan hari itu disimpan (`frozenPlan`) dan dipakai untuk perbandingan sore hari, walau rencana berubah sesudahnya. Order yang ditambahkan setelah pembekuan tidak dibandingkan. Keputusan nyata yang diunggah hanya berlaku untuk hari itu.
- **Penilaian dispatcher**: untuk tiap order yang berbeda, dispatcher menandai usulan *masuk akal* atau *tidak* dan memilih alasan (info yang tidak ada di sistem, tarif atau ketersediaan vendor, kebiasaan atau hubungan dengan vendor/driver, usulan tidak bisa dijalankan, lainnya dengan catatan wajib). Penilaian dan biaya aktual bertahan bila CSV yang sama diunggah ulang, dan dibuang bila keputusan nyata order itu berubah.
- Catatan nyata yang sudah punya patokan tidak pernah ditimpa catatan simulasi, jadi *Isi contoh simulasi* dan *hapus data simulasi* tidak menyentuh bukti pilot.
- Tombol *Isi contoh simulasi* memakai rencana manual sebagai keputusan nyata palsu, berlabel SIMULASI, bukan bukti.
- **Uji mundur dengan riwayat** (di halaman yang sama): unggah riwayat beberapa minggu (`tanggal`, kolom order, `pelaksana`, `biaya_aktual`). Per hari, Lacakin menyusun usulan (skenario Biaya terendah) dan menghitung keputusan nyata dengan model biaya yang sama. Hasilnya:
  - **Putusan hipotesis**: *lolos* bila biaya per order turun ≥ 5%, *belum meyakinkan* 2–5%, *gagal* < 2%; *tidak sah* bila usulan menambah order telat atau pelanggaran dibanding keputusan nyata; *belum bisa dipercaya* bila kurang dari 30 order punya biaya aktual atau model biaya meleset lebih dari ±10% dari biaya aktual; *data belum cukup* bila kurang dari 10 hari atau 200 order. Ambang ada di `BT` (`packages/core/src/pilot/backtest.js`) dan merupakan keputusan tim.
  - **Kalibrasi**: biaya model vs biaya aktual (selisih total dan galat per order), dipisah armada sendiri dan vendor.
  - Tabel per hari dan CSV per order. *Isi riwayat contoh* membuat 20 hari kerja SIMULASI; kalibrasinya pasti terlihat cocok karena biaya aktualnya dibuat dari model, jadi hanya menguji alatnya.

---

### Pilot Bayangan (Tahap 3)
- **Periode**: tanggal mulai dan lama 2–4 minggu (hari kerja Senin–Sabtu), disimpan per perusahaan (`pilot`).
- **Langkah hari ini**: unggah order, setujui usulan pagi (dibekukan), unggah keputusan nyata, isi biaya aktual, beri alasan untuk order yang berbeda. Tiap langkah punya tombol ke halaman terkait.
- **Kartu hipotesis**, hanya dari catatan nyata dalam periode yang sudah punya patokan:
  - **H1** data dispatch nyata masuk: lolos bila minimal 10 hari kerja punya keputusan nyata; gagal bila periode selesai tanpa itu.
  - **H2** usulan lebih murah: ambang dan syarat sama dengan uji mundur (≥ 5% lolos, < 2% gagal, tidak sah bila usulan menambah order telat, minimal 10 hari dan 200 order, minimal 30 order dengan biaya aktual dan model meleset tidak lebih dari ±10%). Kalibrasi memakai biaya model keputusan nyata vs `biaya_aktual`.
  - **H3** dispatcher menyetujui usulan: *disetujui* = keputusan nyata sama dengan usulan, **atau** berbeda tetapi dispatcher menilai usulannya masuk akal. Order berbeda yang belum dinilai tidak dihitung. Lolos ≥ 60%, gagal < 30%, dinilai setelah 100 order (jumlah minimal ini asumsi tim, `PILOT.MIN_JUDGED`). Ada rekap alasan penolakan.
  - **H4** pelanggan mau membayar dan **H5** penjelasan AI berguna: tidak bisa diukur aplikasi, dicatat tim (status dan bukti singkat).
- **Putusan** memakai aturan yang ditetapkan sejak awal: *Lanjut* (H1–H4 lolos), *Ubah sumber uang* (H1–H3 lolos, H4 gagal), *Ubah proses atau antarmuka* (H2 lolos, H3 gagal), *Ubah produk atau berhenti* (H1 atau H2 gagal/tidak sah). Selain itu: *Belum bisa diputuskan*, dengan daftar yang ditunggu.
- **Kelengkapan per hari** (lengkap, sebagian, tanpa data) dan **Unduh laporan** (CSV per order plus ringkasan).
- *Pratinjau dengan data simulasi* ikut menghitung catatan simulasi untuk mencoba halaman; putusannya diberi label SIMULASI.
- **Kalibrasi dari data nyata** (Tahap 4): kode membandingkan perkiraan model dengan data nyata pilot dan menghitung usulan, hanya dari catatan nyata:
  - **Biaya armada sendiri**: biaya aktual (tagihan) vs biaya model, minimal 30 order; usulan menyesuaikan tol + perawatan, sopir, dan biaya tetap harian (harga solar tidak diubah).
  - **Tarif per vendor**: sama, minimal 10 order per vendor.
  - **Ambang peringatan tarif**: dari kenaikan tarif nyata terhadap median riwayat vendor yang sama (minimal 20 tarif); usulan = kenaikan yang hanya dilampaui 10% tarif nyata.
  - Usulan muncul bila selisih lebih dari ±5%. Menerapkan butuh konfirmasi dan tercatat di jejak keputusan.
  - **Belum bisa dikalibrasi**: faktor kecepatan cuaca (butuh waktu tempuh nyata yang dipasangkan dengan cuaca hari itu) dan bobot skor vendor (butuh puluhan vendor dan ratusan pengiriman). Logika di `packages/core/src/pilot/calibrate.js`.
- Logika ada di `packages/core/src/pilot/pilot.js`, ambang di `PILOT` dan `BT`.

### 7. Login dan halaman Tugas Saya (driver)
Lacakin satu situs dengan **login**; peran menentukan halaman yang dibuka. Tidak ada aplikasi terpisah.

- **Layar login** (nama pengguna dan kata sandi, akun server). Akun driver terikat ke satu kendaraan armada sendiri; dispatcher mengatur kendaraannya di *Kelola akun driver & CS*. Driver tanpa kendaraan bisa masuk tetapi belum melihat tugas.
- **Dispatcher** masuk ke konsol (halaman 1 sampai 6 di atas). Tombol **Keluar** ada di sidebar.
- **Driver** masuk ke halaman **Tugas Saya** dalam shell yang sama:
  - Tiga ringkasan: status tugas, stop selesai, dan status berbagi lokasi.
  - **Daftar stop** (tujuan, order, klien, muatan, jam rencana tiba, batas klien) dan **peta rute** dengan posisi sendiri. Tugas **baru bisa dimulai setelah dispatcher menyetujui rencana**; sebelum itu tampil "Menunggu persetujuan dispatcher".
  - **Mulai tugas** meminta persetujuan eksplisit untuk berbagi lokasi, lalu driver memilih **GPS ponsel** (lokasi sungguhan dari browser) atau **simulasi rute** (driver digerakkan sepanjang rute rencananya, untuk demo tanpa GPS; kecepatan bisa diatur). Lokasi hanya dibagikan selama tugas aktif dan berhenti saat tugas diakhiri atau driver keluar.
  - Pada mode GPS driver menekan **Tiba di stop**, **Selesai bongkar**, dan **Akhiri tugas**; mode simulasi berjalan otomatis.
  - **Laporkan masalah**: pilih kategori (macet parah, jalan tertutup, kendaraan mogok, ban bocor, penerima tidak ada, muatan bermasalah, kecelakaan, lainnya), stop terkait, keterangan, dan tanda *mendesak*. Laporan menjadi **tiket** yang ditangani Layanan Pelanggan (bagian 8). Di kartu **Laporan saya** driver melihat status tiket dan membalas percakapan.
- **Di konsol dispatcher**: *Pelacakan Armada* menampilkan nama driver di tiap kendaraan, penanda online atau belum login, dan memakai **posisi driver** (GPS atau simulasi driver) menggantikan posisi simulasi jadwal selama driver online. Ada filter *Driver online*. Tab *Pengemudi* (bagian 9) memantau semua driver dan menyediakan jalur pesan. Laporan driver **tidak** masuk ke inbox dispatcher: semuanya diarahkan ke Layanan Pelanggan, dan *Pusat Keputusan* hanya menampilkan pengingat bila ada tiket berprioritas tinggi yang masih terbuka. Driver dianggap **terputus** jika tidak ada pembaruan lebih dari 15 detik.
- **Cara data berpindah**: lewat server. Rencana yang disetujui, posisi, pindaian, pesan, dan tiket disimpan di PostgreSQL (`002_live.sql`) dan dikirim ke layar lain lewat `/api/live/stream`; klien lalu mengambil bagian yang berubah (`apps/web/src/shared/server/live.js`). Sesi memakai cookie, jadi **satu browser hanya bisa login satu akun**; untuk mencoba dispatcher dan driver bersamaan, pakai dua browser atau satu jendela penyamaran.
- Truk vendor tidak punya akun driver.

### 8. Layanan Pelanggan (tiket laporan)
Section khusus untuk menangani **semua laporan driver**. Bisa dibuka dari dua tempat: akun **Customer Service** (hanya halaman ini) dan tab *Layanan Pelanggan* di konsol dispatcher (dengan lencana jumlah tiket terbuka).

- **Ringkasan**: jumlah tiket baru, diproses, selesai, dan rata-rata waktu respons pertama.
- **Daftar tiket** dengan filter status (Terbuka, Baru, Diproses, Selesai, Semua), filter prioritas, dan pencarian (ID, driver, kendaraan, kategori, tujuan). Tiket diurutkan: yang belum selesai dulu, lalu prioritas, lalu terbaru.
- **Detail tiket**: kategori, waktu lapor, driver, kendaraan, stop dan order terkait, prioritas yang bisa diubah, dan **percakapan dengan driver**. Membalas tiket baru otomatis mengubah statusnya menjadi *Diproses* dan mencatat waktu respons pertama.
- **Tindakan**: Tandai diproses, Tandai selesai (menambahkan pesan penutup), Buka kembali, dan (di konsol dispatcher) Lihat di Pelacakan.
- **Prioritas** diisi otomatis dari kategori (misalnya kendaraan mogok dan kecelakaan = tinggi) dan naik menjadi tinggi bila driver menandai *mendesak*.
- Balasan Customer Service muncul langsung di halaman driver; jika driver membalas pada tiket yang sudah selesai, tiket dibuka kembali.
- Belum ada lampiran foto, penugasan ke petugas tertentu, atau notifikasi di luar aplikasi.

### 9. Pengemudi (pemantauan driver dan jalur pesan)
Tab di konsol dispatcher untuk melihat siapa yang aktif, apa yang sudah dipindai, dan berkomunikasi dengan tiap driver. Mengikuti pola tab Pengemudi pada AeroNode.

- **Ringkasan**: `N di aplikasi · M di jalan · K sudah memindai`. Daftar driver diambil dari akun driver aktif yang punya kendaraan.
- **Kelola akun driver & CS**: buat akun (nama, nama pengguna, kendaraan, kata sandi boleh dibuat otomatis dan tampil sekali), ganti kendaraan, ganti kata sandi, nonaktifkan atau aktifkan lagi. Akun dispatcher tidak bisa diubah dari sini. Tiap perubahan tercatat di jejak keputusan.
- **Tabel pengemudi**: nama dan kendaraan, status **Aplikasi** (Aktif bila driver login dan sedang berbagi lokasi, selain itu Tidak aktif), **Pindaian terakhir** (langkah dan jam), **Perkiraan tiba** (stop berikutnya yang tersisa), dan **Risiko SLA**. Risiko SLA adalah *perkiraan* dari margin jendela waktu tiap stop yang tersisa pada data simulasi.
- **Pindaian status** diisi driver dari halaman Tugas Saya (langkah *Pindai status*): Ambil muatan, Berangkat, Tiba di stop N, Selesai bongkar stop N, Tiba di hub. Langkah berangkat, tiba, dan selesai tercatat otomatis dari tombol tugas atau dari simulasi rute; *Ambil muatan* dipindai lewat tombol sendiri.
- **Pratinjau** membuka tampilan Aplikasi Driver untuk driver terpilih, **hanya pantauan** (tidak bisa memindai atas nama driver): tab **Tugas** (tujuan, batas tiba, muatan, perkiraan tiba, peringatan "kemungkinan terlambat sekitar N menit", dan langkah pindai), **Rute** (urutan stop dan statusnya), **Metrik** (stop selesai, jarak rute, jam kerja, risiko SLA, kecepatan, sumber lokasi), dan **Pesan**. Ada tombol tema gelap/terang untuk pratinjau.
- **Jalur pesan**: di bawah pratinjau, dispatcher menulis pesan atau memakai **balasan cepat** (misalnya "Dok siap, silakan bongkar"). Pesan muncul di kartu *Pesan dari dispatcher* pada halaman Tugas Saya driver, lengkap dengan lencana jumlah pesan baru, dan driver bisa membalas. Satu percakapan per driver.

## Pemantauan CCTV di sekitar hub

Klik **ikon hub** di peta (bertanda titik merah) atau tombol hub di panel kiri untuk membuka panel **Pemantauan Hub**.

- Menampilkan **siaran langsung nyata** dari kamera jalan/tol publik terdekat dari tiap hub, diurutkan menurut jarak.
- Titik status per kamera: hijau (manifest terbaca), merah (tidak aktif atau diblokir browser), biru (portal resmi DKI).
- Hanya **satu stream diputar** pada satu waktu. Jika stream gagal, pemutar otomatis pindah ke kamera berikutnya yang aktif. Tersedia tombol *Coba kamera berikutnya* dan *Muat ulang*.
- Jika tidak ada kamera dekat yang bisa diputar (kasus **Cikarang** saat ini), panel memakai **kamera cadangan portal CCTV Publik DKI Jakarta** dan menuliskan bahwa lokasinya pusat kota.
- **Bukan CCTV gudang.** Ini kamera jalan umum. Untuk pelanggan nyata, ganti isi `CCTV_BY_HUB` di `packages/core/src/conditions/cctv.js` dengan URL HLS CCTV gudang mereka.
- Sumber: [BPJT (Kementerian PU)](https://bpjt.pu.go.id/cctv/) dan [CCTV Publik DKI Jakarta](https://jakcctv.jakarta.go.id/publik). Hak tayang tetap milik operator (JTD, JLB, Jasa Marga, Pemprov DKI); periksa syarat penggunaan sebelum dipakai di luar demo.
- Ketersediaan stream publik berubah-ubah. Stream Jasa Marga saat pengujian kosong atau diblokir CORS dari browser.

---

## Cara solver bekerja

Solver (`packages/core/src/planning/solver.js`) menempatkan tiap order ke satu armada sendiri atau satu vendor untuk meminimalkan

```
Z = α·C + β·T + γ·E + δ·R
```

C biaya (BBM, perawatan/tol, sopir, biaya harian kendaraan yang dipakai, atau tarif vendor), T jam kendaraan,
E estimasi emisi, R nilai harapan penalti SLA; semuanya dikonversi ke rupiah-ekuivalen. Bobot α–δ diatur di halaman Rencana.

- **Armada sendiri** bisa melayani beberapa stop dalam satu rute (urutan tetangga terdekat dari hub, kembali ke hub). **Vendor** melayani satu order per perjalanan.
- **Hard constraint** ditegakkan: kapasitas, jam kerja sopir ≤ 9 jam, jendela waktu klien, dan jumlah slot vendor. Order yang tidak punya opsi layak ditandai *Tidak layak*.
- **Algoritma**: penempatan greedy dari dua urutan awal, dilanjutkan local search (pindah satu order dan tukar dua order), plus rencana awal dari skenario lain. Ini heuristik dan **bukan optimum terjamin**; OR-Tools belum dipakai.
- **Rencana manual (pembanding)** adalah *asumsi* dispatcher berpengalaman: tiap order ke armada sendiri di hub asalnya selama masih muat dan tepat waktu (rute per kendaraan sudah dirapikan), sisanya ke vendor layak termurah. Tidak ada pooling lintas hub dan tidak ada perbandingan skenario. Selisih terhadap pembanding ini sangat bergantung pada asumsi tersebut.

### Asumsi utama (semua di `packages/core/src/planning/solver.js` dan `packages/core/src/data/data.js`; ganti dengan data pelanggan)
| Asumsi | Nilai |
|---|---|
| Harga solar | Rp 6.800/L |
| Perawatan + tol | Rp 900/km |
| Biaya sopir | Rp 20.000/jam |
| Biaya harian kendaraan dipakai | CDE Rp 350.000, CDD Rp 450.000, Fuso Rp 650.000 |
| Faktor emisi solar | 2,62 kg CO₂/L (dari 72,93 t CO₂/TJ, ESDM, dikali nilai kalor perkiraan ~35,9 MJ/L; perlakuan biodiesel belum dicek) |
| Kecepatan rata-rata | 28 km/j untuk waktu tempuh |
| Jarak | jarak jalan dari mesin rute OSRM bila `ROUTING_URL` diisi; selain itu garis lurus × 1,3 (label *Jarak* di sidebar menyebutkan sumbernya) |
| Waktu bongkar | 20 menit per stop |
| Keberangkatan | armada sendiri 08:30, vendor 09:00 |
| Nilai waktu / harga bayangan emisi | Rp 120.000/jam / Rp 1.500 per kg CO₂e |

---

## Batasan yang perlu diketahui

- Data, tarif, dan posisi kendaraan **simulasi**. Angka selisih biaya (puluhan persen) adalah hasil asumsi pada data contoh, **bukan klaim penghematan**.
- Di data contoh, ketiga skenario sering menghasilkan rencana yang sama karena biaya dan emisi sejalan. Layar Rencana menyebutkannya.
- Semua data tersimpan di PostgreSQL; solver tetap berjalan di browser dispatcher. Pemberitahuan langsung (`/api/live/stream`) berjalan di dalam satu proses API: bila API dijalankan lebih dari satu instance, perlu `LISTEN/NOTIFY` PostgreSQL atau sejenisnya. Di belakang proksi, matikan buffering untuk `/api/live/stream` (lihat docs/deploy.md).
- Satu browser hanya bisa login satu akun sekaligus (cookie sesi bersama).
- Fitur AI dan lalu lintas butuh API Express berjalan dengan kunci API di `apps/api/.env`. Model bahasa dipakai di LAKA, agen tarif, catatan prediksi, dan CCTV AI; **angka tetap dihitung kode**. Penjelasan "Mengapa rencana ini" adalah templat.
- Jarak jalan dari OSRM hanya aktif bila `ROUTING_URL` diisi; tanpa itu jarak memakai garis lurus × 1,3. Waktu tempuh tetap memakai kecepatan rata-rata 28 km/j (durasi dari OSRM adalah kondisi lancar dan terlalu optimistis untuk jam kerja). **Privasi:** koordinat hub dan tujuan dikirim ke mesin rute; server demo publik hanya untuk data contoh, untuk data pelanggan jalankan OSRM sendiri.
- Asumsi biaya di panel margin juga dipakai solver; mengubahnya menyusun ulang alokasi.
- Faktor kecepatan cuaca, lalu lintas, dan CCTV, bobot skor vendor, serta ambang tarif adalah **asumsi tim**, belum dikalibrasi. Panel *Kalibrasi dari data nyata* (halaman Pilot) mengusulkan biaya armada, tarif vendor, dan ambang tarif setelah data pilot cukup; faktor cuaca dan bobot skor belum bisa dikalibrasi dengan data yang ada.
- Solver adalah heuristik. Pada kasus kecil (5–7 order) hasilnya rata-rata 2–4% di atas solusi optimal (sekitar separuh kasus tepat optimal); kasus terburuk masih sekitar 20%, biasanya bila seluruh rute sebaiknya pindah ke kendaraan lain. Ukur sendiri di *Uji solver vs solusi optimal* (Laporan & Validasi). Hasil kasus kecil belum tentu berlaku untuk 50+ order.
- Tidak ada integrasi WhatsApp: pesan ke vendor hanya draf yang dikirim manusia.
- GPS berasal dari ponsel driver (jika diizinkan); tanpa itu posisi disimulasikan.
- Login semua peran memakai server (scrypt, sesi cookie httpOnly 12 jam tanpa aktivitas, paling lama 7 hari). Belum ada login dengan email dan pemulihan kata sandi mandiri: dispatcher mengganti kata sandi driver dan CS di konsol, admin mengganti kata sandi dispatcher lewat CLI.
- Terjemahan EN hanya mencakup navigasi, judul, dan status.
- Peta mengambil tile dari OpenFreeMap; video CCTV bergantung pada server operator. Katalog CCTV hanya mencakup Jabodetabek.

---

## Struktur proyek

Monorepo npm workspaces: **aplikasi** di `apps/` (yang dijalankan), **paket bersama** di `packages/` (yang dipakai aplikasi).

| Folder | Paket | Isi |
|---|---|---|
| `apps/web` | `@lacakin/web` | Konsol di browser (React + Vite): dispatcher, driver, layanan pelanggan |
| `apps/api` | `@lacakin/api` | API (Express + PostgreSQL): login, data per perusahaan, AI, proksi data luar |
| `packages/core` | `@lacakin/core` | Logika murni per domain (solver, margin, validasi, ...), dipakai web dan API |
| `deploy/` | | Dockerfile dan Docker Compose untuk VPS |
| `scripts/` | | Alat pengembangan: `dev.mjs` (API + web sekaligus), `pg-local.mjs` (PostgreSQL lokal) |
| `docs/`, `assets/` | | Dokumentasi, logo asli (SVG) |

Aturan impor:
- `packages/core` tidak mengimpor React, Express, maupun `apps/*` (dijaga `packages/core/test/core-murni.test.mjs`).
- Web mengimpor core per domain: `import { solve } from '@lacakin/core/planning'`. API dan berkas di dalam core mengimpor berkasnya
  langsung (`@lacakin/core/pricing/savings.js`, `../data/data.js`) agar tidak memuat modul browser dan tidak ada impor melingkar.
- API: satu folder per fitur di `src/modules/<fitur>/`. `<fitur>.routes.js` hanya urusan HTTP (baca permintaan, panggil service),
  `<fitur>.service.js` berisi logika dan query. Perusahaan selalu dari sesi (`companyOf(req)`), tidak pernah dari isi permintaan.
- Web: `features/*` boleh memakai core dan `shared/`; `shared/` tidak mengimpor dari `features/`.

```
package.json                     workspaces (packages/*, apps/*) dan skrip gabungan: dev, build, start, test, admin, db:*
apps/
  api/                           @lacakin/api: Express 5 + PostgreSQL; satu-satunya tempat kunci API
    .env.example                 contoh variabel lingkungan (salin ke apps/api/.env)
    scripts/admin.js             CLI: migrate, company add, user add|password|disable|enable|list, seed-demo
    src/
      server.js                  titik masuk: .env, database + migrasi, listen (npm start: ikut menyajikan apps/web/dist)
      app.js                     merangkai middleware dan modul; urutan: publik -> requireSession -> modul lain
      config/env.js              lokasi folder dan pemuatan .env
      db/index.js                pool PostgreSQL, migrasi berurutan, transaksi
      db/migrations/             skema SQL (001_init.sql: company, app_user, user_session, company_doc, order_upload,
                                 decision_record, audit_log hanya tambah; 002_live.sql: peran driver dan cs, kendaraan driver,
                                 live_plan, driver_status, driver_scan, chat_message, ticket, plan_ack)
      lib/                       http.js (httpError, handle, companyOf), validate.js (pemeriksa bentuk data)
      middleware/                security.js (header, no-store, cek asal), body.js (batas ukuran JSON), errors.js
      modules/
        auth/                    login semua peran: scrypt, sesi di database (hash token), batas percobaan, requireSession, requireRole
        live/                    /api/live: rencana untuk driver, posisi, pindaian, pesan, tiket; SSE /api/live/stream (semua peran,
                                 data disaring per peran)
        team/                    /api/team: akun driver dan CS (dispatcher saja)
        health/                  GET /api/health (publik)
        state/                   GET /api/state: semua data awal konsol untuk satu hari
        settings/                PUT /api/docs/:key: pengaturan dan data induk perusahaan (company_doc)
        orders/                  POST /api/orders: order harian (setiap unggahan disimpan)
        audit/                   POST /api/audit: jejak keputusan, pelaku dari sesi
        decisions/               POST/DELETE /api/decisions: decision_record (mergeRecords dari core)
        agent/                   /api/agent/*: LLM untuk LAKA, draf dan pembacaan tarif, catatan prediksi
        knowledge/               /api/kb/*: dokumen perusahaan (knowledge/perusahaan-<id>/ di akar repo), pencarian BM25
        vision/                  /api/vision/*: CCTV AI, frame HLS dengan ffmpeg lalu model penglihatan
        weather/                 /api/wx/alerts: proksi peringatan dini BMKG
        traffic/                 /api/traffic/flow: proksi TomTom Traffic Flow, dengan cache
        routing/                 /api/route/*: matriks jarak dari OSRM (ROUTING_URL), dipecah per blok, dengan cache
    test/                        uji API terhadap PostgreSQL sungguhan (TEST_DATABASE_URL), routing, lalu lintas
  web/                           @lacakin/web: React 18 + Vite
    index.html, vite.config.js   halaman induk; proksi /api/* ke API saat dev dan preview
    public/                      favicon dan salinan logo untuk web (metadata C2PA dibuang)
    src/
      main.jsx                   titik masuk, memuat semua gaya
      app/App.jsx                peran dan login, shell dispatcher, navigasi, state global, pemanggilan solver
      features/
        auth/Login.jsx           layar login (semua peran lewat server)
        dispatcher/              konsol dispatcher
          Command.jsx            Pusat Keputusan
          Plan.jsx, PredictRoutes.jsx
                                 Rencana & Skenario, prediksi rute dan catatan AI
          Track.jsx              Pelacakan Armada (cuaca, lalu lintas, CCTV hub dan sepanjang rute)
          Drivers.jsx, DriverPreview.jsx, TeamAccounts.jsx
                                 Pengemudi: tabel, pratinjau aplikasi driver, jalur pesan, akun driver dan CS
          DataPage.jsx           Data & Validasi (order, armada, vendor, master lokasi)
          Resources.jsx          Armada & Vendor, dengan panel MarginPanel.jsx, VendorScore.jsx, TarifBook.jsx
          Shadow.jsx, Backtest.jsx
                                 Mode Bayangan (penilaian dispatcher) dan uji mundur dengan riwayat
          Pilot.jsx              Pilot Bayangan: langkah harian, kartu H1–H5, aturan keputusan, Calibrate.jsx (kalibrasi)
          Report.jsx             Laporan & Validasi, dengan panel DayEnd.jsx, SavingsReport.jsx, AuditTrail.jsx,
                                 SolverBench.jsx (uji solver vs optimal)
        laka/                    LAKA: Laka.jsx (halaman), useLaka.js (state), TarifFlow.jsx, inboxCards.js, DecisionCard.jsx
        driver/                  DriverShell.jsx, MyTasks.jsx (stop, berbagi lokasi, laporan masalah)
        customer-service/        CsShell.jsx, Tickets.jsx (tiket dan percakapan)
        cctv/CctvPanel.jsx       pemantauan CCTV (pemutar HLS), mode hub dan mode rute
      shared/
        components/              ui.jsx (logo, status, gauge, perbandingan), Thread.jsx (percakapan)
        hooks/                   useShared.js (data langsung dari server), useWeather.js, useTraffic.js, useVision.js, useRoads.js
        server/                  api.js (klien /api, sesi, kembali ke login saat 401),
                                 serverState.js (data konsol dari server: muat sekali, simpan dengan jeda, jejak hanya tambah),
                                 live.js (data langsung: SSE, ambil ulang bagian yang berubah, kirim posisi/pindaian/pesan/tiket)
        map/useBasemap.js        peta vektor MapLibre + gedung 3D
        utils/util.js            helper umum (unduh, persen)
      styles/                    tokens (warna, ukuran, font), components (kartu, tombol, tabel), shell (sidebar,
                                 header, halaman), track (peta), account, features, responsive (paling akhir)
packages/
  core/                          @lacakin/core: logika dan data murni, tanpa React dan Express
    src/
      data/                      data.js (perusahaan aktif, order simulasi), geo.js (jarak garis lurus),
                                 companies/a.js, b.js (hub, zona, klien, armada, vendor, daftar driver untuk seed-demo)
      planning/                  solver.js (alokasi, rencana manual, asumsi), replan.js, predict.js (ETA dari kondisi jalan),
                                 roads.js (matriks jarak -> km(a, b)), tracking.js (telemetri simulasi), steps.js (langkah pindai),
                                 benchmark.js (uji solver vs solusi optimal dengan pencarian lengkap)
      pricing/                   margin.js, tarifBook.js (buku tarif vendor), vendorScore.js (skor keandalan),
                                 vendorEvents.js (CSV kejadian vendor nyata), savings.js (laporan penghematan, decision_record)
      pilot/                     shadow.js (mode bayangan), backtest.js (uji mundur), pilot.js (pilot bayangan,
                                 hipotesis dan aturan keputusan), dayEnd.js (penutup hari), calibrate.js (usulan kalibrasi)
      ingest/                    validate.js (CSV order), importFleet.js (CSV armada dan vendor), locations.js (master lokasi)
      conditions/                weather.js (Open-Meteo, PetaBencana, BMKG), traffic.js, vision.js (hasil CCTV AI),
                                 cctv.js, cctv-catalog.js (kamera per hub, katalog BPJT Jabodetabek)
      agents/                    lakaAgent.js, tarifAgent.js, predictAgent.js: klien /api/agent/* dengan validasi hasil model
      store/                     store.js: batas kesegaran posisi driver (isFresh)
      <domain>/index.js          titik masuk domain untuk web (@lacakin/core/<domain>)
    test/                        uji node --test logika murni (menstub localStorage/sessionStorage)
deploy/
  Dockerfile                     image: build web, lalu API + dist (ffmpeg dari apt, tanpa skrip instal)
  docker-compose.yml             PostgreSQL, aplikasi di 127.0.0.1:8787, OSRM opsional (jalankan dari deploy/)
  docker-compose.proxy.yml       tambahan bila reverse proxy sudah ada di container lain
  vps/                           skrip di VPS: lacakin-backup (cadangan harian), lacakin-drive-login (Google Drive),
                                 dan lacakin-deploy (dipanggil CI/CD)
.github/workflows/ci.yml         test dan build setiap push; push ke main yang lolos dipasang di VPS
scripts/
  dev.mjs                        npm run dev: API dan web bersamaan
  pg-local.mjs                   PostgreSQL lokal untuk pengembangan (npm run db:start / db:stop)
assets/                          logo asli (ikon dan logo lengkap, SVG)
docs/                            panduan backend, deploy, fitur baru, alur pengguna
```

**Teknologi:** web React 18, Vite, MapLibre GL (peta vektor OpenFreeMap), hls.js (video CCTV), lucide-react; API Node, Express 5, PostgreSQL (pg), ffmpeg (CCTV AI).
Font IBM Plex Sans (teks dan angka) dan IBM Plex Mono (hanya kode/ID).
