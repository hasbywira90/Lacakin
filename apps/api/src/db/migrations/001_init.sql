-- Tahap 2: backend minimum untuk mode bayangan. Semua data dipisah per perusahaan (company_id); server selalu memakai
-- perusahaan dari sesi login, tidak pernah dari permintaan browser.

CREATE TABLE company (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,32}$'),
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Hanya dispatcher yang login lewat server di tahap ini (driver dan CS menyusul bersama sinkronisasi waktu nyata).
CREATE TABLE app_user (
  id             bigserial PRIMARY KEY,
  company_id     text NOT NULL REFERENCES company(id),
  username       text NOT NULL CHECK (username ~ '^[a-z0-9._-]{3,40}$'),
  name           text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  role           text NOT NULL CHECK (role IN ('dispatcher')),
  password_hash  text NOT NULL,
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz
);
CREATE UNIQUE INDEX app_user_username ON app_user (username);

-- Token sesi hanya disimpan sebagai hash SHA-256; token aslinya hanya ada di cookie httpOnly.
CREATE TABLE user_session (
  token_hash    text PRIMARY KEY,
  user_id       bigint NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX user_session_user ON user_session (user_id);

-- Pengaturan dan data induk per perusahaan sebagai dokumen JSON (asumsi biaya, bobot skor, ambang tarif, mode bayangan,
-- armada, vendor, master lokasi, buku tarif, tarif klien, keputusan nyata). Daftar kunci yang boleh: DOC_KEYS di apps/api/src/modules/settings/settings.service.js.
CREATE TABLE company_doc (
  company_id  text NOT NULL REFERENCES company(id),
  key         text NOT NULL,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  bigint REFERENCES app_user(id),
  PRIMARY KEY (company_id, key)
);

-- Order harian. Setiap unggahan disimpan (tidak ditimpa); yang berlaku untuk satu hari adalah unggahan terakhir.
CREATE TABLE order_upload (
  id           bigserial PRIMARY KEY,
  company_id   text NOT NULL REFERENCES company(id),
  day          date NOT NULL,
  source_name  text NOT NULL,
  simulated    boolean NOT NULL,
  n_orders     integer NOT NULL,
  orders       jsonb NOT NULL,
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  uploaded_by  bigint REFERENCES app_user(id)
);
CREATE INDEX order_upload_day ON order_upload (company_id, day, id DESC);

-- decision_record: rekomendasi vs patokan per order per hari (packages/core/src/pricing/savings.js). Satu baris per (perusahaan, id);
-- diperbarui saat patokan (keputusan nyata) masuk belakangan. Hanya catatan simulasi yang boleh dihapus.
CREATE TABLE decision_record (
  company_id  text NOT NULL REFERENCES company(id),
  id          text NOT NULL,
  day         date NOT NULL,
  order_id    text NOT NULL,
  simulated   boolean NOT NULL,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id)
);
CREATE INDEX decision_record_day ON decision_record (company_id, day);

-- Jejak keputusan: HANYA TAMBAH. Trigger di bawah menolak UPDATE, DELETE, dan TRUNCATE.
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  company_id  text NOT NULL REFERENCES company(id),
  at          timestamptz NOT NULL DEFAULT now(),
  user_id     bigint REFERENCES app_user(id),
  who         text NOT NULL,
  scenario    text,
  text        text NOT NULL,
  reason      text,
  extra       jsonb
);
CREATE INDEX audit_log_company ON audit_log (company_id, id DESC);

CREATE FUNCTION audit_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log hanya boleh ditambah (%)', TG_OP;
END $$;
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
