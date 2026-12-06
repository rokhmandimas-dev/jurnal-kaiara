-- =============================================================================
-- Migration : security_baseline
-- Target    : staging jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) SAJA
-- Dasar     : PHASE-0-VERIFICATION.md Lampiran C.4 (lapisan D1, D2, D4; temuan F1)
--             PHASE-0-STAGING-AUDIT.md §7.1, §7.2, §7.5
-- Verifikasi: supabase/verification/20261206084847_security_baseline.sql (SELECT saja)
--
-- Migration ini harus diterapkan SEBELUM fungsi atau prosedur apa pun dibuat
-- oleh migration berikutnya. Isinya hanya pencabutan hak dan satu schema kosong;
-- tidak ada tabel, fungsi, trigger, event trigger, bucket, atau policy baru.
--
-- Batas keamanan umum (berlaku untuk seluruh file):
--   * Role `postgres` (pemilik objek, SQL Editor) dan `supabase_admin` tetap dapat
--     melewati semua lapisan ini. Ini batas perlindungan terhadap administrator
--     yang sudah diterima di Lampiran C.4.
--   * Migration ini tidak menyentuh objek milik `supabase_admin`; default
--     privileges milik role itu tidak dapat diubah oleh `postgres` (temuan F2).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Default privileges global untuk role pembuat `postgres` (lapisan D2, F1)
--
-- Tujuan:
--   PostgreSQL secara bawaan memberi EXECUTE kepada PUBLIC untuk setiap fungsi
--   dan prosedur baru. Default per schema tidak dapat mencabutnya (temuan F1,
--   dibuktikan di staging oleh public.rls_auto_enable(), audit §7.1–7.2).
--   Pencabutan global dengan FOR ROLE postgres membuat setiap fungsi/prosedur
--   baru milik `postgres`, di schema mana pun, tidak lagi otomatis dapat
--   dieksekusi oleh PUBLIC (dan karenanya oleh anon/authenticated/service_role
--   yang hanya mewarisinya dari PUBLIC).
--
-- Cakupan:
--   * `ON FUNCTIONS` juga berlaku untuk prosedur.
--   * Hanya objek yang dibuat SETELAH perintah ini, dan hanya yang dibuat oleh
--     `postgres`. Fungsi yang sudah ada tidak berubah.
--   * Tidak ada pencabutan global tambahan dari anon/authenticated/service_role:
--     audit staging menunjukkan tidak ada entri global di pg_default_acl
--     (Lampiran C.4 D2 hanya mensyaratkannya bila entri seperti itu ada).
--
-- Konsekuensi yang disengaja (prinsip tolak secara default):
--   Setiap RPC di schema `public` nantinya WAJIB diberi
--   `GRANT EXECUTE ... TO authenticated` secara eksplisit di migration-nya.
-- -----------------------------------------------------------------------------
alter default privileges for role postgres
  revoke execute on functions from public;


-- -----------------------------------------------------------------------------
-- 2. Cabut EXECUTE pada public.rls_auto_enable() (audit staging §7.1)
--
-- Tujuan:
--   Fungsi SECURITY DEFINER milik `postgres` ini (dipakai event trigger
--   `ensure_rls`) masih memakai ACL bawaan sehingga PUBLIC dapat
--   mengeksekusinya; advisor melaporkannya dapat dipanggil lewat
--   /rest/v1/rpc/rls_auto_enable oleh anon dan authenticated (lint 0028/0029).
--
-- Batas:
--   * Fungsi dan event trigger `ensure_rls` TIDAK diubah atau dihapus; yang
--     dicabut hanya hak EXECUTE role API. Pemilik (`postgres`) tetap memiliki
--     EXECUTE secara implisit.
--   * Fungsi bertipe event_trigger tidak dapat dipanggil langsung sebagai fungsi
--     biasa, jadi dampak praktis celah ini diperkirakan rendah; pencabutan tetap
--     dilakukan agar allowlist SECURITY DEFINER (lapisan D5/D6) bersih.
--   * service_role tidak disebut: ia tidak punya grant eksplisit pada fungsi ini
--     dan hanya mewarisi EXECUTE dari PUBLIC, yang dicabut di sini.
-- -----------------------------------------------------------------------------
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 3. Schema `internal` tanpa akses untuk role API (lapisan D1, D4)
--
-- Tujuan:
--   Wadah objek pemeliharaan (pengosongan snapshot audit, pemulihan admin)
--   yang tidak boleh dapat dirujuk oleh klien. Tanpa USAGE pada schema, objek
--   di dalamnya tidak dapat dirujuk walaupun suatu saat ada hak EXECUTE/SELECT
--   yang terlewat (lapisan utama D1).
--
-- Rincian:
--   * AUTHORIZATION postgres: pemilik schema dipaksa `postgres` (aturan D4),
--     apa pun role yang menjalankan migration.
--   * Sengaja TANPA "IF NOT EXISTS": schema ini belum ada di staging (audit §7.5).
--     Jika ternyata sudah ada (mungkin dengan pemilik atau ACL lain), migration
--     harus gagal dan diperiksa, bukan dilewati diam-diam.
--   * REVOKE dari anon, authenticated, dan service_role mengikuti rumusan D1.
--     Pada schema baru, role-role ini tidak memiliki hak (tidak ada default
--     privileges ON SCHEMAS di staging), sehingga baris ini bersifat penegasan
--     dan aman bila diulang.
--   * `internal` TIDAK didaftarkan sebagai "Exposed schema" Data API; itu
--     pengaturan dashboard, bukan bagian migration ini.
-- -----------------------------------------------------------------------------
create schema internal authorization postgres;

revoke all on schema internal from public, anon, authenticated, service_role;

comment on schema internal is
  'Objek pemeliharaan Jurnal Kaiara (pengosongan snapshot audit, pemulihan admin). '
  'Tanpa akses untuk PUBLIC/anon/authenticated/service_role; tidak diekspos ke Data API. '
  'Setiap objek baru wajib disertai REVOKE eksplisit (Lampiran C.4 D3).';
