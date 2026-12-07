# Laporan Pemeriksaan Draft SQL M3 (sync_storage)

Status: **M3 selesai di staging.** Migration diterapkan sebagai `20261206154842_sync_storage` (2026-12-06). Pemeriksaan struktur staging lulus. Uji perilaku skema M3 di staging lulus pada 2026-12-07: **207 PASS, 0 FAIL** (xid 1316), dan postcheck bersih. Lihat Addendum di akhir dan `docs/cloud-sync/M3-STAGING-COMPLETION-REPORT.md`. Cakupannya hanya perilaku skema M3; RPC M5/M8/M11 belum ada dan belum diuji.
Tanggal: 2026-12-06.

Bagian 0–9 adalah laporan tahap draft dan dipertahankan sebagai catatan historis, kecuali nama file dan hash artefak di §0–§1 yang diperbarui ke hasil integrasi. Pada tahap draft tidak ada SQL yang dijalankan di Supabase (staging maupun production), tidak ada `apply_migration`, `execute_sql`, commit, atau push. Semua pengujian tahap draft berjalan di PostgreSQL **lokal** yang dibuang setelah dipakai.

## 0. Dokumen dasar (tidak diubah)

| Dokumen | SHA-256 (diperiksa ulang setelah draft selesai) |
|---|---|
| A4.1 rev 9 final `docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md` | `871839d6a19526d1a9248757828d2942c6793c9cfa52336af09d425a24ad63fa` |
| P0V rev 3 `docs/cloud-sync/PHASE-0-VERIFICATION.md` | `22d6526f865c5ec956bcd37f5d19b9f413c1a53cdad9e876d572f5da426d84cb` |
| M3 rev 3 `docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md` | `9b83b6daebca8d109a1e14cf8bdb35d4382869e92391174285f5ae426776e467` (historis: hash saat SQL disusun; lihat catatan di bawah) |

Ketiga hash cocok dengan nilai final dari owner.

Catatan hash desain M3: `9b83b6da…` adalah hash dokumen desain M3 revisi 3 saat SQL M3 disusun dan diterapkan, dan tetap menjadi hash historis isi desain yang menjadi dasar SQL. Pada 7 Desember 2026, dokumen itu diberi catatan status terkini di bagian atas (desain final, migration sudah diterapkan, hasil uji staging). Isi teknisnya tidak berubah. SHA-256 terkini file itu: `e630775a69d0f8f182c92688e3c7ea14e541d322168da02ee9f7750283fa54c9`.

Catatan historis A4.1: `8bbb811f2e67f965c2ea371649f0a96b9562311b2c62100508effca498417e4c` adalah A4.1 revisi 9 **sebelum finalisasi** (tercatat di `PHASE-1-REVISION-9-CROSSCHECK.md` §1). `871839d6…` adalah revisi 9 **setelah finalisasi** (§14.11). Selisihnya hanya status, metadata, dan catatan; desain database tidak berubah, dan SQL M3 konsisten dengan kedua versi (lihat Addendum).

Catatan koreksi dokumentasi A4.1 (6 Desember 2026, setelah commit `270008f`): hash `871839d6…` di tabel di atas dan di bagian "Hash A4.1" merujuk pada A4.1 revisi 9 final **sebelum koreksi sumber fixture**, dan tetap dicatat sebagai hash historis. Koreksi itu hanya mengganti satu rujukan di §7.2.3 aturan 6, dari "fixture `validation.ts`" menjadi fixture resmi `tests/fixtures/record-fixtures.ts` yang diuji lolos validator aktif `src/lib/validation.ts` melalui `tests/unit/record-fixtures.test.ts`. Kontrak M3, migration SQL (`27c98677…`), dan hasil verifikasi staging tidak berubah. SHA-256 A4.1 setelah koreksi: `95dd56abad6c1cafae423ba5d08a7c6f3c43c6cc37fb9c5c72bbed473fb3fdd7`.

## 1. Artefak (nama dan hash setelah integrasi)

| File | Baris | SHA-256 |
|---|---|---|
| `supabase/migrations/20261206154842_sync_storage.sql` | 528 | `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e` |
| `supabase/verification/20261206154842_sync_storage.sql` (SELECT saja) | 693 | `2edf21eb5c6e0d4efafd3380c064f95290525eec757cd97bb793edf27a7a8762` |
| `supabase/tests/staging/20261206154842_sync_storage_behavior.sql` (satu DO, selalu rollback) | 1139 | `972b497e0b13dc834fba1d73ff2073783cc356f45c013a5c473343a9b5f74ee4` |
| `supabase/tests/staging/20261206154842_sync_storage_postcheck.sql` (SELECT saja) | 29 | `397a843cd7415f7e9624ea879fae748876a3d5521b8341d2443ac9551687a332` |

Pada tahap draft, file memakai prefix sementara `20261206150836`. Server memberi versi final `20261206154842` saat `apply_migration`, lalu nama keempat file disesuaikan (supabase/README.md langkah 5). Isi migration tidak menyebut versinya sendiri, jadi SHA-nya tetap `27c98677…` dan sama dengan catatan server.

Hash draft sebelum integrasi, untuk penelusuran: verifikasi `68a77030…124736` (696 baris), tes perilaku `7f778420…a1995`, postcheck `e66e1aba…af4f`. Verifikasi berubah karena header memakai versi server dan V17 sekarang berisi nilai pembanding staging. Kedua file tes hanya berubah pada teks prefix di nama file dan komentar.

File tes yang diserahkan untuk uji perilaku staging adalah versi integrasi sebelum pembaruan header: tes perilaku `4c06f3ebc66951bb140ea3728d8d91c2125a84edd19b799406b68a7cea3f8e3c` (1135 baris) dan postcheck `ab2195a19a0ec2178de865659df1bea0e3b9e0c56ecc41b6afabd490b8660908` (24 baris). Setelah uji, hanya komentar header kedua file yang diperbarui (status, hasil staging, "VERSI MIGRATION FINAL", penjelasan `:'xid'`). Isi SQL yang dieksekusi tidak berubah; ini diperiksa dengan `diff`.

## 2. Prasyarat yang diminta

| Prasyarat | Hasil |
|---|---|
| Penamaan `not_found` | Sudah selesai. A4.1 rev 9 §4.9 dan M3 §5.3 sama-sama memakai `not_found`, dan migration memakai kode yang sama di cabang status 2 `applied_mutations_result_shape`. Tidak ada `missing`, `record_not_found`, atau varian lain. |
| Kode status/error tidak bertentangan | Status 1–4 (`applied`/`conflict`/`rejected`/`invariant`) sama dengan A4.1 §4.9. Kode noop hanya `noop_already_deleted`. Kode konflik: `version_mismatch`, `deleted`, `not_deleted`, `not_found`. Kode invariant: `sleep_active_exists`. SQLSTATE yang muncul dari M3: 23514/23505/23503/23502 (constraint), 23001 `restrict_violation` (trigger), 42501 (`write_audit` tanpa `auth.uid()`), 22023 (`write_audit` op record tanpa konteks), dan 428C9 (id eksplisit audit_log). Tidak ada SQLSTATE yang bentrok dengan pemetaan handler M8 di A4.1 §8.4, karena handler itu memetakan berdasarkan nama constraint, bukan SQLSTATE saja. |
| `noop_identical` | Tidak dihidupkan kembali. Bentuk ini ditolak CHECK (uji M02), dan file verifikasi V3b menegaskan string itu tidak ada di definisi constraint mana pun. |
| Keputusan Q7 | Tidak diubah. |
| Urutan validasi, hash, idempotensi, konflik versi | Semuanya logika RPC `push_changes` (M8) dan `validate_record` (M5), **bukan bagian M3** (M3 §1.2). M3 hanya menyediakan wadah dan kontraknya: PK/UNIQUE `applied_mutations`, CHECK bentuk hasil, `mutation_hash_v1`, dan daftar versi terverifikasi. Tidak ada urutan yang perlu atau bisa diuji di M3. |
| Sequence dan cursor | Alokasi seq memakai `internal.lock_family` + `internal.next_seq` milik M1 (tidak diubah). M3 menambah `records_family_seq_key` (AMD-6). Cursor `pull_changes` ada di M8. Di M3 diuji pada tingkat skema (Q01–Q03, K1, K2, K5). |
| Audit dan purge | Trigger syarat 1–8 sesuai urutan A4.1 §4.8. Predikat purge M11 sesuai M3 §9.5/AMD-10 dan diuji pada tingkat skema (T12, T13). Penjadwalan purge ada di M11. |

Tidak ditemukan kontradiksi nyata antar-dokumen final yang menghalangi penyusunan SQL. Hal yang tidak pasti dicatat di §8 dan tidak diputuskan sendiri.

## 3. Pemetaan requirement → SQL

| Requirement (dokumen) | SQL |
|---|---|
| A4.1 §4.7, M3 §4.1: kolom `records` (15), tanpa default (M3-Q3), `*_by`/`*_device` tanpa FK (M3-Q2, AMD-2) | `create table public.records` |
| PK `(family_id, entity, id)` | `records_pkey` |
| AMD-6/Q9: UNIQUE `(family_id, seq)` | `records_family_seq_key` |
| 12 entity | `records_entity_valid` |
| Format id | `records_id_format` `^[A-Za-z0-9_-]{1,64}$` |
| profile → `main` | `records_profile_id` |
| setting → 2 key | `records_setting_id` |
| version ≥ 1 | `records_version_positive` |
| Tombstone `data NULL ⇔ deleted_at NOT NULL` | `records_tombstone_shape` |
| Identitas di dalam `data`, null-safe (R-T5) | `records_data_identity` (CASE setting→`key`, lainnya→`id`, wajib object dan string) |
| AMD-8/Q12: ≤ 65 536 byte | `records_data_size` `octet_length(data::text) <= 65536` |
| FK keluarga (dictionary) | `records_family_id_fkey` NO ACTION |
| RF-A: satu sleep aktif | unique index `one_active_sleep` |
| A4.1 §4.8, M3 §4.2: `audit_log` 15 kolom, id identity ALWAYS, `at` default now() | `create table public.audit_log` |
| actor_kind | `audit_log_actor_kind_valid` |
| note ≤ 200 | `audit_log_note_length` |
| AMD-9: 28 op × entity, `owner_recovery → owner_transfer` | `audit_log_op_entity_valid` (8 cabang) |
| FK keluarga | `audit_log_family_id_fkey` |
| Index list_audit, deleted snapshot, purge (AMD-10) | `audit_log_family_idx`, `audit_log_deleted_idx`, `audit_log_purge_idx` |
| §4.8 append-only syarat 1–8 | `internal.audit_log_guard()` + trigger `audit_log_append_only` |
| M3 §6.5 tanpa TRUNCATE | `internal.audit_log_no_truncate()` + trigger `audit_log_no_truncate` |
| A4.1 §4.9, M3 §4.3: `applied_mutations` 14 kolom, PK, UNIQUE device_seq | `create table internal.applied_mutations`, `applied_mutations_pkey`, `applied_mutations_device_seq` |
| Bentuk hasil final (AMD-4, AMD-13) | `applied_mutations_result_shape` (5 cabang) + 8 CHECK kolom |
| AMD-1: FK keluarga | `applied_mutations_family_id_fkey` |
| Tidak pernah UPDATE | `internal.applied_mutations_no_update()` + trigger |
| A4.1 §9, M3 §6.3, AMD-3: write_audit 11 parameter | `internal.write_audit(...) returns bigint` |
| A4.1 §7.2.3, AMD-12, M3-Q16: hash v1 | `internal.mutation_hash_v1` STABLE PARALLEL SAFE, tidak STRICT |
| Daftar versi terverifikasi | `internal.hash_v1_verified_server_versions()` = `{170012}` IMMUTABLE |
| K9 §3.2 G1–G4, M3 §10: privilege/RLS | §7 migration: owner postgres, REVOKE ALL (4 role, termasuk sequence), ENABLE RLS, `grant select on records to authenticated`, policy `records_select_member`, REVOKE ALL fungsi |
| G6 tanpa realtime | tidak ada `alter publication` (verifikasi V11) |

## 4. Keamanan dan RLS

- `records`: hanya `authenticated` yang diberi SELECT, dibatasi policy `is_member(family_id)`. Tidak ada grant tulis untuk siapa pun.
- `audit_log` dan `applied_mutations`: tanpa grant dan tanpa policy. Advisor `rls_enabled_no_policy` untuk keduanya memang disengaja (V18).
- `anon` dan `service_role` tidak mendapat grant tabel. Bypass RLS milik `service_role` tidak berguna tanpa grant (uji A17, A18).
- Semua fungsi baru SECURITY INVOKER, `search_path=''`, owner postgres, dan REVOKE ALL. Allowlist SECURITY DEFINER tidak bertambah (V10).
- Default privileges staging (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN) dinetralkan oleh REVOKE ALL. V5 memeriksa MAINTAIN di 17.12.
- Batas yang sudah diterima di dokumen (W8, P0V C.4): pemilik tabel dapat `DISABLE TRIGGER`, dan `supabase_admin` dapat melewati semuanya.

## 5. RPC, error handling, idempotensi, sequence, cursor, audit, purge

M3 **tidak berisi RPC**. Hal berikut **tidak diuji dan tidak diklaim**: `push_changes`, `pull_changes`, `get_deleted_snapshot`, `list_audit`, tabel keputusan §8.1, D1–D4, guard hash + kanari, `validate_record`, handler `check_violation`/`unique_violation`, purge terjadwal, dan pg_cron.

Yang diuji pada tingkat skema:

- **Idempotensi:** `mutation_id` yang sama tidak bisa tercatat dua kali, baik berurutan (M11) maupun bersamaan (K4). `client_seq` ganda per perangkat ditolak (M12). Kunci berlaku per keluarga (M13).
- **Konflik dua perangkat:** seq ganda bersamaan ditolak `records_family_seq_key` (K2). Dua sleep aktif bersamaan ditolak `one_active_sleep` (X03, K3). Di bawah `lock_family`, sesi kedua menunggu sekitar 1,5 detik, lalu mendapat seq 2 (K1, Q02).
- **Sequence/rollback:** rollback savepoint mengembalikan `last_seq` dan baris (Q01, I4). Rollback sesi pertama membuat sesi kedua berhasil memakai seq yang sama (K5).
- **Cursor:** bentuk kueri `(since, hw]` tahan lubang, tombstone ikut, dan rentang kosong mungkin (Q03). Keadaan kosong memberi hw = 0 (E01).
- **Audit/purge:** setiap syarat 1–8 punya kasus gagal tersendiri (T03–T11, termasuk 12 kolom metadata di T09). Purge sah diterima (T10). Predikat §9.5 pada campuran baris hanya memurge 2 baris yang tepat (T12). Predikat usang P0V C.3 menggagalkan batch (T13), dan ini membuktikan alasan AMD-10.

## 6. Hasil uji lokal

Lingkungan: PostgreSQL **16.15** lokal dengan stub platform Supabase (role `anon`/`authenticated`/`service_role`, `auth.uid()`, `auth.users`), lalu A3 → M1 → M2 → M3 diterapkan dengan `psql -1`. **Ini bukan staging dan bukan 17.12.**

| Uji | Hasil |
|---|---|
| Sintaks/apply migration (satu transaksi) | Bersih, tanpa error |
| File verifikasi | Semua blok sesuai harapan, kecuali yang bergantung lingkungan: V0 (160015), V14 (tidak ada `supabase_migrations` lokal), V17 (nilai pembanding staging belum ada), entri stub di V10, dan default ACL lokal. Salinan lokal menghapus `MAINTAIN` (tidak ada di PG16). |
| Sidik jari M1/M2 sebelum vs sesudah M3 | Identik (M1 119 bagian, M2 54 bagian). md5 default ACL identik. M3 tidak mengubah objek M1/M2. |
| Tes perilaku (`..._behavior.sql`, prakondisi versi diganti 160015 di salinan scratchpad) | **207 PASS, 0 FAIL**, xid 764 |
| Postcheck | `pg_xact_status = aborted`; semua tabel 0; user uji 0; `app.audit_purge` kosong |
| Uji mutan (sanity check): migration sengaja dirusak (izinkan `noop_identical`, hapus `one_active_sleep`) | 205 PASS, **2 FAIL** (M02 noop_identical, X03). Tes mendeteksi kerusakan. Database mutan dihapus. |
| Konkurensi dua sesi psql (database sekali pakai `m3conc`) | K1 lock_family+next_seq → seq 1,2, sesi 2 menunggu 1,5 detik ✔; K2 seq sama → `records_family_seq_key` ✔; K3 dua sleep aktif → `one_active_sleep` ✔; K4 mutation_id sama → `applied_mutations_pkey` ✔; K5 rollback sesi 1 → sesi 2 berhasil ✔. **5/5 sesuai.** Database `m3conc` sudah di-drop. |
| Data uji tersisa | Tidak ada. `m3test`: semua tabel 0, `auth.users` 0. |

Rincian kelompok dari 207 PASS: J 1, A 18, R 26, X 5, L 63 (28 sah + 28 salah + 7), T 24 (termasuk 12 kolom T09), M 49 (37 bentuk + 12), W 9, H 7, Q 3, E 1, Z 1.

Catatan historis tahap draft: uji staging saat itu belum dilakukan. Uji perilaku staging kemudian dijalankan pada 2026-12-07; lihat Addendum.

## 7. Asumsi

1. Nama trigger dan fungsi trigger dipilih implementer (`audit_log_append_only`, `audit_log_no_truncate`, `applied_mutations_no_update`), sesuai preseden "nama constraint ditentukan implementer". Nama constraint yang menjadi kontrak (A4.1 §4.7/§4.9) dipakai persis.
2. Pesan error trigger menyebut nomor syarat (M3 §6.4 R-T6) dan tidak memuat isi snapshot.
3. Kode SQLSTATE 22023 untuk `write_audit` op record tanpa konteks. M3 §6.3 menyebut error bug pemanggil; kode spesifiknya dipilih implementer.

## 8. Risiko dan hal yang belum terverifikasi

1. **Versi server:** diuji di 16.15, bukan 17.12. Volatilitas `jsonb_build_object`/`convert_to`, privilege MAINTAIN, dan format teks jsonb harus diperiksa ulang di staging lewat file verifikasi dan tes (prakondisi P01 mewajibkan 170012). Biner 17.12 lewat npm tidak dijalankan (diblokir kebijakan sandbox). Bisa dicoba bila owner mengizinkan.
2. **postgres superuser:** lokal, postgres adalah superuser. Di Supabase tidak. Perilaku privilege yang benar-benar berlaku baru terbukti di staging.
3. **Syarat trigger 2** (`current_user = 'postgres'`) tidak dapat diuji terpisah, karena role lain sudah ditolak privilege lebih dulu (T04). Ini sesuai desain berlapis.
4. **V17 (sidik jari M2):** nilai pembanding staging belum diambil. Perlu satu kueri read-only di staging sebelum apply, dengan persetujuan.
5. **V14:** hash riwayat migration hanya bisa diperiksa di staging.
6. **Temuan dokumentasi (tidak diubah):** header migration M1 merujuk file verifikasi yang tidak ada di repo. Tidak memengaruhi M3.
7. **Sequence `audit_log_id_seq`:** nilai yang terpakai uji tidak ikut di-rollback (sifat PostgreSQL), jadi id audit pertama di staging bisa > 1. Ini bukan data uji.
8. **Vektor emas hash v1** belum dibuat (dijadwalkan setelah M3, persetujuan terpisah). H01–H07 hanya menguji kontrak, bukan vektor emas.
   *Catatan 2026-12-07:* vektor emas kemudian dibuat dan lolos tahap 4 di staging; lihat addendum `M3-STAGING-COMPLETION-REPORT.md` dan `M4-STAGING-COMPLETION-REPORT.md`.

## 9. Pernyataan

- Tidak ada SQL yang dijalankan di Supabase. Tidak ada `apply_migration` dan tidak ada `execute_sql`.
- Tidak ada perubahan pada staging atau production.
- Tidak ada commit atau push.
- A4.1, P0V, dan M3 tidak diubah (hash di §0 diperiksa ulang).
- Menunggu persetujuan isi dan SHA-256 sebelum langkah berikutnya.


## Addendum — pemeriksaan struktur staging 2026-12-06

M3 diterapkan ke `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`) sebagai migration `20261206154842_sync_storage`. SHA-256 SQL yang tercatat di server sama dengan file migration: `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e`. Versi server PostgreSQL `170012`.

**Yang sudah dilakukan di staging: pemeriksaan struktur (katalog, read-only) dan kontrak hash.**
- Sidik jari M1 tetap `c4af270ff294c1a6aaf6723f7ab55cb1` (119 bagian), dan sidik jari M2 tetap `6456d1450126d6db064b0aee947d1cab` (54 bagian), sebelum dan sesudah M3.
- Pemeriksaan kontrak hash lulus, dan semua tabel M3 kosong.
- Dua fungsi SECURITY DEFINER milik M1 (`is_member`, `is_owner`) hanya bisa dieksekusi `authenticated`, tidak PUBLIC. Keduanya tetap allowlist yang disengaja untuk policy RLS yang ada.

**Uji perilaku staging: belum dilakukan pada 2026-12-06; dijalankan pada 2026-12-07 (lihat bagian berikutnya).**

**Butir §8 yang sudah terjawab oleh pemeriksaan struktur staging:**
- butir 4 (pembanding V17 sudah diambil);
- butir 5 (V14: riwayat A3/M1/M2/M3 cocok);
- sebagian butir 1 (kontrak hash dan katalog di 17.12).

Butir 2 dan perilaku runtime butir 1 terjawab oleh uji perilaku staging di bawah. Butir 3 tetap berlaku: syarat 2 trigger tidak dapat diuji terpisah, karena role lain sudah ditolak privilege lebih dulu.

**Hash A4.1.** Nilai acuan final tetap `871839d6a19526d1a9248757828d2942c6793c9cfa52336af09d425a24ad63fa` (A4.1 rev 9 setelah finalisasi, file di repository). Pemeriksaan staging membaca salinan `8bbb811f2e67f965c2ea371649f0a96b9562311b2c62100508effca498417e4c`, yaitu rev 9 sebelum finalisasi. Perbandingan isi kedua file menunjukkan 10 lokasi berbeda: status, metadata repository dan migration, nama final M2 di §11, status keputusan `owner_recovery` → `owner_transfer` (isi CHECK tidak berubah), catatan P0V C.3 usang, dan §14.11. Tidak ada perubahan pada tabel, kolom, constraint, index, fungsi, trigger, privilege, RLS, policy, kontrak hash, atau prosedur verifikasi. SQL M3 konsisten dengan kedua versi. Nilai `871839d6…` di §0 tidak usang.

## Addendum — uji perilaku staging 2026-12-07

Uji perilaku skema M3 dijalankan langsung di `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`), PostgreSQL 17.12 (`server_version_num` 170012), terhadap migration `20261206154842_sync_storage`. Hasil di bawah adalah hasil aktual yang dilaporkan owner.

| Butir | Hasil |
|---|---|
| Tes perilaku | **207 PASS, 0 FAIL**, xid **1316** |
| Postcheck `xact_status` | `aborted` |
| Hitungan setelah uji | records 0, audit_log 0, applied_mutations 0, families 0, family_members 0, owner_transfers 0, devices 0, family_settings 0, family_invitations 0, test_users 0, auth_users_total 0 |
| `app.audit_purge` | NULL |
| Sequence `public.audit_log_id_seq` | `last_value` 98, `is_called` true. Kenaikan ini efek non-transaksional PostgreSQL yang memang diharapkan (§8 butir 7); tidak ada baris audit yang tersisa. |
| Riwayat migration | Tetap 4 entri: `20261206091344` security_baseline, `20261206122403` family_core, `20261206131020` family_invitations, `20261206154842` sync_storage |

Hasil staging sama dengan hasil lokal (207 PASS, 0 FAIL). Dengan ini, perilaku privilege di lingkungan Supabase yang sebenarnya (postgres bukan superuser) dan perilaku runtime di 17.12 sudah terbukti untuk cakupan uji ini.

**Batas cakupan.** Uji ini hanya mencakup perilaku yang ditegakkan skema M3: akses dan RLS, constraint, index unik, trigger audit dan purge, `write_audit`, kontrak hash, dan seq di tingkat skema. Uji ini **tidak** mencakup RPC M5/M8/M11 (`validate_record`, `push_changes`, `pull_changes`, `get_deleted_snapshot`, `list_audit`, purge terjadwal). Fungsi-fungsi itu belum dibuat dan belum diuji. Vektor emas hash v1 juga belum dibuat (persetujuan terpisah).
