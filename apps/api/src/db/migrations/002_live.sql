-- Tahap 4: driver dan Customer Service login lewat server; data lapangan (rencana terbit, posisi, pindaian, pesan,
-- tiket) pindah dari localStorage browser ke database, per perusahaan.

-- role baru. Driver terikat ke satu kendaraan (id kendaraan armada perusahaan), boleh kosong bila belum ditugaskan.
ALTER TABLE app_user DROP CONSTRAINT app_user_role_check;
ALTER TABLE app_user ADD CONSTRAINT app_user_role_check CHECK (role IN ('dispatcher', 'driver', 'cs'));
ALTER TABLE app_user ADD COLUMN vehicle text CHECK (vehicle IS NULL OR length(vehicle) BETWEEN 1 AND 64);
ALTER TABLE app_user ADD CONSTRAINT app_user_vehicle_role CHECK (vehicle IS NULL OR role = 'driver');
ALTER TABLE app_user ADD COLUMN created_by bigint REFERENCES app_user(id);

-- rencana yang dipublikasikan dispatcher ke Aplikasi Driver (satu per perusahaan, yang terbaru)
CREATE TABLE live_plan (
  company_id  text PRIMARY KEY REFERENCES company(id),
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- posisi dan status terakhir tiap driver (dihapus saat driver berhenti berbagi lokasi)
CREATE TABLE driver_status (
  company_id  text NOT NULL REFERENCES company(id),
  driver_id   bigint NOT NULL REFERENCES app_user(id),
  data        jsonb NOT NULL,
  ts          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, driver_id)
);

-- pindaian status driver (ambil muatan, berangkat, tiba, selesai bongkar): hanya tambah
CREATE TABLE driver_scan (
  id          bigserial PRIMARY KEY,
  company_id  text NOT NULL REFERENCES company(id),
  driver_id   bigint NOT NULL REFERENCES app_user(id),
  data        jsonb NOT NULL,
  ts          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX driver_scan_recent ON driver_scan (company_id, ts DESC);

-- jalur pesan dispatcher <-> driver, satu percakapan per driver
CREATE TABLE chat_message (
  id          bigserial PRIMARY KEY,
  company_id  text NOT NULL REFERENCES company(id),
  driver_id   bigint NOT NULL REFERENCES app_user(id),
  author_id   bigint NOT NULL REFERENCES app_user(id),
  data        jsonb NOT NULL,
  ts          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_message_thread ON chat_message (company_id, driver_id, ts DESC);

-- tiket laporan driver (ditangani Customer Service); nomor urut per perusahaan
CREATE TABLE ticket (
  company_id  text NOT NULL REFERENCES company(id),
  n           integer NOT NULL CHECK (n > 0),
  driver_id   bigint NOT NULL REFERENCES app_user(id),
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, n)
);
CREATE INDEX ticket_recent ON ticket (company_id, updated_at DESC);

-- versi rencana terakhir yang sudah diterima tiap driver
CREATE TABLE plan_ack (
  driver_id   bigint PRIMARY KEY REFERENCES app_user(id),
  rev         integer NOT NULL CHECK (rev >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
