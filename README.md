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
npm install
npm run dev        # http://localhost:5173
npm run build      # hasil di dist/
npm run preview    # menyajikan hasil build di http://localhost:4173
```

Butuh koneksi internet untuk font (Google Fonts), tile peta (OpenFreeMap), dan video CCTV.
Tidak ada backend: semua perhitungan berjalan di browser, dan data CSV yang diunggah tidak dikirim ke mana pun.

---

## Ringkasan alur kerja

1. **Data & Validasi** — masukkan order (CSV) dan periksa mana yang layak dihitung.
2. **Rencana & Skenario** — solver menghitung alokasi; bandingkan skenario dengan bobot prioritas berbeda.
3. **Pusat Keputusan** — tinjau rencana dan pengecualian di kotak masuk, lalu **setujui**.
4. **Pelacakan Armada** — pantau pelaksanaan rencana di peta, dan cek CCTV di sekitar hub.
5. **Laporan & Validasi** — lihat selisih terhadap rencana manual dan status hipotesis.

Header halaman dispatcher: tombol **ID/EN** (mengganti navigasi, judul, dan status; isi halaman tetap Bahasa Indonesia),
chip **Persetujuan manusia: wajib**, dan status solver. Di sidebar ada tombol **Demo: simulasikan kendaraan rusak**
yang mengeluarkan kendaraan GO-CDD-01 dari armada dan memaksa solver menghitung ulang.

---

## Fitur per halaman

### Layar login
Halaman pertama: masuk dengan akun dispatcher atau driver (lihat bagian 7).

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
- **Panel "Mengapa rencana ini"**: tabel perbandingan manual vs ketiga skenario (biaya, kg CO₂e, km kosong, risiko) dan paragraf penjelasan. Teks ini disusun dari **templat** yang hanya merujuk angka solver; LLM belum dipasang.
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

### 4. Data & Validasi
Menjamin hanya data yang layak yang dihitung solver.

- **Unggah CSV** (tarik file atau klik) dengan kolom wajib `order_id, klien, asal_hub, tujuan, kg, batas_jam`. **Unduh template** tersedia. **Pakai data contoh** mengembalikan 30 order simulasi.
- **Aturan validasi** per baris: `order_id` wajib dan unik; `asal_hub` harus Cakung, Cengkareng, atau Cikarang; `tujuan` harus ada di kamus 16 zona; `kg` 1–15.000; `batas_jam` 9–22; klien yang belum dikenal **ditandai** (penalti SLA default Rp 300.000/jam); muatan > 8.000 kg ditandai.
- **Status baris**: Diterima, Ditandai (tetap dihitung), Ditolak (dikeluarkan). Baris yang ditolak ditampilkan dengan alasannya dan **tidak dioptimasi diam-diam**.
- **Umur tarif vendor**: tarif lebih dari 14 hari ditandai *usang*.

### 5. Armada & Vendor
- **Armada sendiri**: tiap kendaraan dengan tipe, hub, utilisasi muatan, jam kerja terpakai, km tempuh (dan km kosong), serta jumlah order menurut rencana aktif. Tombol **Tandai rusak / Pulihkan** mengeluarkan kendaraan dan memaksa solver menghitung ulang (hasilnya muncul sebagai usulan di kotak masuk, bukan tindakan otomatis).
- **Kartu tarif vendor** (nama dan tarif fiktif): tarif dasar, per km, per kg, minimum, keandalan, maksimum muatan, slot, dan umur tarif. Harga per order = `maks(minimum, dasar + per km × jarak + per kg × muatan)`.

### 6. Laporan & Validasi
- **Banner peringatan**: ini keluaran prototipe pada data simulasi, bukan hasil lapangan. Target hemat 5–10% adalah hipotesis.
- **Empat kartu perbandingan** solver vs manual: biaya total, jarak tanpa muatan (armada sendiri), utilisasi muatan, dan estimasi emisi.
- **Rincian**: biaya operasional, penalti SLA (nilai harapan), biaya per order, jumlah order ke vendor, jam kendaraan, pelanggaran constraint. *Waktu planning* ditandai belum diukur (butuh pilot).
- **Hipotesis H1–H5** dengan eksperimen termurah, kriteria lolos dan gagal, serta status. Hanya H2 yang punya angka, itupun berlabel "baru di atas kertas" karena data simulasi.
- **Aturan keputusan**: lanjut, ubah sumber uang, ubah proses/antarmuka, atau ubah produk/berhenti.

---

### 7. Login dan halaman Tugas Saya (driver)
Lacakin satu situs dengan **login**; peran menentukan halaman yang dibuka. Tidak ada aplikasi terpisah.

- **Layar login** (nama pengguna dan PIN). Akun demo tertera di daftar *Akun demo* pada layar login: satu akun **dispatcher**, satu akun **Customer Service** (`cs` / `5050`), dan enam akun **driver** (satu per armada sendiri). **Ini akun demo dan bukan autentikasi yang aman**: PIN tersimpan di kode. Sistem sungguhan memakai server, kata sandi ter-hash, dan token.
- **Dispatcher** masuk ke konsol (halaman 1 sampai 6 di atas). Tombol **Keluar** ada di sidebar.
- **Driver** masuk ke halaman **Tugas Saya** dalam shell yang sama:
  - Tiga ringkasan: status tugas, stop selesai, dan status berbagi lokasi.
  - **Daftar stop** (tujuan, order, klien, muatan, jam rencana tiba, batas klien) dan **peta rute** dengan posisi sendiri. Tugas **baru bisa dimulai setelah dispatcher menyetujui rencana**; sebelum itu tampil "Menunggu persetujuan dispatcher".
  - **Mulai tugas** meminta persetujuan eksplisit untuk berbagi lokasi, lalu driver memilih **GPS ponsel** (lokasi sungguhan dari browser) atau **simulasi rute** (driver digerakkan sepanjang rute rencananya, untuk demo tanpa GPS; kecepatan bisa diatur). Lokasi hanya dibagikan selama tugas aktif dan berhenti saat tugas diakhiri atau driver keluar.
  - Pada mode GPS driver menekan **Tiba di stop**, **Selesai bongkar**, dan **Akhiri tugas**; mode simulasi berjalan otomatis.
  - **Laporkan masalah**: pilih kategori (macet parah, jalan tertutup, kendaraan mogok, ban bocor, penerima tidak ada, muatan bermasalah, kecelakaan, lainnya), stop terkait, keterangan, dan tanda *mendesak*. Laporan menjadi **tiket** yang ditangani Layanan Pelanggan (bagian 8). Di kartu **Laporan saya** driver melihat status tiket dan membalas percakapan.
- **Di konsol dispatcher**: *Pelacakan Armada* menampilkan nama driver di tiap kendaraan, penanda online atau belum login, dan memakai **posisi driver** (GPS atau simulasi driver) menggantikan posisi simulasi jadwal selama driver online. Ada filter *Driver online*. Tab *Pengemudi* (bagian 9) memantau semua driver dan menyediakan jalur pesan. Laporan driver **tidak** masuk ke inbox dispatcher: semuanya diarahkan ke Layanan Pelanggan, dan *Pusat Keputusan* hanya menampilkan pengingat bila ada tiket berprioritas tinggi yang masih terbuka. Driver dianggap **terputus** jika tidak ada pembaruan lebih dari 15 detik.
- **Cara data berpindah**: dispatcher dan driver masuk di **tab berbeda pada browser yang sama** dan bertukar data lewat penyimpanan browser (`localStorage` dan event `storage`, lihat `src/core/store.js`). Sesi login berlaku per tab. Untuk ponsel dan layar dispatcher di perangkat berbeda, modul itu perlu diganti dengan backend (REST/WebSocket) dan autentikasi sungguhan.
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

- **Ringkasan**: `N di aplikasi · M di jalan · K sudah memindai`. Tombol **Buka Aplikasi Driver** membuka halaman login di tab baru.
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
- **Bukan CCTV gudang.** Ini kamera jalan umum. Untuk pelanggan nyata, ganti isi `CCTV_BY_HUB` di `src/features/cctv/cctv.js` dengan URL HLS CCTV gudang mereka.
- Sumber: [BPJT (Kementerian PU)](https://bpjt.pu.go.id/cctv/) dan [CCTV Publik DKI Jakarta](https://jakcctv.jakarta.go.id/publik). Hak tayang tetap milik operator (JTD, JLB, Jasa Marga, Pemprov DKI); periksa syarat penggunaan sebelum dipakai di luar demo.
- Ketersediaan stream publik berubah-ubah. Stream Jasa Marga saat pengujian kosong atau diblokir CORS dari browser.

---

## Cara solver bekerja

Solver (`src/core/solver.js`) menempatkan tiap order ke satu armada sendiri atau satu vendor untuk meminimalkan

```
Z = α·C + β·T + γ·E + δ·R
```

C biaya (BBM, perawatan/tol, sopir, biaya harian kendaraan yang dipakai, atau tarif vendor), T jam kendaraan,
E estimasi emisi, R nilai harapan penalti SLA; semuanya dikonversi ke rupiah-ekuivalen. Bobot α–δ diatur di halaman Rencana.

- **Armada sendiri** bisa melayani beberapa stop dalam satu rute (urutan tetangga terdekat dari hub, kembali ke hub). **Vendor** melayani satu order per perjalanan.
- **Hard constraint** ditegakkan: kapasitas, jam kerja sopir ≤ 9 jam, jendela waktu klien, dan jumlah slot vendor. Order yang tidak punya opsi layak ditandai *Tidak layak*.
- **Algoritma**: penempatan greedy dari dua urutan awal, dilanjutkan local search (pindah satu order dan tukar dua order), plus rencana awal dari skenario lain. Ini heuristik dan **bukan optimum terjamin**; OR-Tools belum dipakai.
- **Rencana manual (pembanding)** adalah *asumsi* dispatcher berpengalaman: tiap order ke armada sendiri di hub asalnya selama masih muat dan tepat waktu (rute per kendaraan sudah dirapikan), sisanya ke vendor layak termurah. Tidak ada pooling lintas hub dan tidak ada perbandingan skenario. Selisih terhadap pembanding ini sangat bergantung pada asumsi tersebut.

### Asumsi utama (semua di `src/core/solver.js` dan `src/core/data.js`; ganti dengan data pelanggan)
| Asumsi | Nilai |
|---|---|
| Harga solar | Rp 6.800/L |
| Perawatan + tol | Rp 900/km |
| Biaya sopir | Rp 20.000/jam |
| Biaya harian kendaraan dipakai | CDE Rp 350.000, CDD Rp 450.000, Fuso Rp 650.000 |
| Faktor emisi solar | 2,62 kg CO₂/L (dari 72,93 t CO₂/TJ, ESDM, dikali nilai kalor perkiraan ~35,9 MJ/L; perlakuan biodiesel belum dicek) |
| Kecepatan rata-rata | 28 km/j; jarak jalan = garis lurus × 1,3 |
| Waktu bongkar | 20 menit per stop |
| Keberangkatan | armada sendiri 08:30, vendor 09:00 |
| Nilai waktu / harga bayangan emisi | Rp 120.000/jam / Rp 1.500 per kg CO₂e |

---

## Batasan yang perlu diketahui

- Data, tarif, dan posisi kendaraan **simulasi**. Angka selisih biaya (puluhan persen) adalah hasil asumsi pada data contoh, **bukan klaim penghematan**.
- Di data contoh, ketiga skenario sering menghasilkan rencana yang sama karena biaya dan emisi sejalan. Layar Rencana menyebutkannya.
- Tidak ada lalu lintas real-time, OSRM, WhatsApp, LLM, backend, maupun basis data. GPS hanya berasal dari ponsel driver (jika diizinkan) pada browser yang sama dengan konsol; tanpa itu posisi disimulasikan.
- Login (dispatcher, Customer Service, driver) adalah demo di sisi klien (PIN di kode, sesi per tab), bukan keamanan sungguhan.
- Penjelasan rencana adalah templat, bukan LLM.
- Terjemahan EN hanya mencakup navigasi, judul, dan status.
- Peta mengambil tile dari OpenFreeMap; video CCTV bergantung pada server operator.

---

## Struktur proyek

Kode dikelompokkan per fitur. Aturan impor: `features/*` boleh memakai `core/` dan `shared/`; `core/` dan `shared/` tidak mengimpor dari `features/`.

```
logo/                            berkas logo asli (ikon dan logo lengkap, SVG)
public/                          favicon dan salinan logo untuk web (metadata C2PA dibuang)
src/
  main.jsx                       titik masuk, memuat semua gaya
  app/
    App.jsx                      peran dan login, shell dispatcher, navigasi, state global, pemanggilan solver
  core/                          logika dan data, tanpa tampilan
    data.js                      data simulasi: hub, zona, armada, vendor, klien, driver, pembangkit order
    solver.js                    solver alokasi, rencana manual, konstanta asumsi
    validate.js                  parser dan validator CSV
    tracking.js                  telemetri simulasi (posisi, status, ETA per stop)
    steps.js                     urutan langkah pindai status
    store.js                     pertukaran data antar-tab: rencana, posisi driver, tiket, pindaian, pesan, sesi
  features/
    auth/
      Login.jsx                  layar login dan akun demo
    dispatcher/                  konsol dispatcher
      Command.jsx                Pusat Keputusan
      Plan.jsx                   Rencana & Skenario
      Track.jsx                  Pelacakan Armada (termasuk CCTV sepanjang rute)
      Drivers.jsx                Pengemudi: tabel, pratinjau, jalur pesan
      DriverPreview.jsx          pratinjau tampilan aplikasi driver
      DataPage.jsx               Data & Validasi
      Resources.jsx              Armada & Vendor
      Report.jsx                 Laporan & Validasi
    driver/
      DriverShell.jsx            shell halaman driver
      MyTasks.jsx                Tugas Saya: stop, berbagi lokasi, laporan masalah
    customer-service/
      CsShell.jsx                shell akun Customer Service
      Tickets.jsx                daftar dan detail tiket, percakapan
    cctv/
      CctvPanel.jsx              panel pemantauan CCTV (pemutar HLS), mode hub dan mode rute
      cctv.js                    kamera per hub, cadangan portal DKI, pencarian kamera sepanjang rute
      cctv-catalog.js            katalog kamera BPJT Jabodetabek
  shared/
    components/
      ui.jsx                     komponen bersama (logo, status, gauge, perbandingan)
      Thread.jsx                 percakapan (tiket dan jalur pesan)
    map/
      useBasemap.js              peta vektor MapLibre + gedung 3D
    utils/
      util.js                    helper umum (unduh, persen)
  styles/
    base.css, polish.css, lacakin.css, calm.css, track.css, type.css, account.css, responsive.css
                                 type.css memuat skala tipografi tunggal; responsive.css memuat gaya ponsel dan dimuat paling akhir
```

**Teknologi:** React 18, Vite, MapLibre GL (peta vektor OpenFreeMap), hls.js (video CCTV), lucide-react.
Font IBM Plex Sans (teks dan angka) dan IBM Plex Mono (hanya kode/ID).
