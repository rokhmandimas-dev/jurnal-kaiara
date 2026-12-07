# Pemeriksaan silang A4.1 revisi 9 terhadap M3 revisi 3

| | |
|---|---|
| Tanggal | 6 Desember 2026 |
| Dokumen yang diubah | `docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md` (A4.1), revisi 8 → revisi 9 |
| Acuan (tidak diubah) | `docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md` (M3) revisi 3 |
| Branch | `feat/cloud-sync-phase-1`, HEAD `59862fe`; perubahan belum di-commit |
| Lingkup kerja | Hanya teks dokumen. Tidak ada SQL, migration, akses database, perubahan aplikasi, commit, atau push |

## 1. Identitas dokumen

| Dokumen | SHA-256 | Baris |
|---|---|---|
| A4.1 revisi 8 (sebelum) | `63ec12a07051c70b00331e78ab07bb9581f93848101398df58e48931f395232f` | 1571 |
| **A4.1 revisi 9 (final)** | `8bbb811f2e67f965c2ea371649f0a96b9562311b2c62100508effca498417e4c` | **1724** |
| **M3 revisi 3 (acuan)** | `9b83b6daebca8d109a1e14cf8bdb35d4382869e92391174285f5ae426776e467` | **872** |

SHA-256 M3 diperiksa sebelum dan sesudah pekerjaan: sama dengan nilai yang ditetapkan owner, jadi file M3 tidak berubah. `git diff --numstat` A4.1: 216 baris ditambah, 63 dihapus.

Nomor baris di bawah mengacu ke A4.1 revisi 9.

## 2. Status AMD-1 sampai AMD-13

Status **PASS** berarti: teks A4.1 revisi 9 sudah memuat amendemen di semua lokasi yang disebut M3 §14.1, isinya dibaca ulang setelah diedit, dan isinya sama dengan spesifikasi M3.

| AMD | Isi | Bagian A4.1 yang diubah (baris) | Sumber di M3 | Status |
|---|---|---|---|---|
| AMD-1 | FK `applied_mutations.family_id` → `families(id)` NO ACTION; `device_id` tanpa FK | §2 diagram (78); §4.9 kolom `family_id` (723), `device_id` (725) | §3 Q1, §4.3, §5.3 | **PASS** |
| AMD-2 | FK identitas pengguna hanya pada kolom yang ditandai dictionary; `records.*_by`/`*_device` dan `audit_log.actor` tanpa FK | §4.7 kolom `created_*` (616); §12.2 K19 (1465) | §3 Q2, §4.1 | **PASS** |
| AMD-3 | `write_audit` 11 parameter dengan `p_device_id`/`p_mutation_id`; wajib non-null untuk op record; `actor` dari `auth.uid()`; tanpa setting sesi | §9 diagram dan aturan (1329–1344); §7.2 langkah 3.4 (1021); §11 M3 (1397) | §6.3 | **PASS** |
| AMD-4 | Record tidak ada: `not_found`, `version = 0`, delete → `noop_already_deleted` v0; bentuk `server` dengan `exists` | §4.9 kolom `version` (732), tabel CHECK (743–745), SQL CHECK (752–766); §7.2 tabel keputusan (997–1015), `result_code` (1019); §7.2.2 tabel (1083–1084) dan bentuk `server` (1090–1093); §8.1 butir 5 (1294); §14.2 Q4 lainnya (1502) | §8.1, §5.3 | **PASS** |
| AMD-5 | Validasi bentuk + entity/id → `invalid_batch`; `unknown_device`; handler `check_violation` daftar tertutup → `rejected record_constraint` | §4.7 nama constraint (635); §4.9 status 3 (745); §7.2 langkah 1 (952, 956), langkah 3.4 (977, 986–991); §7.2.2 baris `rejected`; §11 M5 (1399); §15 butir 26 | §8.2, §8.4 | **PASS** |
| AMD-6 | UNIQUE `records_family_seq_key (family_id, seq)`; invarian I1–I5 | §4.7 kolom `seq` (615), index (637); §7.1 invarian (921–933); §7.2 langkah 3.5 (1025) | §5.1, §7.1, §7.4 | **PASS** |
| AMD-7 | Pull: argumen → `invalid_argument`; high-water mark dulu; `cursor_ahead`; satu statement `UNION ALL`; batas halaman; lubang seq | §7.1 paragraf akhir (933); §7.3 (1254–1265, header 1269); §10 R10 (1369) | §7.2 | **PASS** |
| AMD-8 | `data is null or octet_length(data::text) <= 65536`; CHECK identitas null-safe | §4.7 kolom `data` (613), CHECK identitas (621–632), batas ukuran (633); §7.2 `validate_record` (993) | §5.1 | **PASS** |
| AMD-9 | CHECK `audit_log_op_entity_valid`: daftar tertutup pasangan `(op, entity)`, termasuk op media; tanpa CHECK actor/waktu | §4.8 (672–686) | §5.2 | **PASS** (dengan temuan T-2) |
| AMD-10 | Index purge `(id) where before is not null or after is not null`; predikat kueri purge M11 | §4.8 index (690), kueri purge (708); §11 M11 (1405) | §5.2, §9.5 | **PASS** untuk A4.1. Bagian "P0V C.3 sketsa" di M3 §14.1 **tidak diterapkan**, karena tugas ini hanya mengizinkan perubahan A4.1. Lihat T-3 |
| AMD-11 | Penghapusan permanen keluarga di luar Phase 1; arsip saja | §4.9 (779); §7.2.2 bentuk `server` (1093) | §1.2, §3 Q15 | **PASS** |
| AMD-12 | `mutation_hash_v1` `STABLE`, tidak `STRICT`; `hash_v1_verified_server_versions()` `integer[]`; syarat trigger purge 1–8 termasuk `current_user = 'postgres'` | §7.2.3 kontrak (1112), aturan 7 (1150); §4.8 trigger (694–706) | §6.1, §6.2, §6.4, §15 | **PASS** |
| AMD-13 | `noop_identical` dihapus; server tidak membandingkan isi; upsert `base = version` → v+1 walau identik; `base ≠ version` → `version_mismatch` walau identik; merge = `server.data` → adopsi versi tanpa mutasi baru; duplikat hanya via `mutation_id` + `payload_hash`; menyimpang dari RF-B §5 | §4.9 CHECK (744, 748, 752–766); §7.2 tabel keputusan baris 3–4 (1000–1001) dan catatan penyimpangan (1017), butir `applied` tanpa perubahan (1022); §7.2.1 (1070); §7.2.2 (1083); §8.1 (1292, 1294) | §3 Q7, §8.1, §8.3, §8.5 | **PASS** |

Tidak ada amendemen berstatus FAIL. Tidak ada yang berstatus NEEDS VERIFICATION untuk teks A4.1. Satu bagian AMD-10 (sketsa P0V) sengaja tidak dikerjakan dan dicatat sebagai T-3.

## 3. Pemeriksaan khusus AMD-13 (Q7 final)

| # | Ketentuan owner | Di A4.1 revisi 9 | Hasil |
|---|---|---|---|
| 1 | Server tidak pernah membandingkan isi mutasi dengan isi record | §7.2 langkah 3.4 (995): "Server tidak pernah membandingkan..."; §4.9 (748) | Sesuai |
| 2 | Upsert aktif `base = version` → update v+1 walau identik | §7.2 tabel baris 3 (1000); catatan (1017) | Sesuai |
| 3 | Upsert `base ≠ version` → `version_mismatch` walau identik | §7.2 tabel baris 4 (1001) | Sesuai |
| 4 | `noop_identical` bukan kode aktif, tidak diizinkan CHECK, bukan tindakan klien | CHECK §4.9 hanya `noop_already_deleted` di cabang status 1 noop (758); §7.2.2 baris `applied` tanpa perubahan (1083); §8.1 butir 5 (1294) | Sesuai |
| 5 | `noop_already_deleted` tetap untuk delete pada tombstone atau record yang tidak ada | §7.2 tabel baris 6 dan 9; §4.9 (744); §7.2 (1022) | Sesuai |
| 6 | Merge klien = `server.data` → adopsi `server.version`, tanpa mutasi baru | §8.1 butir 3 (1292) | Sesuai |
| 7 | Duplikat hanya via `mutation_id` dan `payload_hash` | §7.2.1 (1070) | Sesuai |
| — | Penyimpangan dari RF-B §5 ditandai eksplisit | §4.9 (748), §7.2 (1017), §14.10 AMD-13 (1635), §15 (1722); header revisi 9 (7) | Sesuai |

### 3.1 Hasil pencarian `noop_identical` di A4.1 revisi 9

Ada 8 kemunculan. Tidak satu pun berupa aturan aktif.

| Baris | Konteks | Jenis |
|---|---|---|
| 7 | Header "Revisi 9": "**`noop_identical` dihapus** (menyimpang dari RF-B §5)" | Riwayat / penghapusan |
| 748 | §4.9 paragraf "`noop_identical` dihapus [revisi 9, AMD-13]" | Penghapusan, ditandai menyimpang dari RF-B §5 |
| 1017 | §7.2 "Penyimpangan dari RF-B §5": aturan revisi 8 "dibatalkan" | Riwayat aturan lama yang dibatalkan |
| 1294 | §8.1 butir 5: "Tidak ada tindakan untuk `noop_identical`, karena kode itu tidak ada lagi" | Larangan |
| 1397 | §11 M3: CHECK `applied_mutations_result_shape` "tanpa `noop_identical`" | Larangan |
| 1635 | §14.10 tabel amendemen, AMD-13 | Riwayat revisi |
| 1678 | §15 butir 34: INSERT dengan `result_code = 'noop_identical'` harus **ditolak** CHECK | Tes negatif |
| 1722 | §15 "Diperbaiki di revisi 9": "`noop_identical` dibatalkan" | Riwayat revisi |

Pencarian pendukung (dibaca baris per baris):
- `identik`: semua kemunculan lain berasal dari bagian yang tidak terkait (normalisasi email, kontrak hash, vektor emas, hasil inti respons) atau dari ketentuan Q7 di atas. Tidak ada kondisi "isi identik → applied".
- `RF-B §5`: hanya muncul sebagai penanda penyimpangan.
- `tanpa perubahan`: semua kemunculan di §4.9, §7.2, dan §7.2.2 merujuk hanya ke `noop_already_deleted`.

## 4. Pemeriksaan silang terhadap M3 revisi 3

| Unsur | M3 revisi 3 | A4.1 revisi 9 | Hasil |
|---|---|---|---|
| Tabel dan lokasi schema | `public.records`, `public.audit_log`, `internal.applied_mutations` | §2, §4.7–§4.9 | Sama |
| Kolom dan nullability | M3 §4 (15/15/14 kolom) | §4.7–§4.9 | Sama. Default: `audit_log.at` dan `applied_at` `now()`; timestamp `records` tanpa default |
| FK | `records.family_id`, `audit_log.family_id`, `applied_mutations.family_id`; tanpa FK identitas | §4.7, §4.8, §4.9, K19 | Sama |
| Constraint `records_*` | 8 CHECK + `records_family_seq_key` + `one_active_sleep` | §4.7 daftar nama (635) | Sama |
| Daftar tertutup handler `check_violation` | 8 nama (M3 §8.4) | §7.2 langkah 3.4 (988) | Sama, urutan dan ejaan identik |
| `applied_mutations_result_shape` | SQL null-safe M3 §5.3 | §4.9 (752–766) | Teks SQL identik |
| Pasangan `(op, entity)` | 8 kelompok, 28 op, 19 entity | §4.8 (674–686) | Sama |
| Index purge | `where before is not null or after is not null` | §4.8 (690) | Sama |
| Trigger purge | 8 syarat (M3 §6.4) | §4.8 (694–706) | Sama |
| `write_audit` | 11 parameter, urutan sama, `returns bigint`, aturan error | §9 (1329–1342) | Sama |
| `mutation_hash_v1` | `STABLE`, tidak `STRICT`, `PARALLEL SAFE` | §7.2.3 (1112): `STABLE`, tidak `STRICT` | Sama. `PARALLEL SAFE` hanya disebut di M3 (rincian implementasi, tidak bertentangan) |
| `hash_v1_verified_server_versions()` | `integer[]`, `IMMUTABLE`, `{170012}` | §7.2.3 aturan 7 (1150) | Sama |
| Tabel keputusan push | 16 baris (M3 §8.1) | 16 baris (§7.2, 997–1015) | Nomor, kondisi, hasil, kode, dan versi identik |
| Kode hasil push | `not_found`, `noop_already_deleted`, `record_constraint`, `invalid_batch`, `unknown_device`, plus kode revisi 8 | §4.9, §7.2, §7.2.2 | Sama |
| Bentuk `server` | `exists`/`deleted`/`version` | §7.2.2 (1090–1093) | Sama |
| Tindakan klien per kode | M3 §8.1 | §8.1 butir 3 dan 5 | Sama |
| Idempotensi | D1–D4, N1–N2 tidak berubah; dasar duplikat hanya `mutation_id` + `payload_hash` | §7.2.1 | Sama |
| Invarian seq | I1–I5 | §7.1 (921–933) | Sama |
| Protokol pull | `invalid_argument` → `is_member` → `hw` → `cursor_ahead` → satu statement → batas halaman → lubang seq | §7.3 (1254–1265) | Sama |
| Watermark tanpa seq | I3 | §7.1 I3; §7.2 langkah 3.5 | Sama |

Pemeriksaan bahwa revisi 9 tidak mengubah keputusan lain:
- **M3-Q1–M3-Q6 dan M3-Q8–M3-Q16**: masing-masing hanya mengubah lokasi yang disebut amendemennya (tabel §2). Hal yang tidak termasuk amendemen tidak tersentuh, misalnya guard hash, vektor emas, D1–D4, K5, dan K6.
- **Keputusan A4.1 K1–K20 dan Q1–Q4**: tidak berubah, kecuali K19 (diperjelas cakupannya, AMD-2) dan Q4 lainnya (delete pada record yang tidak ada ikut `applied`, AMD-4). Keduanya dicatat di §14.10 (1639) dan §14.2 (1502).
- **Referensi silang**: §14.10 melanjutkan penomoran butir ringkasan (36–49, setelah 35 di §14.9). §15 melanjutkan butir 34–41 setelah 33. Judul §14 dan §15 menyebut revisi 9. Nama keputusan M3 diberi awalan `M3-Q` di A4.1 supaya tidak tertukar dengan Q1–Q4 A4.1.

## 5. Temuan yang belum terselesaikan

Tidak ada kontradiksi antara A4.1 revisi 9 dan M3 revisi 3. Temuan berikut berada di luar cakupan AMD-1 sampai AMD-13 atau menunggu konfirmasi owner. Semuanya hanya dicatat, tidak diselesaikan dengan asumsi.

| # | Temuan | Lokasi | Dampak | Usulan tindak lanjut |
|---|---|---|---|---|
| T-1 | Header A4.1 masih menulis "Basis repository commit `27082ab` (main)" dan "Migration yang sudah ada" hanya A3, padahal M1 dan M2 sudah diterapkan di staging | A4.1 header (baris 17–19) | Metadata usang, tidak memengaruhi spesifikasi | Owner memutuskan apakah metadata diperbarui di revisi berikutnya. Status revisi 9 sudah menyebut M1/M2 diterapkan |
| T-2 | Pasangan `owner_recovery` → entity `owner_transfer` adalah interpretasi M3 (M3 §13 butir 1). Revisi 8 tidak memasangkan op dengan entity | A4.1 §4.8 (685) | Masuk CHECK M3. Bila owner memilih `family`, CHECK berubah sebelum SQL | **Butuh konfirmasi owner** sebelum SQL M3 |
| T-3 | Sketsa purge di P0V Lampiran C.3 (`PHASE-0-VERIFICATION.md` baris 752–758) masih memakai `snapshot_purged_at is null` saja, sehingga bertentangan dengan trigger revisi 9 syarat 5. M3 §14.1 AMD-10 menyebut "P0V C.3 sketsa", tetapi tugas ini hanya mengizinkan perubahan A4.1 | P0V | Bila M11 mengikuti P0V, batch purge gagal | A4.1 §4.8 (708) sudah menyatakan A4.1 yang berlaku dan sketsa P0V usang. Owner memutuskan apakah P0V diberi catatan |
| T-4 | A4.1 §4.5 menyebut `last_seen_at` diperbarui "push/pull", tetapi signature `pull_changes` tidak membawa `device_id` dan §7.3 menyatakan pull hanya-baca (M3 §13 butir 6) | A4.1 §4.5 (baris 552), §7.3 | Tidak memengaruhi M3. Memengaruhi M8 | Owner memutuskan sebelum M8 |
| T-5 | Validasi bentuk argumen (AMD-5) dijalankan di langkah 1 sebelum guard hash. Aturan guard revisi 8 menyebut "sebelum ... data mutasi dibaca/ditulis". Validasi `client_seq`/`mutation_id` revisi 8 juga sudah membaca argumen sebelum guard, jadi ini bukan perubahan pola. Namun frasa "data mutasi dibaca" bisa ditafsirkan mencakup pembacaan argumen | A4.1 §7.2 langkah 1, §7.2.3 aturan 7 | Ambiguitas teks, tidak memengaruhi M3 | Owner menegaskan tafsir sebelum M8: usulannya, "data mutasi" berarti `applied_mutations`/`records`, bukan argumen panggilan |
| T-6 | Nama kode baru di luar daftar revisi 8: `not_found`, `record_constraint`, `cursor_ahead`, `invalid_argument`, `unknown_device` (M3 §13 butir 2). Hanya `not_found` yang masuk CHECK M3 | A4.1 §4.9, §7.2, §7.3 | Penamaan | Dianggap disetujui bersama amendemen; owner dapat mengganti nama sebelum SQL M3 (untuk `not_found`) atau M8 (lainnya) |
| T-7 | Margin klien 60 000 byte untuk batas ukuran (M3 §13 butir 5) adalah rekomendasi, bukan kontrak server | A4.1 §4.7 (633) | Desain klien | Ditetapkan di fase klien |
| T-8 | M3 revisi 3 merujuk nomor baris A4.1 revisi 8 (misalnya "A4.1 baris 622"). Nomor itu tetap benar untuk commit `59862fe`, tetapi tidak cocok dengan revisi 9 | M3 | Hanya rujukan, tidak ada isi yang bertentangan | Tidak perlu tindakan selama M3 dibaca bersama commit basisnya. M3 tidak diubah sesuai larangan |

## 6. Kesimpulan

- A4.1 revisi 9 memuat AMD-1 sampai AMD-13. Ketiga belas amendemen berstatus **PASS**; bagian sketsa P0V dari AMD-10 tidak dikerjakan karena di luar izin (T-3).
- Hasil pemeriksaan silang: **A4.1 revisi 9 dan M3 revisi 3 konsisten.** Nama tabel, kolom, FK, constraint, index, fungsi, parameter, kode hasil, status, tabel keputusan, protokol pull, dan aturan versioning cocok.
- **Tidak ada `noop_identical` yang masih berlaku** di A4.1 revisi 9.
- **Kedua dokumen siap untuk review owner**, bukan untuk SQL. Sebelum SQL M3 disusun:
  1. owner meninjau dan menyetujui A4.1 revisi 9;
  2. owner mengonfirmasi T-2 (`owner_recovery`), karena masuk CHECK M3;
  3. owner memutuskan apakah T-1 dan T-3 ditangani sekarang atau dicatat.

  T-4 sampai T-8 tidak menghambat SQL M3.


## Staging confirmation addendum — 2026-12-06

The M3 pre-apply baseline and post-apply checks have now been run against staging PostgreSQL 17.12. M1 fingerprint before/after: `c4af270ff294c1a6aaf6723f7ab55cb1` (119 parts). M2 fingerprint before/after: `6456d1450126d6db064b0aee947d1cab` (54 parts). Both unchanged. This was a structural (catalog, read-only) check plus hash-contract checks. M3 status update: the M3 schema behavior test was later run on staging on 2026-12-07 with 207 PASS / 0 FAIL (xid 1316) and a clean postcheck; see `docs/cloud-sync/M3-STAGING-COMPLETION-REPORT.md`. It covers M3 schema behavior only, not the RPCs of M5/M8/M11.

A4.1 revision 9 exists in two states. Sequence: (1) revision 9 before finalization, SHA-256 `8bbb811f2e67f965c2ea371649f0a96b9562311b2c62100508effca498417e4c` (1724 lines), the copy recorded in §1 of this crosscheck; (2) the crosscheck findings T-1, T-2, T-3; (3) the owner's finalization of revision 9 (§14.11), producing the final repository file SHA-256 `871839d6a19526d1a9248757828d2942c6793c9cfa52336af09d425a24ad63fa` (1740 lines). The finalization changed only status, metadata, and notes (header, `owner_recovery` → `owner_transfer` status from interpretation to owner decision with the CHECK content unchanged, the final M2 name in §11, the P0V C.3 obsolescence note, and §14.11). No table, column, constraint, index, function, trigger, privilege, RLS, policy, hash contract, or verification procedure changed. The staging check read the pre-finalization copy. Both hashes are valid revision 9 states; the value `871839d6…` in the M3 report is the final reference and is not stale. The applied M3 SQL is consistent with both.

Documentation correction note (2026-12-06, after commit `270008f`): the final hash `871839d6…` above refers to A4.1 revision 9 **before the fixture-source correction** and remains recorded as a historical hash, as does `8bbb811f…` in §1. The correction only replaced one reference in §7.2.3 rule 6, from "fixture `validation.ts`" to the official fixture `tests/fixtures/record-fixtures.ts`, tested to pass the active validator `src/lib/validation.ts` through `tests/unit/record-fixtures.test.ts`. The M3 contract, the migration SQL (`27c98677…`), and the staging verification results did not change. A4.1 SHA-256 after the correction: `95dd56abad6c1cafae423ba5d08a7c6f3c43c6cc37fb9c5c72bbed473fb3fdd7`.

Golden vector ordering deviation (recorded 2026-12-07; A4.1 itself is not changed): A4.1 §7.2.3 rule 8 (stage 3 "sebelum M4", stage 4 "Lulus sebelum M4"), §11 A4.2, K18, and §15 item 31(a) require the golden vector file to be in Git and re-verified before M4. Actual order: the golden vector file `supabase/verification/20261206154842_mutation_hash_v1_golden.sql` (SHA-256 `98f83c0abf237da2dac02d9d8a549f6c8b321041425ba7f6addcc1bc8ca0b257`, N = 32, digest `0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f`) passed stage 4 on staging before M4 (owner-reported: 32/32, 0 mismatch, V1–V10 PASS, V6b PASS; exact time not known precisely), but it was **not in Git** when M4 `20261207033931_media_metadata` was applied. This is a deviation in Git ordering, not a stage 4 test failure. Item 31(a) cannot be satisfied by commit history, because any commit of the golden file is later than the application of M4. See `docs/cloud-sync/M4-STAGING-COMPLETION-REPORT.md`.
