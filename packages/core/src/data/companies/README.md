# Perusahaan demo

Satu berkas per perusahaan. Ubah data satu perusahaan hanya di berkasnya sendiri; yang lain tidak ikut berubah.

| Berkas | Perusahaan | Wilayah | Akun demo | Dokumen LAKA |
|---|---|---|---|---|
| `a.js` | PT Nusantara Lintas Logistik | Jabodetabek | cs / driver (budi, siti, ...) | `knowledge/perusahaan-a/` |
| `b.js` | PT Parahyangan Kargo Mandiri | Bandung Raya | cs-b / driver (asep, ujang, ...) | `knowledge/perusahaan-b/` |

Tiap berkas memuat: meta (nama, pusat peta, provinsi BMKG, kode PetaBencana), hub, zona, klien, armada, vendor, driver, akun,
pembuat order, titik demo CCTV AI (`cvDemo`), titik demo hujan dan banjir (`wxDemo`), dan kamera CCTV per hub (`cctvByHub`).

Yang dipakai bersama: solver, asumsi biaya (`K` di `solver.js`), tampilan, dan agen LAKA.
Satu tab memegang satu perusahaan, dipilih saat login (`sessionStorage`); data lokal (rencana, tiket, pesan) diberi awalan
`lacakin.<id>.` sehingga tidak bercampur. Menambah perusahaan ketiga: salin `b.js`, daftarkan di `../data.js` (`COMPANIES`), buat `knowledge/perusahaan-<id>/` di akar repo,
lalu daftarkan perusahaan dan akun dispatcher-nya di server: `npm run admin -- company add <id> "<nama>"` dan `user add`.
