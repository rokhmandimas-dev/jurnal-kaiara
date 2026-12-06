# Phase 0 — Audit Teknis Staging Supabase (Jurnal Kaiara Cloud Sync)

| | |
|---|---|
| Tanggal audit | 2026-12-06 |
| Project target | `jurnal-kaiara-staging` — ID `qndvbiwooqaqbsfixrqi` — region Singapore |
| Organisasi | "Jurnal Kaiara" (`kctnhqwjkfkuyyskkmoa`) |
| Dokumen induk | `docs/cloud-sync/PHASE-0-VERIFICATION.md` (commit f1e3659) — arsitektur & keputusan D1–D8 |
| Sifat audit | **Read-only.** Tidak ada resource dibuat/diubah/dihapus, tidak ada migration, tidak ada extension diinstal, tidak ada Edge Function di-deploy, tidak ada DDL/DML. |
| Status akhir | **CONDITIONAL GO** untuk Phase 1 (lihat §9) |

---

## 0. Metode dan klasifikasi bukti

**Tool yang dipakai (semua read-only):** `get_organization`, `get_project`, `list_extensions`,
`list_migrations`, `list_edge_functions`, `get_issues`, `get_advisors (performance)`,
`search_docs` (dokumentasi resmi supabase.com), dan `execute_sql` **hanya untuk `SELECT`
ke katalog sistem** (`pg_settings`, `pg_roles`, `pg_default_acl`, `pg_namespace`,
`pg_publication`, `pg_event_trigger`, `pg_proc`, `storage.buckets`, `auth.users` count).

Catatan: konektor MCP Supabase **tidak** berjalan dalam mode read-only (tool tulis seperti
`apply_migration`, `deploy_edge_function`, `pause_project` ikut terekspos). Tool tersebut
tidak dipanggil sama sekali.

**Label bukti yang dipakai di laporan ini:**

| Label | Arti |
|---|---|
| **[FAKTA-STAGING]** | Diamati langsung pada project staging melalui tool di atas. |
| **[FAKTA-DOCS]** | Dinyatakan dokumentasi resmi Supabase (URL disebut). Belum diuji pada staging. |
| **[ASUMSI]** | Inferensi teknis yang masuk akal tetapi belum dibuktikan. |
| **[BELUM PASTI]** | Tidak dapat dipastikan tanpa operasi tulis atau akses dashboard. |

**Status per persyaratan:**
- **PASS** — persyaratan terpenuhi berdasarkan fakta staging dan/atau dokumentasi resmi.
- **FAIL** — persyaratan tidak terpenuhi pada kondisi sekarang (disertai solusi).
- **NEEDS VERIFICATION** — hanya bisa dibuktikan dengan uji fungsional (operasi tulis) yang
  dilarang di Phase 0.

**Tidak ada hasil uji yang dikarang.** Semua uji di Lampiran A dokumen induk tetap berstatus
NEEDS TESTING; tidak satu pun dijalankan di audit ini.

---

## 1. Organisasi, plan, dan batas penggunaan

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 1.1 | Plan organisasi teridentifikasi | [FAKTA-STAGING] `plan = free`, `tier_free` | **PASS** |
| 1.2 | Project sehat & versi Postgres mendukung desain | [FAKTA-STAGING] `ACTIVE_HEALTHY`, PostgreSQL **17.12** (aarch64) | **PASS** |
| 1.3 | Project bersih (tidak ada state lama yang bentrok) | [FAKTA-STAGING] migrations: 0, Edge Functions: 0, buckets: 0, `auth.users`: 0, schema `internal` belum ada | **PASS** |
| 1.4 | Ukuran database cukup | [FAKTA-DOCS] Free: **500 MB database size** → project masuk **read-only mode** bila terlampaui; project baru sudah memakai ~40–60 MB ([database-size](https://supabase.com/docs/guides/platform/database-size)) | **PASS** (dengan pemantauan, lihat §1-a) |
| 1.5 | Storage media 1 GB (D2) | [FAKTA-DOCS] Free: Storage 1 GB | **PASS** (sesuai D2) |
| 1.6 | Egress | [FAKTA-DOCS] Free: **5 GB uncached + 5 GB cached** per bulan, kuota gabungan semua layanan; lewat kuota → notifikasi + grace period (Fair Use) ([egress](https://supabase.com/docs/guides/platform/manage-your-usage/egress)) | **PASS** (dengan budget D3) |
| 1.7 | Usage aktual organisasi saat ini | [BELUM PASTI] tidak ada tool read-only untuk usage dashboard | **NEEDS VERIFICATION** (cek manual: Dashboard → Organization → Usage) |

**§1-a Catatan 500 MB.** Yang tumbuh di DB adalah metadata (entri, tombstone metadata-only,
`media_objects`, audit log). Audit snapshot (before/after JSON) adalah komponen terbesar dan
memang dibatasi oleh purge 12 bulan. [ASUMSI] Untuk satu keluarga, metadata jauh di bawah
500 MB. Solusi tanpa mengubah desain: tambah metrik `pg_database_size()` ke panel admin
owner dan peringatan pada 80% (sejalan dengan pola peringatan retensi media 80%).

**§1-b Egress vs D3.** 5 GB/bulan uncached = batas efektif unduhan media antar perangkat.
Contoh [ASUMSI]: 3 perangkat × seluruh media 1 GB sekali unduh = ~3 GB. Ini muat, tetapi
re-download berulang (cache dihapus browser) dapat menembusnya. D3 (auto-save media yang
sudah diunduh + egress budget) **wajib**, bukan opsional.

---

## 2. pg_cron dan purge audit snapshot

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 2.1 | pg_cron tersedia | [FAKTA-STAGING] `pg_cron 1.6.4` **available, belum diinstal**; `pg_cron` ada di `shared_preload_libraries` | **PASS** (tersedia) |
| 2.2 | Mode eksekusi diketahui | [FAKTA-STAGING] `cron.use_background_workers = off` → mode **libpq** (koneksi ke `cron.host = localhost`, `cron.database_name = postgres`); `cron.max_running_jobs = 32`; `cron.timezone = GMT`; `cron.log_run = on` | **PASS** |
| 2.3 | Job berjalan sebagai role pemilik objek | [FAKTA-STAGING] role `postgres`: `rolsuper = false`, `rolbypassrls = true`; `cron.enable_superuser_jobs = on` tidak relevan karena postgres bukan superuser | **PASS** |
| 2.4 | `CALL internal.purge_audit_snapshots()` boleh `COMMIT` di dalam procedure saat dipicu pg_cron | [ASUMSI] Mode libpq mengirim perintah job sebagai satu simple query `CALL ...` di level atas → transaction control diizinkan. Belum diuji. | **NEEDS VERIFICATION** (uji A.1 dokumen induk) |
| 2.5 | Durasi job berada di bawah timeout | [FAKTA-STAGING] `statement_timeout = 120000 ms` (2 menit) dari file konfigurasi; role `postgres` **tidak** punya override. [ASUMSI] Job pg_cron (libpq, user postgres) mewarisi 2 menit untuk **seluruh** `CALL`. | **NEEDS VERIFICATION** |
| 2.6 | Rekomendasi platform untuk job | [FAKTA-DOCS] Supabase Cron: maksimal ±8 job bersamaan, tiap job sebaiknya ≤ 10 menit ([cron](https://supabase.com/docs/guides/cron)) | **PASS** (desain: 1 job harian) |
| 2.7 | Kebutuhan purge (audit snapshot > 12 bulan, metadata tetap) | Desain Lampiran C rev. 2 kompatibel dengan PG 17 dan mode libpq | **PASS** (desain) / **NEEDS VERIFICATION** (fungsional) |

**Hambatan 2.5 dan solusinya (tanpa mengubah desain).** Batas 20 batch × 5000 baris dan
status `partial` sudah ada di desain. Tambahkan **time budget** di loop controller:

- Controller mencatat `clock_timestamp()` di awal; sebelum memulai batch berikutnya, jika
  waktu terpakai > **90 detik**, loop berhenti dan run ditutup dengan status `partial`
  (sisa diproses run berikutnya).
- Jangan menaikkan timeout dengan `SET statement_timeout` di dalam perintah cron
  (`'SET ...; CALL ...'`): [ASUMSI] multi-statement simple query berjalan dalam implicit
  transaction block, sehingga `COMMIT` di procedure akan gagal. Jangan pula memberi
  procedure klausa `SET` (melarang `COMMIT`, sudah tercatat di desain).
- `ALTER ROLE postgres SET statement_timeout` tidak direkomendasikan (berdampak global).

Ini hanya parameter tambahan di dalam mekanisme `partial` yang sudah disetujui.

**Instalasi pg_cron** dilakukan di migration Phase 1 (`create extension pg_cron`). [FAKTA-STAGING]
Event trigger Supabase `issue_pg_cron_access` sudah ada dan akan memberi grant schema
`cron` secara otomatis saat extension dibuat.

---

## 3. Storage

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 3.1 | Batas ukuran file sesuai D1 | [FAKTA-DOCS] Free: **maks 50 MB per file** (global); limit bucket tidak boleh melebihi limit global | **PASS** dengan D1 (media > 50 MB tetap lokal) |
| 3.2 | Resumable upload (TUS) | [FAKTA-DOCS] Didukung; disarankan > 6 MB; chunk **wajib 6 MB**; gunakan host langsung `https://qndvbiwooqaqbsfixrqi.storage.supabase.co/storage/v1/upload/resumable`; URL upload berlaku ≤ 24 jam | **PASS** (docs) |
| 3.3 | Konflik upload pada path yang sama | [FAKTA-DOCS] Upload bersamaan ke path sama → pihak kalah **409 Conflict**; path sudah ada tanpa upsert → **400 "Asset Already Exists"** | **PASS** — cocok dengan path immutable per `media_id` |
| 3.4 | Bucket privat + RLS | [FAKTA-DOCS] Tanpa policy, Storage **menolak semua upload**; upload butuh `INSERT` pada `storage.objects`; **upsert butuh tambahan `SELECT` + `UPDATE`** ([access-control](https://supabase.com/docs/guides/storage/security/access-control)). [FAKTA-STAGING] default privileges `postgres` di schema `storage` memberi grant ke anon/authenticated → akses sepenuhnya ditentukan oleh RLS policy | **PASS** (desain) |
| 3.5 | RLS ditegakkan pada setiap tahap TUS (create + PATCH chunk) | [BELUM PASTI] | **NEEDS VERIFICATION** |
| 3.6 | Signed URL berumur pendek untuk unduhan | [FAKTA-DOCS] `createSignedUrl(path, expiresIn)` untuk bucket privat; parameter yang ditandatangani tidak dapat diubah | **PASS** (docs) |
| 3.7 | Penghapusan objek (cleanup) | [FAKTA-DOCS] Hapus **wajib lewat Storage API**, bukan SQL (hapus via SQL membuat objek yatim); `remove()` maks **1000 objek per panggilan**; butuh policy `DELETE` atau service key ([delete-objects](https://supabase.com/docs/guides/storage/management/delete-objects)) | **PASS** — cocok dengan desain cleanup via Edge Function |
| 3.8 | Backup DB tidak mencakup file Storage | [FAKTA-DOCS] Backup database hanya berisi metadata objek | **PASS** — mengonfirmasi backup ZIP v2/v3 harus membawa/menandai media |
| 3.9 | Thumbnail sisi server | [FAKTA-DOCS] Image Transformations hanya Pro ke atas | **FAIL di Free** → solusi: thumbnail dibuat di klien (desain tidak bergantung pada fitur ini) |

**Rekomendasi Storage (dalam kerangka desain):**
1. Upload **tanpa upsert** (`x-upsert: false`). Dengan begitu policy cukup `INSERT` (+ `SELECT`
   untuk signed URL), tanpa `UPDATE`. Respons 400 "Asset Already Exists" pada retry
   diperlakukan sebagai sukses **setelah** klien memverifikasi ukuran/hash objek yang ada.
2. Tidak ada policy `DELETE` untuk `authenticated`. Penghapusan hanya oleh Edge Function
   cleanup (service role di server), dalam batch ≤ 1000 path.
3. Bucket limit diset ≤ 50 MB secara eksplisit agar penolakan terjadi di server, selaras D1.

---

## 4. Auth: email OTP dan undangan anggota keluarga

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 4.1 | Email OTP 6 digit | [FAKTA-DOCS] Didukung; template **Magic Link** harus memuat `{{ .Token }}`; verifikasi `verifyOtp({ email, token, type: 'email' })`; expiry OTP maks 86400 s, disarankan ≤ 3600 s ([passwordless](https://supabase.com/docs/guides/auth/auth-email-passwordless)) | **PASS** (docs) |
| 4.2 | Konfigurasi template & expiry staging | [BELUM PASTI] tidak dapat dibaca tanpa dashboard/Management API | **NEEDS VERIFICATION** |
| 4.3 | Rate limit OTP memadai | [FAKTA-DOCS] `/auth/v1/otp`: default 360/jam (dapat diatur), jeda 60 s per pengguna; verify 360/jam per IP | **PASS** |
| 4.4 | Pengiriman email produksi (D5) | [FAKTA-DOCS] SMTP bawaan "heavily restricted", hanya untuk development; angka per jam tidak terbaca dari docs (placeholder). Dengan custom SMTP, default 30 user baru/jam | **FAIL tanpa D5** → **PASS dengan custom SMTP** |
| 4.5 | Undangan anggota keluarga | [FAKTA-DOCS] `auth.admin.inviteUserByEmail` adalah **Admin API (butuh service role)** → tidak boleh dari frontend | **PASS** dengan salah satu jalur di bawah |
| 4.6 | Alur undangan end-to-end | [BELUM PASTI] | **NEEDS VERIFICATION** |

**Jalur undangan yang sesuai desain (tanpa service role di frontend):**
- **Disarankan:** undangan di tingkat aplikasi — owner membuat baris undangan (email target,
  kedaluwarsa, token sekali pakai) via RPC; penerima login dengan email OTP
  (`shouldCreateUser: true` hanya di alur terima undangan), lalu RPC `accept_invite` yang
  memeriksa `auth.jwt()->>'email'` = email undangan. Tidak butuh Admin API.
- Alternatif: `inviteUserByEmail` dipanggil dari Edge Function. Ini menambah template email
  "Invite" dan redirect URL, sehingga kurang sederhana.
- Untuk login biasa, gunakan `shouldCreateUser: false` agar email asing tidak membuat akun.

---

## 5. Realtime, backup, PITR, pause

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 5.1 | Realtime tersedia | [FAKTA-STAGING] publication `supabase_realtime` ada, `alltables = false`, belum ada tabel | **PASS** |
| 5.2 | Kapasitas Realtime Free | [FAKTA-DOCS] 200 koneksi bersamaan, 100 pesan/s, 100 join/s, 100 channel/koneksi; payload Postgres Changes 1024 KB (di atasnya hanya field ≤ 64 byte yang dikirim); Broadcast 256 KB ([limits](https://supabase.com/docs/guides/realtime/limits)) | **PASS** — jauh di atas kebutuhan satu keluarga |
| 5.3 | Realtime hanya sebagai sinyal | Desain: Realtime = "ada perubahan", data diambil via `pull_changes` | **PASS** — membuat batas payload tidak relevan |
| 5.4 | Realtime menghormati RLS family | [BELUM PASTI] | **NEEDS VERIFICATION** |
| 5.5 | Backup server otomatis | [FAKTA-DOCS] Backup harian otomatis hanya **Pro/Team/Enterprise**; Free disarankan `supabase db dump` + simpanan off-site; checklist produksi: backup Free tidak dapat diunduh ([backups](https://supabase.com/docs/guides/platform/backups)). Konflik dengan halaman fitur ("backed up daily") **diselesaikan**: dokumen backup lebih spesifik dan berlaku. | **FAIL di Free** → dimitigasi **D4** |
| 5.6 | PITR | [FAKTA-DOCS] Add-on Pro ke atas + minimal compute Small; ±$100/bulan untuk 7 hari | **FAIL di Free** — tidak dibutuhkan desain fase 1 |
| 5.7 | Kebijakan pause Free | [FAKTA-DOCS] Di-pause bila aktivitas rendah dalam 7 hari; email peringatan; dapat di-restore hingga **90 hari**; paid plan tidak di-pause | **PASS** dengan mitigasi |
| 5.8 | Definisi "aktivitas rendah" | [BELUM PASTI] docs tidak merinci apakah request API klien cukup | **NEEDS VERIFICATION** (diamati selama staging) |

**Mitigasi pause (sesuai local-first):** aplikasi tetap penuh berfungsi offline; sync
memperlakukan project yang ter-pause sama dengan "server tidak terjangkau" (antrian outbox
bertahan, tidak ada data hilang), dan menampilkan status "Cloud tidak aktif" untuk owner.
Restore dilakukan owner lewat dashboard (≤ 90 hari). Mitigasi ini tidak mengubah arsitektur.

---

## 6. Edge Functions (cleanup & owner transfer)

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 6.1 | Batas runtime | [FAKTA-DOCS] Free: wall clock **150 s**, CPU **2 s per request** (tidak termasuk async I/O), memori 256 MB, idle timeout 150 s; 100 function/project ([limits](https://supabase.com/docs/guides/functions/limits)) | **PASS** dengan batching |
| 6.2 | Cleanup media dalam batas | Cleanup = I/O (Storage API, RPC) → CPU kecil; batch ≤ 1000 path per `remove()` | **PASS** (desain) / **NEEDS VERIFICATION** (fungsional) |
| 6.3 | Service role hanya di server | [FAKTA-STAGING] tidak ada function; secret `SUPABASE_*` disediakan platform | **PASS** (desain) |

Solusi batas 150 s: cleanup dieksekusi per batch (mis. ≤ 500 objek per invocation),
progres dicatat di DB, dan dilanjutkan pada invocation berikutnya. Ini konsisten dengan
alur approve → execute oleh owner.

---

## 7. Keamanan dan privileges (temuan langsung di staging)

| # | Persyaratan | Bukti | Status |
|---|---|---|---|
| 7.1 | Tidak ada fungsi yang dapat dieksekusi `anon`/`authenticated` tanpa disengaja | [FAKTA-STAGING] `get_issues`: **2 WARN** — `public.rls_auto_enable()` (SECURITY DEFINER, owner postgres, ACL null → PUBLIC EXECUTE) dapat dipanggil via `/rest/v1/rpc/rls_auto_enable` oleh anon & authenticated (lint 0028/0029) | **FAIL** (kondisi sekarang) |
| 7.2 | Koreksi F1 (global revoke EXECUTE dari PUBLIC) memang diperlukan | [FAKTA-STAGING] `pg_default_acl` tidak punya entri global; entri `postgres` di `public` untuk fungsi = `{postgres=X}` per-schema dan **tidak** mencabut EXECUTE PUBLIC bawaan — dibuktikan oleh 7.1 | **PASS** (desain rev. 2 terkonfirmasi) |
| 7.3 | Tabel baru tidak otomatis terekspos ke Data API | [FAKTA-STAGING] default privileges `postgres` di `public` untuk tabel: anon/authenticated/service_role hanya `Dxtm` (tanpa SELECT/INSERT/UPDATE/DELETE) | **PASS** — tiap tabel/RPC butuh GRANT eksplisit di migration |
| 7.4 | RLS otomatis aktif pada tabel baru | [FAKTA-STAGING] event trigger `ensure_rls` (ddl_command_end, CREATE TABLE/CREATE TABLE AS/SELECT INTO) → `public.rls_auto_enable()` | **PASS** (lapisan tambahan; migration tetap wajib `ENABLE ROW LEVEL SECURITY` eksplisit) |
| 7.5 | Schema `internal` tanpa USAGE untuk klien | [FAKTA-STAGING] schema belum ada; `public` punya USAGE untuk PUBLIC | **PASS** (dibuat di Phase 1 dengan `REVOKE ALL ... FROM PUBLIC`) |
| 7.6 | Timeout RPC klien | [FAKTA-STAGING] `authenticated` statement_timeout **8 s**, `anon` **3 s**, `authenticator` 8 s (statement & lock) | **NEEDS VERIFICATION** — `push_changes` 200 mutasi harus < 8 s |
| 7.7 | Advisor performa | [FAKTA-STAGING] `get_advisors(performance)`: 0 lint | **PASS** |

**Solusi 7.1 (masuk migration pertama Phase 1, belum dijalankan):**
```sql
-- hanya rencana; TIDAK dijalankan di Phase 0
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
```
[ASUMSI] Fungsi event trigger (`RETURNS event_trigger`) tidak dapat dipanggil langsung
sehingga dampak praktisnya rendah, namun tetap dicabut agar tes katalog D6 (allowlist
SECURITY DEFINER) bersih. Event trigger tetap berfungsi karena dijalankan sebagai owner.

**Solusi 7.6:** ukuran batch `push_changes` dibuat adaptif — mulai 200 mutasi; bila terjadi
`57014 canceling statement due to statement timeout`, klien membagi dua batch dan mencoba
lagi (idempoten berkat `client_seq` + watermark D8). Tidak mengubah desain sinkronisasi.

---

## 8. Kesesuaian PostgreSQL & Supabase dengan seluruh desain

| Komponen desain | Kesesuaian | Status |
|---|---|---|
| Sync berbasis RPC (`push_changes`/`pull_changes`) + `client_seq`/watermark (D8) | PG 17, plpgsql, pgcrypto tersedia | **PASS** (desain) / NEEDS VERIFICATION (beban) |
| Tombstone metadata-only, merge melewati ID tombstone | Murni skema & RLS | **PASS** |
| Audit snapshot + purge 12 bulan (Lampiran C rev. 2) | pg_cron tersedia; COMMIT di procedure perlu uji; time budget ditambahkan | **NEEDS VERIFICATION** |
| Owner transfer request→accept atomik, `owner_epoch`, lease A2 (D7) | Transaksi + row lock + advisory lock tersedia | **PASS** (desain) / NEEDS VERIFICATION (uji race) |
| Pengaturan tidur (kedua anggota) vs admin storage (owner saja) | RLS + RPC SECURITY DEFINER dengan `search_path=''` | **PASS** |
| Cleanup preview/submit (keduanya), approve/execute (owner, Edge Function) | Storage API delete + Edge Function batch | **PASS** |
| Retensi media 5 bulan dari `uploaded_at`, peringatan 80%, tanpa auto-delete | Query metadata, tanpa job | **PASS** |
| Private bucket, signed URL pendek, tanpa service key di frontend | Didukung | **PASS** |
| Media > 50 MB lokal saja (D1), kuota 1 GB (D2) | Batas Free terverifikasi docs | **PASS** |
| Backup ZIP v2/v3 + `db dump` manual (D4) | Free tanpa backup server | **PASS** (dengan D4) |
| Custom SMTP (D5) | SMTP bawaan dibatasi | **PASS** (dengan D5) |
| Recovery admin via SQL editor dashboard | Tersedia | **PASS** |
| Tanpa E2EE fase 1 | Tidak ada hambatan | **PASS** |

---

## 9. Ringkasan status

| Area | PASS | FAIL | NEEDS VERIFICATION |
|---|---|---|---|
| 1 Organisasi & limit | 6 | 0 | 1 |
| 2 pg_cron & purge | 5 | 0 | 2 (+fungsional 2.7) |
| 3 Storage | 7 | 1 (3.9, ada solusi) | 1 |
| 4 Auth | 3 | 1 (4.4 — PASS bila D5 diterapkan) | 2 |
| 5 Realtime/backup/pause | 4 | 2 (5.5, 5.6 — dimitigasi / tidak dibutuhkan) | 2 |
| 6 Edge Functions | 2 | 0 | 1 (fungsional 6.2) |
| 7 Keamanan | 5 | 1 (7.1, ada perbaikan) | 1 |

**Tidak ada FAIL yang memblokir arsitektur.** Semua FAIL punya solusi yang sudah menjadi
keputusan (D4, D5) atau perbaikan kecil di migration pertama (7.1), atau tidak dipakai
desain (3.9, 5.6).

**Verdict: CONDITIONAL GO**, dengan syarat sebelum/di awal Phase 1:

1. Migration pertama memuat revoke 7.1 + global revoke F1, dan tes katalog D6 lulus.
2. Uji A.1 (pg_cron `CALL` + `COMMIT`, advisory lock, rekonsiliasi `started`→`failed`)
   lulus di staging; tambah time budget 90 s di controller purge.
3. Custom SMTP (D5) dikonfigurasi dan template Magic Link memakai `{{ .Token }}`,
   expiry ≤ 3600 s.
4. Uji fungsional Storage: RLS pada TUS (create + chunk), 409/400 pada path yang sama,
   signed URL, penolakan > 50 MB.
5. Uji beban `push_changes` di bawah timeout 8 s `authenticated`.
6. Uji RLS Realtime antar keluarga.
7. Prosedur D4 (`supabase db dump` terjadwal manual) didokumentasikan sebelum data nyata
   masuk.

---

## 10. Daftar hal yang belum dapat dipastikan (perlu operasi tulis/dashboard)

| Item | Cara verifikasi (Phase 1, setelah disetujui) |
|---|---|
| COMMIT di procedure via pg_cron | Instal pg_cron di staging, jalankan job uji, baca `cron.job_run_details` |
| Timeout efektif job pg_cron | Job uji `pg_sleep(130)` → cek status job |
| RLS per tahap TUS | Upload 12 MB dengan user tanpa policy vs dengan policy |
| Template & expiry OTP, rate limit aktual | Dashboard → Authentication → Emails / Rate Limits |
| Alur undangan | Uji dua akun email di staging |
| Realtime + RLS | Dua user beda keluarga berlangganan tabel yang sama |
| Definisi aktivitas pause | Observasi email peringatan selama staging idle |
| Usage organisasi | Dashboard → Organization → Usage |

---

*Audit ini tidak mengubah apa pun di project staging maupun di kode aplikasi. Implementasi
Phase 1 belum dimulai dan menunggu persetujuan.*
