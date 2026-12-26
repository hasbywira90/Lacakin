# Deploy Lacakin ke VPS dengan Docker

Untuk pilot mode bayangan: satu VPS, PostgreSQL dan aplikasi di Docker Compose, Caddy di depan untuk HTTPS.
Data pelanggan (order, keputusan, biaya) tetap di server Anda.

## Yang dibutuhkan

- VPS Linux (2 vCPU, 4 GB RAM cukup untuk pilot; OSRM butuh lebih, lihat bagian 6) dengan Docker dan plugin Compose.
- Nama domain yang mengarah ke IP VPS (mis. `lacakin.perusahaan.co.id`).
- Port 80 dan 443 terbuka untuk Caddy. Bila keduanya sudah dipakai proxy aplikasi lain, tumpangkan Lacakin ke proxy itu (bagian 4). Port 8787 dan 5432 **tidak** perlu dibuka ke internet.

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
docker compose logs -f lacakin      # tunggu "Lacakin API: http://0.0.0.0:8787/api"
```

Migrasi database berjalan otomatis setiap aplikasi mulai. Aplikasi hanya mendengar di `127.0.0.1:8787` pada host.

## 3. Perusahaan dan akun

Tidak ada pendaftaran mandiri. Admin membuat akun di server:

```bash
docker compose exec lacakin node apps/api/scripts/admin.js company add a "PT Nusantara Lintas Logistik"
docker compose exec lacakin node apps/api/scripts/admin.js user add a budi.s "Budi Santoso"
# kata sandi acak 20 karakter tampil sekali: simpan di pengelola kata sandi dan berikan lewat jalur yang aman
docker compose exec lacakin node apps/api/scripts/admin.js user list
docker compose exec lacakin node apps/api/scripts/admin.js user password budi.s     # ganti kata sandi; sesi lama dicabut
docker compose exec lacakin node apps/api/scripts/admin.js user disable budi.s      # menonaktifkan dan mencabut sesi
# akun driver (terikat satu kendaraan) atau CS lewat CLI:
docker compose exec lacakin node apps/api/scripts/admin.js user add a andi "Andi Pratama" driver GO-CDE-01
docker compose exec lacakin node apps/api/scripts/admin.js user add a cs1 "Sari (CS)" cs
```

Akun driver dan CS juga bisa dibuat dispatcher sendiri di konsol: *Pengemudi* → *Kelola akun driver & CS* (kata sandi tampil
sekali; ganti kendaraan, ganti kata sandi, nonaktifkan). Akun dispatcher hanya lewat CLI.

ID perusahaan bebas: 1–32 karakter huruf kecil, angka, atau tanda minus (`a` di atas hanya contoh).

Konsol masih kosong setelah login pertama. Dispatcher mengunggah data induk di *Data & Validasi* → *Data induk*, berurutan:
hub, klien, lokasi pelanggan, armada, lalu vendor. Template ada di halaman itu, dan contoh berisi data fiktif ada di
[data-simulasi/](data-simulasi/README.md). Kode kendaraan pada akun driver harus sama dengan kode di data armada.

## 4. HTTPS dengan Caddy

### Port 80/443 masih kosong: Caddy di host

`/etc/caddy/Caddyfile` (Caddy di host, sertifikat Let's Encrypt otomatis):

```
lacakin.perusahaan.co.id {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
```

### Port 80/443 sudah dipakai proxy di container lain

Jangan pasang Caddy kedua. Dari dalam container, `127.0.0.1` adalah container itu sendiri, jadi proxy dan Lacakin harus berada
di network Docker yang sama. Cari nama network dan letak Caddyfile (ganti `<container-caddy>`):

```bash
docker inspect <container-caddy> --format '{{range $k,$v := .NetworkSettings.Networks}}network: {{$k}}{{println}}{{end}}{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
```

Tambahkan ke `deploy/.env`, lalu jalankan ulang `docker compose up -d` dari `deploy/`:

```
COMPOSE_FILE=docker-compose.yml:docker-compose.proxy.yml
PROXY_NETWORK=<nama network dari perintah di atas>
```

Tambahkan blok ini ke Caddyfile proxy yang sudah ada:

```
lacakin.perusahaan.co.id {
	encode gzip
	reverse_proxy lacakin:8787
}
```

Periksa dan muat ulang tanpa mematikan situs lain:

```bash
docker exec <container-caddy> caddy validate --config /etc/caddy/Caddyfile
docker exec <container-caddy> caddy reload --config /etc/caddy/Caddyfile
```

### Berlaku untuk keduanya

`deploy/docker-compose.yml` sudah mengisi `TRUST_PROXY=1` (satu proxy di depan) dan `COOKIE_SECURE=1` (cookie sesi hanya lewat HTTPS).
Tanpa HTTPS, login tidak akan bertahan karena browser tidak menyimpan cookie `Secure` di HTTP.

Data langsung untuk driver dan CS memakai Server-Sent Events (`/api/live/stream`, koneksi panjang dengan detak tiap 25 detik).
`reverse_proxy` Caddy langsung meneruskan `text/event-stream` tanpa penyangga, jadi konfigurasi di atas cukup. Bila memakai nginx,
aplikasi sudah mengirim `X-Accel-Buffering: no`; pastikan `proxy_read_timeout` lebih dari 25 detik. Bus pemberitahuan ada di
memori proses, jadi jalankan **satu** instance aplikasi.

## 5. Cadangan database dan dokumen

```bash
# harian, mis. lewat cron pukul 23:30
docker compose exec -T db pg_dump -U lacakin -Fc lacakin > /backup/lacakin-$(date +%F).dump
docker compose exec -T lacakin tar -C /app -cf - knowledge > /backup/lacakin-knowledge-$(date +%F).tar   # dokumen LAKA
# pemulihan ke database kosong
docker compose exec -T db pg_restore -U lacakin -d lacakin --clean --if-exists < /backup/lacakin-2026-12-01.dump
docker compose exec -T lacakin tar -C /app -xf - < /backup/lacakin-knowledge-2026-12-01.tar
```

### Cadangan otomatis

`deploy/vps/lacakin-backup` membuat dan memeriksa kedua cadangan di atas, menyimpannya ±2 minggu di `/var/backups/lacakin/`, dan
mencatat hasilnya di `backup.log` di folder itu. Pasang di VPS (repo di `/root/Lacakin`; 16:30 UTC = 23:30 WIB):

```bash
install -m 700 /root/Lacakin/deploy/vps/lacakin-{backup,drive-login} /usr/local/sbin/
printf 'SHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n30 16 * * * root lacakin-backup >/dev/null 2>&1\n' > /etc/cron.d/lacakin-backup
```

Dokumennya terkompresi (`.tar.gz`), jadi pemulihannya memakai `tar -C /app -xzf -`. Bila rclone di VPS punya remote bernama `gdrive`,
cadangan juga disalin ke folder `Lacakin-Backup` di Google Drive dan disimpan 60 hari. Isinya tidak dienkripsi: jangan bagikan folder itu.

Menghubungkan Google Drive (sekali saja; pasang rclone dari https://rclone.org/downloads/ dulu):

1. Di Google Cloud Console: buat project, aktifkan *Google Drive API*, isi *Branding* tanpa logo (beranda dan kebijakan privasi wajib;
   halamannya ada di `https://<domain>/privasi-backup.html`), lalu *Audience* → **Publish app**. Status *Testing* membuat izin hangus tiap 7 hari.
2. *Clients* → *Create client* → **Desktop app**, simpan Client ID dan secret.
3. Dari laptop: `ssh -t -p <port> -L 53682:127.0.0.1:53682 root@<host> lacakin-drive-login`, lalu buka link yang muncul di browser laptop.

Simpan cadangan di luar VPS. Jejak keputusan (`audit_log`) tidak bisa diubah atau dihapus lewat aplikasi maupun SQL biasa
(dijaga trigger), jadi cadangan adalah salinan bukti pilot.

## 6. Jarak jalan tanpa pihak ketiga (OSRM sendiri, opsional)

Koordinat tujuan pelanggan sebaiknya tidak dikirim ke server demo publik. Siapkan data jalan Jawa sekali (±30–60 menit),
dari folder `deploy/` (datanya masuk `deploy/osrm/`, diabaikan git). `osrm-extract` untuk seluruh Jawa butuh ±8–10 GB RAM;
di VPS 8 GB, potong petanya dulu ([panduan-backend.md](panduan-backend.md) bagian 10) atau siapkan di mesin lain lalu salin hasilnya:

```bash
OSRM=ghcr.io/project-osrm/osrm-backend@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b   # sama dengan docker-compose.yml
mkdir -p osrm && cd osrm
wget https://download.geofabrik.de/asia/indonesia/java-latest.osm.pbf
docker run --rm -t -v "$PWD:/data" $OSRM osrm-extract -p /opt/car.lua /data/java-latest.osm.pbf
docker run --rm -t -v "$PWD:/data" $OSRM osrm-partition /data/java-latest.osrm
docker run --rm -t -v "$PWD:/data" $OSRM osrm-customize /data/java-latest.osrm
```

Tambahkan ke `deploy/.env` (untuk peta Jawa bagian barat dari panduan-backend.md: `OSRM_MAP=jabar`, cukup `OSRM_MEM=2g`):

```
COMPOSE_PROFILES=osrm
OSRM_MAP=java-latest
```

Lalu `ROUTING_URL=http://osrm:5000` di `apps/api/.env` dan `docker compose up -d` dari `deploy/`.

Titik yang lebih dari 2 km dari jalan terdekat di peta dianggap di luar area: jaraknya memakai garis lurus x 1,3 dan order-nya disebut di
*Data & Validasi*. Bila peta disiapkan di mesin lain, salin semua berkas `<nama>.osrm.*` ke `deploy/osrm/`.

## 7. Memperbarui

Manual, dari folder `deploy/`:

```bash
git pull && docker compose up -d --build
```

### Otomatis dari `main` (CI/CD)

`.github/workflows/ci.yml` menjalankan semua test dan build untuk setiap push dan pull request. Push ke `main` yang lolos dipasang ke VPS:
GitHub Actions masuk lewat SSH dan memanggil `deploy/vps/lacakin-deploy`, yang membuat cadangan, build, menyalakan versi baru, lalu
memeriksa kesehatannya. Bila gagal, versi sebelumnya dinyalakan lagi dan job di GitHub merah. Skema database tidak ikut mundur, jadi
migrasi harus tetap bisa dipakai versi sebelumnya. Rincian ada di `/var/log/lacakin-deploy.log` di VPS, bukan di log Actions.

Penyiapan sekali saja (repo di `/root/Lacakin`, `lacakin-backup` dari bagian 5 sudah terpasang):

1. `install -m 700 /root/Lacakin/deploy/vps/lacakin-deploy /usr/local/sbin/`
2. Buat SSH key khusus, lalu tambahkan kunci publiknya ke `/root/.ssh/authorized_keys` dengan awalan
   `command="/usr/local/sbin/lacakin-deploy",restrict`. Key itu hanya bisa memasang commit yang sudah ada di `main`.
3. Isi secret repo: `VPS_HOST`, `VPS_PORT`, `VPS_SSH_KEY` (kunci privat), dan `VPS_KNOWN_HOSTS` (`ssh-keyscan -p <port> <host>`, cocokkan sidik jarinya).

Siapa pun yang bisa push ke `main` menentukan kode dan berkas Compose yang jalan di VPS, jadi setara akses root ke VPS itu.
Skrip di `/usr/local/sbin` sengaja tidak ikut diperbarui otomatis; ulangi `install` bila skripnya berubah.

## Yang belum ada (sengaja)

- Belum ada login dengan email, pemulihan kata sandi mandiri, peran admin di aplikasi, atau Content-Security-Policy.
- Batas percobaan login dan bus pemberitahuan SSE disimpan di memori proses; cukup untuk satu instance aplikasi.
