-- =============================================================================
-- Migration : family_invitations (M2)
-- Target    : staging jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) SAJA
-- Dasar     : docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md revisi 8 (final)
--             §2 (lokasi schema), §3.2 (G1–G6), §4.3, §4.3.1, §4.3.2, §4.3.3,
--             §5, §6, §11 (M2), K1, K2, K4, K15, Q4-A
-- Verifikasi: supabase/verification/<versi>_family_invitations.sql (SELECT saja),
--             <versi> = versi yang diberikan server saat apply_migration
--             (supabase/README.md langkah 5). Isi file ini sengaja tidak
--             menyebut versinya sendiri agar tetap identik dengan catatan server.
-- Prasyarat : 20261206091344_security_baseline (A3), 20261206122403_family_core (M1)
--
-- Transaksi: apply_migration menjalankan seluruh file ini dalam satu transaksi
-- dan mencatat versinya di supabase_migrations.schema_migrations dalam transaksi
-- yang sama. File ini sengaja TANPA BEGIN/COMMIT eksplisit (sama dengan A3 dan
-- M1): COMMIT di dalam file akan menutup transaksi itu lebih awal. Bila satu
-- pernyataan gagal, seluruh migration batal.
--
-- Isi (skema saja, §11 M2):
--   * internal.family_invitations   (§4.3, §4.3.3)
--   * internal.invitation_attempts  (§4.3.1)
--   * internal.invitation_user_state (§4.3.1, §4.3.2 langkah 1)
--   beserta CHECK, FK, index, RLS tanpa policy, dan REVOKE G1/G3.
--
-- Tidak ada di M2 (sesuai §11):
--   * RPC create_invitation, list_invitations, revoke_invitation,
--     accept_invitation → M6 (family_rpc). Logika rate limit, cooldown,
--     urutan pemeriksaan, pembandingan email Auth, dan audit ada di RPC itu;
--   * audit_log dan internal.write_audit → M3;
--   * job retensi 90 hari → M11.
--
-- Tidak ada: grant untuk anon, authenticated, atau service_role; policy RLS;
-- fungsi; trigger; publikasi realtime (G6); FORCE ROW LEVEL SECURITY.
-- Tidak ada perubahan objek M1. Tidak ada DROP, TRUNCATE, DELETE, ALTER ROLE.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. internal.family_invitations (§4.3, K1, K2, K4, K15)
--
--   * code_hash: sha256 hex dari kode; kode asli tidak pernah disimpan.
--   * invited_email: wajib, disimpan dalam bentuk norm(e) = lower(btrim(e))
--     (§4.3.3). CHECK di bawah menolak bentuk yang belum ternormalisasi.
--   * role: hanya 'member'; owner tidak bisa diundang.
--   * expires_at: default 72 jam, maksimum 168 jam (K15), dan harus setelah
--     created_at (§4.3); tidak ada batas minimum.
--     Konsistensi default dengan created_at: kedua default memakai now(), yang
--     bernilai sama sepanjang satu transaksi, sehingga bila created_at dan
--     expires_at sama-sama memakai default, expires_at - created_at tepat
--     72 jam. Default kolom tidak bisa merujuk kolom lain; bila created_at
--     diisi eksplisit tanpa expires_at, default tetap dihitung dari now() dan
--     hanya dibatasi CHECK ttl_range. Konvensi §4: waktu diisi server, jadi
--     RPC (M6) tidak mengisi created_at secara eksplisit.
--   * Paling banyak satu dari accepted_at / revoked_at terisi.
--   * mismatch_count / mismatch_window_start / cooldown_until: cooldown per
--     undangan (mekanisme C, §4.3.1). Undangan tidak pernah dicabut otomatis
--     (Q4-A); revoked_* hanya diisi revoke_invitation (M6).
--   * created_by / accepted_by / revoked_by tanpa FK: K19 hanya menetapkan FK
--     pada kolom yang ditandai di data dictionary (§4.1, §4.2, §4.5).
-- -----------------------------------------------------------------------------
create table internal.family_invitations (
  id                    uuid        not null default gen_random_uuid(),
  family_id             uuid        not null,
  code_hash             text        not null,
  invited_email         text        not null,
  role                  text        not null default 'member',
  created_by            uuid        not null,
  created_at            timestamptz not null default now(),
  expires_at            timestamptz not null default (now() + interval '72 hours'),
  accepted_by           uuid        null,
  accepted_at           timestamptz null,
  revoked_by            uuid        null,
  revoked_at            timestamptz null,
  mismatch_count        smallint    not null default 0,
  mismatch_window_start timestamptz null,
  cooldown_until        timestamptz null,

  constraint family_invitations_pkey primary key (id),
  constraint family_invitations_code_hash_key unique (code_hash),
  constraint family_invitations_code_hash_format
    check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint family_invitations_invited_email_normalized
    check (invited_email = lower(btrim(invited_email))),
  constraint family_invitations_invited_email_length
    check (char_length(invited_email) between 3 and 254),
  constraint family_invitations_invited_email_format
    check (invited_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  constraint family_invitations_role_valid
    check (role in ('member')),
  constraint family_invitations_ttl_range
    check (expires_at > created_at
       and expires_at <= created_at + interval '168 hours'),
  constraint family_invitations_single_outcome
    check (accepted_at is null or revoked_at is null),
  constraint family_invitations_mismatch_count_range
    check (mismatch_count between 0 and 5),
  constraint family_invitations_family_id_fkey
    foreign key (family_id) references public.families (id)
);

-- Undangan belum diterima dan belum dicabut, per keluarga (§4.3)
create index family_invitations_open_family_idx
  on internal.family_invitations (family_id)
  where accepted_at is null and revoked_at is null;

-- Undangan belum diterima dan belum dicabut, per (keluarga, email) (§4.3).
-- Sengaja TIDAK UNIQUE: kedaluwarsa bergantung pada now() dan tidak bisa masuk
-- predikat index. Larangan dua undangan aktif ke email yang sama ditegakkan
-- create_invitation di bawah lock_family (§4.3.3, M6).
create index family_invitations_open_email_idx
  on internal.family_invitations (family_id, invited_email)
  where accepted_at is null and revoked_at is null;


-- -----------------------------------------------------------------------------
-- 2. internal.invitation_attempts (§4.3.1, log percobaan)
--
--   * user_id = auth.uid() pemanggil, tanpa FK (log keamanan).
--   * invitation_id terisi hanya bila kode cocok dengan undangan. Tanpa FK:
--     log keamanan berumur 90 hari (retensi M11) dan tidak boleh menghalangi
--     atau bergantung pada siklus hidup baris undangan.
--   * Tidak menyimpan kode undangan atau email.
--   * id identity: sequence-nya ikut dicabut haknya (§3.2 langkah 6).
-- -----------------------------------------------------------------------------
create table internal.invitation_attempts (
  id            bigint      generated always as identity,
  user_id       uuid        not null,
  invitation_id uuid        null,
  attempted_at  timestamptz not null default now(),
  result        text        not null,
  counted       boolean     not null,

  constraint invitation_attempts_pkey primary key (id),
  constraint invitation_attempts_result_valid
    check (result in ('accepted', 'invalid_code', 'email_mismatch', 'email_unverified',
                      'expired', 'revoked', 'used', 'family_archived', 'already_member',
                      'already_in_family', 'rate_limited', 'cooldown'))
);

-- Rate limit per user (mekanisme A, jendela geser 60 menit)
create index invitation_attempts_user_counted_idx
  on internal.invitation_attempts (user_id, attempted_at desc)
  where counted;

-- Ringkasan percobaan per undangan untuk list_invitations
create index invitation_attempts_invitation_idx
  on internal.invitation_attempts (invitation_id, attempted_at desc)
  where invitation_id is not null;


-- -----------------------------------------------------------------------------
-- 3. internal.invitation_user_state (§4.3.1, §4.3.2 langkah 1)
--
--   * Satu baris per user: titik serialisasi (select ... for update) dan status
--     cooldown per user (mekanisme B).
--   * user_id tanpa FK (§2, diagram: "tanpa FK").
--   * updated_at tanpa default (data dictionary §4.3.1 tidak menetapkan
--     default); penulis (RPC M6) wajib mengisinya.
-- -----------------------------------------------------------------------------
create table internal.invitation_user_state (
  user_id           uuid        not null,
  fail_count        smallint    not null default 0,
  fail_window_start timestamptz null,
  cooldown_until    timestamptz null,
  suppressed_count  integer     not null default 0,
  updated_at        timestamptz not null,

  constraint invitation_user_state_pkey primary key (user_id),
  constraint invitation_user_state_fail_count_range
    check (fail_count between 0 and 5)
);


-- -----------------------------------------------------------------------------
-- 4. Privilege dan RLS (templat K9 §3.2, G1, G3, T10)
--
--   (1) REVOKE ALL dari PUBLIC/anon/authenticated/service_role pada ketiga
--       tabel dan sequence identity. Schema internal tidak punya default
--       privileges untuk role API, tetapi pencabutan tetap ditulis eksplisit (D3).
--   (2) ENABLE ROW LEVEL SECURITY eksplisit (ensure_rls tidak menjangkau
--       internal, T10).
--   (3)(4) Tidak ada GRANT dan tidak ada policy: ketiga tabel hanya diakses
--       lewat RPC SECURITY DEFINER milik postgres (M6). §5: "tidak terekspos".
--   Pemilik postgres (D4): tabel dibuat oleh role yang menjalankan migration;
--   ALTER ... OWNER TO postgres menegaskannya.
-- -----------------------------------------------------------------------------
alter table internal.family_invitations    owner to postgres;
alter table internal.invitation_attempts   owner to postgres;
alter table internal.invitation_user_state owner to postgres;

revoke all on table internal.family_invitations    from public, anon, authenticated, service_role;
revoke all on table internal.invitation_attempts   from public, anon, authenticated, service_role;
revoke all on table internal.invitation_user_state from public, anon, authenticated, service_role;
revoke all on sequence internal.invitation_attempts_id_seq from public, anon, authenticated, service_role;

alter table internal.family_invitations    enable row level security;
alter table internal.invitation_attempts   enable row level security;
alter table internal.invitation_user_state enable row level security;
