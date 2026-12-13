# Deploy Lacakin ke VPS dengan Docker

Untuk pilot mode bayangan: satu VPS, PostgreSQL dan aplikasi di Docker Compose, Caddy di depan untuk HTTPS.
Data pelanggan (order, keputusan, biaya) tetap di server Anda.

## Yang dibutuhkan

- VPS Linux (2 vCPU, 4 GB RAM cukup untuk pilot; tambah 8 GB bila OSRM Jawa ikut jalan) dengan Docker dan plugin Compose.
- Nama domain yang mengarah ke IP VPS (mis. `lacakin.perusahaan.co.id`).
- Port 80 dan 443 terbuka untuk Caddy. Port 8787 dan 5432 **tidak** perlu dibuka ke internet.

## 1. Ambil kode dan isi konfigurasi

```bash
git clone https://github.com/hasbywira90/Lacakin.git && cd Lacakin
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > deploy/.env   # huruf dan angka saja (dipakai di URL koneksi)
cp apps/api/.env.example apps/api/.env
nano apps/api/.env    # isi LLM_API_KEY, TRAFFIC_API_KEY, ROUTING_URL bila dipakai; DATABASE_URL di sini diabaikan Compose
chmod 600 deploy/.env apps/api/.env
```

## 2. Jalankan

```bash
cd deploy                           # semua perintah docker compose di panduan ini dijalankan dari folder deploy/
docker compose up -d --build
docker compose logs -f app          # tunggu "Lacakin API: http://0.0.0.0:8787/api"
```

Migrasi database berjalan otomatis setiap aplikasi mulai. Aplikasi hanya mendengar di `127.0.0.1:8787` pada host.

## 3. Perusahaan dan akun

Tidak ada pendaftaran mandiri. Admin membuat akun di server:

```bash
docker compose exec app node apps/api/scripts/admin.js company add a "PT Nusantara Lintas Logistik"
docker compose exec app node apps/api/scripts/admin.js user add a budi.s "Budi Santoso"
# kata sandi acak 20 karakter tampil sekali: simpan di pengelola kata sandi dan berikan lewat jalur yang aman
docker compose exec app node apps/api/scripts/admin.js user list
docker compose exec app node apps/api/scripts/admin.js user password budi.s     # ganti kata sandi; sesi lama dicabut
docker compose exec app node apps/api/scripts/admin.js user disable budi.s      # menonaktifkan dan mencabut sesi
# akun driver (terikat satu kendaraan) atau CS lewat CLI:
docker compose exec app node apps/api/scripts/admin.js user add a andi "Andi Pratama" driver GO-CDE-01
docker compose exec app node apps/api/scripts/admin.js user add a cs1 "Sari (CS)" cs
```

Akun driver dan CS juga bisa dibuat dispatcher sendiri di konsol: *Pengemudi* → *Kelola akun driver & CS* (kata sandi tampil
sekali; ganti kendaraan, ganti kata sandi, nonaktifkan). Akun dispatcher hanya lewat CLI.

ID perusahaan harus sama dengan berkas data di `packages/core/src/data/companies/` (`a`, `b`, atau perusahaan baru yang ditambahkan di sana),
karena hub, zona, dan klien masih dibaca dari berkas itu.

## 4. HTTPS dengan Caddy

`/etc/caddy/Caddyfile` (Caddy di host, sertifikat Let's Encrypt otomatis):

```
lacakin.perusahaan.co.id {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
```

`deploy/docker-compose.yml` sudah mengisi `TRUST_PROXY=1` (satu proxy di depan) dan `COOKIE_SECURE=1` (cookie sesi hanya lewat HTTPS).
Tanpa HTTPS, login tidak akan bertahan karena browser tidak menyimpan cookie `Secure` di HTTP.

Data langsung untuk driver dan CS memakai Server-Sent Events (`/api/live/stream`, koneksi panjang dengan detak tiap 25 detik).
`reverse_proxy` Caddy langsung meneruskan `text/event-stream` tanpa penyangga, jadi konfigurasi di atas cukup. Bila memakai nginx,
aplikasi sudah mengirim `X-Accel-Buffering: no`; pastikan `proxy_read_timeout` lebih dari 25 detik. Bus pemberitahuan ada di
memori proses, jadi jalankan **satu** instance aplikasi.

## 5. Cadangan database

```bash
# harian, mis. lewat cron pukul 23:30
docker compose exec -T db pg_dump -U lacakin -Fc lacakin > /backup/lacakin-$(date +%F).dump
# pemulihan ke database kosong
docker compose exec -T db pg_restore -U lacakin -d lacakin --clean --if-exists < /backup/lacakin-2026-12-01.dump
```

Simpan cadangan di luar VPS. Jejak keputusan (`audit_log`) tidak bisa diubah atau dihapus lewat aplikasi maupun SQL biasa
(dijaga trigger), jadi cadangan adalah salinan bukti pilot.

## 6. Jarak jalan tanpa pihak ketiga (OSRM sendiri, opsional)

Koordinat tujuan pelanggan sebaiknya tidak dikirim ke server demo publik. Siapkan data jalan Jawa sekali (±30–60 menit),
dari folder `deploy/` (datanya masuk `deploy/osrm/`, diabaikan git):

```bash
mkdir -p osrm && cd osrm
wget https://download.geofabrik.de/asia/indonesia/java-latest.osm.pbf
docker run --rm -t -v "$PWD:/data" ghcr.io/project-osrm/osrm-backend osrm-extract -p /opt/car.lua /data/java-latest.osm.pbf
docker run --rm -t -v "$PWD:/data" ghcr.io/project-osrm/osrm-backend osrm-partition /data/java-latest.osrm
docker run --rm -t -v "$PWD:/data" ghcr.io/project-osrm/osrm-backend osrm-customize /data/java-latest.osrm
cd .. && docker compose --profile osrm up -d
```

Lalu `ROUTING_URL=http://osrm:5000` di `apps/api/.env` dan `docker compose up -d app`.

## 7. Memperbarui

```bash
git pull && docker compose up -d --build      # dari folder deploy/
```

## Yang belum ada (sengaja)

- Belum ada login dengan email, pemulihan kata sandi mandiri, peran admin di aplikasi, atau Content-Security-Policy.
- Batas percobaan login dan bus pemberitahuan SSE disimpan di memori proses; cukup untuk satu instance aplikasi.
