# M3 — Sync Storage: desain final

> **Status terkini (catatan ditambahkan 7 Desember 2026; isi teknis dokumen tidak berubah)**
>
> - Dokumen ini adalah desain M3 **revisi 3 final**. Keputusan Q1–Q16, amendemen AMD-1 sampai AMD-13, dan seluruh spesifikasi di bawah tidak diubah oleh catatan ini.
> - SQL migration M3 **sudah diterapkan** ke project staging `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`):
>   - versi migration di server: `20261206154842` (`sync_storage`);
>   - file `supabase/migrations/20261206154842_sync_storage.sql`, SHA-256 `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e`.
> - Uji perilaku skema M3 di staging: **207 PASS, 0 FAIL**. Uji berjalan dalam satu transaksi yang di-rollback, dan postcheck menunjukkan tidak ada data uji yang tertinggal. Cakupannya hanya perilaku skema M3 (§12.2); RPC M5/M8/M11 belum dibuat dan belum diuji. Rincian di `docs/cloud-sync/M3-STAGING-COMPLETION-REPORT.md`.
> - Kalimat status di header dan bagian di bawah, misalnya "SQL M3 **belum boleh disusun**", "Tidak mengubah A4.1 revisi 8", dan "Tidak ada SQL migration" (§16), adalah **status historis** saat dokumen ditetapkan final pada 6 Desember 2026, bukan status saat ini. A4.1 kemudian diperbarui menjadi revisi 9 (berisi AMD-1 sampai AMD-13) dan menjadi spesifikasi database utama.
> - SHA-256 dokumen ini saat ditetapkan final, sebelum catatan ini ditambahkan: `9b83b6daebca8d109a1e14cf8bdb35d4382869e92391174285f5ae426776e467`. Hash itu dirujuk A4.1 revisi 9, laporan pemeriksaan silang, dan laporan draft SQL M3 sebagai hash historis isi desain.

| | |
|---|---|
| Tanggal | 6 Desember 2026 |
| Revisi | **3 (final)**. Revisi 1 = draf review dengan 16 pertanyaan terbuka. Revisi 2 menerapkan keputusan owner Q1–Q16 dan perbaikan R-K1–R-T7. Revisi 3 = koreksi final Q7: `noop_identical` dihapus sepenuhnya |
| Status | **Desain lengkap, tanpa keputusan teknis terbuka.** SQL M3 **belum boleh disusun** sampai A4.1 revisi 9 (amendemen §14.1) disetujui dan diperiksa silang terhadap dokumen ini |
| Branch / basis | `feat/cloud-sync-phase-1`, HEAD `59862fe` (M2) |
| Target | Staging `qndvbiwooqaqbsfixrqi`, PostgreSQL 17.12 (`server_version_num = 170012`, dibaca ulang read-only 6 Des 2026) |
| Sifat | Dokumen turunan. Tidak mengubah A4.1 revisi 8, A3, M1, M2. Setiap penyimpangan dari teks A4.1 diberi label **[AMD-n]** dan dikumpulkan di §14.1 |

Sumber (nomor baris mengacu ke commit `59862fe`):

| Kode | File |
|---|---|
| **A4.1** | `docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md` (revisi 8) |
| **P0V** | `docs/cloud-sync/PHASE-0-VERIFICATION.md` |
| **A3** | `supabase/migrations/20261206091344_security_baseline.sql` |
| **M1** | `supabase/migrations/20261206122403_family_core.sql` |
| **M2** | `supabase/migrations/20261206131020_family_invitations.sql` |
| **README** | `supabase/README.md` |
| **KODE** | `src/db/schema.ts`, `src/types/index.ts`, `src/lib/validation.ts` |
| **KAT** | Query katalog read-only ke staging, 6 Des 2026 (§15) |

Penanda tanggung jawab: **[M3]** diimplementasikan migration M3. **[M5]**, **[M6]**, **[M8]**, **[M11]** = aturan yang ditetapkan dokumen ini tetapi diimplementasikan migration itu. M3 **tidak** mengimplementasikan RPC apa pun dan tes M3 tidak boleh mengklaim perilaku RPC.

---

## 1. Scope dan non-scope

### 1.1 Isi migration M3

| # | Objek | Schema | Sumber |
|---|---|---|---|
| 1 | Tabel `records` + constraint + index + RLS + policy SELECT | `public` | A4.1 §4.7, §11 baris 1285 |
| 2 | Tabel `audit_log` + constraint + index + RLS tanpa policy | `public` | A4.1 §4.8 |
| 3 | Fungsi trigger `internal.audit_log_guard()`, `internal.audit_log_no_truncate()` dan dua trigger di `audit_log` | `internal` / `public` | A4.1 §4.8 baris 662–668 |
| 4 | Tabel `applied_mutations` + constraint + RLS tanpa policy | `internal` | A4.1 §4.9 |
| 5 | Fungsi trigger `internal.applied_mutations_no_update()` + trigger | `internal` | A4.1 §4.9 baris 719 |
| 6 | `internal.write_audit(...)` | `internal` | A4.1 §9 |
| 7 | `internal.mutation_hash_v1(...)` | `internal` | A4.1 §7.2.3 baris 1017–1026 |
| 8 | `internal.hash_v1_verified_server_versions()` | `internal` | A4.1 §7.2.3 aturan 7, aturan 8 tahap 1 |

### 1.2 Bukan bagian M3

| Hal | Di mana |
|---|---|
| `media_objects` | M4 |
| `internal.validate_record` + fixture paritas CHECK (§8.4) | M5 |
| `create_family`, undangan, perangkat, `update_family_settings`, `archive_family` | M6 |
| `push_changes`, `pull_changes`, `get_deleted_snapshot`, `list_audit`, guard + kanari | M8 |
| Purge snapshot audit, `pg_cron`, `maintenance_runs` | M11 |
| Vektor emas hash v1 (tahap 2–4) | Setelah M3 terverifikasi, sebelum M4, persetujuan terpisah (A4.1 baris 1150–1152) |
| Pemadatan `applied_mutations` | Ditunda (K7) |
| Penghapusan permanen keluarga | **Di luar Phase 1 (Q15).** Hanya arsip (`families.status = 'archived'`) |
| Realtime | Ditunda (K14) |

§7–§10 mengatur perilaku RPC karena bentuk tabel M3 bergantung padanya. Bagian itu adalah **spesifikasi wajib** untuk M5/M6/M8/M11, bukan isi M3.

---

## 2. Keputusan yang diwarisi

| # | Keputusan | Sumber |
|---|---|---|
| W1 | Semua penulisan lewat RPC `SECURITY DEFINER` milik `postgres`, `search_path = ''`, tanpa policy tulis | A4.1 §3.1 baris 172 |
| W2 | RLS aktif eksplisit di setiap tabel termasuk `internal`; tanpa `FORCE` | A4.1 §3.1 baris 173, §3.3 baris 245, T10 |
| W3 | `REVOKE ALL` dari `public, anon, authenticated, service_role` per tabel dan sequence identity; `SELECT` hanya untuk tabel baca langsung | A4.1 §3.2 baris 189–213, T8 |
| W4 | Schema `internal` tanpa `USAGE` untuk role klien; pemilik `postgres` | A3 baris 93–95; P0V C.4 D1 |
| W5 | Default global `EXECUTE` untuk `PUBLIC` dicabut bagi fungsi milik `postgres` | A3 baris 45 |
| W6 | Lokasi: `records`, `audit_log` di `public`; `applied_mutations` di `internal` | A4.1 §2 baris 158–164 |
| W7 | `records` boleh `SELECT` langsung (RLS `is_member`); `audit_log` hanya lewat RPC (K5) | A4.1 K5 baris 1339 |
| W8 | `audit_log` append-only, 5 lapisan; fungsi trigger di `internal`; postgres/supabase_admin dapat melewati (diterima) | A4.1 §4.8; P0V C.4 baris 834–845 |
| W9 | `applied_mutations`: kolom hasil terpisah (K6), tanpa isi jurnal, tanpa `user_id`, trigger tolak UPDATE | A4.1 §4.9 |
| W10 | Idempotensi `mutation_id` lintas perangkat; watermark D8 hanya naik oleh hasil terminal; D1–D4, N1–N2 | A4.1 §7.2, §7.2.1 |
| W11 | Kontrak hash v1 = `jsonb::text` PG 17.12 + guard versi + kanari + vektor emas | A4.1 §7.2.3 |
| W12 | Seq per keluarga dari `internal.next_seq` di bawah `internal.lock_family` | A4.1 §7.1 baris 847–863; M1 baris 324–359 |
| W13 | Tombstone tanpa isi, disimpan selamanya; snapshot audit 12 bulan | A4.1 §8.2; P0V C.1 |
| W14 | Handler push hanya menangkap kondisi terdaftar, tanpa `WHEN OTHERS`; error lain membatalkan seluruh batch | A4.1 §7.2 langkah 3.4 dan 4 |
| W15 | ~~Upsert `base_version ≠ version` dengan isi identik → `applied` `noop_identical` (RF-B §5)~~ **Tidak diwarisi.** Dibatalkan oleh keputusan owner Q7 final (revisi 3); lihat AMD-13 | A4.1 §7.2 tabel baris 3, §4.9, §7.2.2 |
| W16 | `service_role` tanpa grant tabel/RPC | A4.1 §3.5, K20 |
| W17 | Pola migration: tanpa `BEGIN/COMMIT`, owner eksplisit, verifikasi SELECT-only, tes perilaku rollback setelah verifikasi katalog, tiga persetujuan | README §1–§5; keputusan owner M2 |
| W18 | A1/A2 (P0V Risiko A) hanya relevan untuk M10 | P0V baris 424–459 |

---

## 3. Keputusan owner Q1–Q16 (final)

| # | Keputusan | Diterapkan di | Amendemen |
|---|---|---|---|
| Q1 | `applied_mutations` hanya FK `family_id` → `families(id)` NO ACTION. Tanpa FK `device_id` | §4.3, §5.3 | AMD-1 (klarifikasi) |
| Q2 | Tanpa FK untuk identitas pengguna (`created_by`, `updated_by`, `deleted_by`, `audit_log.actor`) | §4.1, §4.2 | AMD-2 (klarifikasi K19) |
| Q3 | Timestamp `records` tanpa default, diisi RPC; `audit_log.at` dan `applied_mutations.applied_at` default `now()` | §4 | — (sesuai dictionary) |
| Q4 | `write_audit` punya parameter eksplisit `p_device_id`, `p_mutation_id`; wajib non-null untuk op record | §6.3, §9 | AMD-3 |
| Q5 | Tanpa kolom `seq` di `audit_log`; audit mutasi dihubungkan lewat `applied_mutations` | §9.3 | — |
| Q6 | Perilaku record tidak ditemukan ditetapkan; `not_found` baru | §8.1 | AMD-4 |
| Q7 | Kesamaan payload tidak pernah dievaluasi. Upsert aktif `base = version` → selalu update `version + 1` + audit, walau identik. Upsert aktif `base ≠ version` → selalu `version_mismatch`, walau identik. `noop_identical` dihapus; `noop_already_deleted` tetap | §5.3, §8.1, §8.3, §8.5 | AMD-13 |
| Q8 | M5 paritas dengan CHECK; M8 memetakan `23514` pada constraint `records_*` ke `rejected` | §8.4 | AMD-5 |
| Q9 | UNIQUE `(family_id, seq)` di `records`; satu seq per baris yang dapat di-pull | §5.1, §7.4 | AMD-6 |
| Q10 | Pull: high-water mark dibaca dulu, lalu satu statement `UNION ALL` | §7.2 | AMD-7 |
| Q11 | Cursor > `families.last_seq` → error `cursor_ahead` | §7.2 | AMD-7 |
| Q12 | Batas ukuran `octet_length(data::text) <= 65536` | §5.1 | **AMD-8 (wajib sebelum SQL, ditetapkan owner)** |
| Q13 | CHECK daftar tertutup pasangan `(op, entity)` di `audit_log`, termasuk op media; tanpa CHECK pasangan actor/timestamp | §5.2 | AMD-9 |
| Q14 | Index purge: `(id) where before is not null or after is not null` | §5.2, §9.5 | AMD-10 |
| Q15 | Penghapusan permanen keluarga di luar Phase 1; hanya arsip | §1.2, §11 | AMD-11 (koreksi teks) |
| Q16 | `hash_v1_verified_server_versions()` → `integer[]`; lapisan 5 `current_user = 'postgres'` di trigger; volatilitas fungsi hash diverifikasi katalog → **`STABLE`** | §6, §15 | AMD-12 |

**Q7 final (revisi 3).** Server tidak pernah membandingkan `data` mutasi dengan `data` tersimpan. Satu-satunya hasil `applied` tanpa perubahan adalah `noop_already_deleted` (delete pada tombstone atau record yang tidak ada), yang ditentukan oleh **keberadaan** baris, bukan isi. Konsekuensi yang diterima: dua perangkat yang mengirim isi identik secara bersamaan menghasilkan satu `applied` dan satu `version_mismatch`; klien kedua menyelesaikannya tanpa mutasi baru (§8.1 tindakan klien). Ini menyimpang dari RF-B §5 dan A4.1 §7.2 tabel baris 3 (AMD-13).

---

## 4. Struktur tabel

Konvensi: timestamp server diisi `now()` (waktu transaksi), identitas pengguna dari `auth.uid()` (A4.1 §4 baris 295).

### 4.1 `public.records`

| Kolom | Tipe | Null | Default | Keterangan |
|---|---|---|---|---|
| `family_id` | `uuid` | tidak | — | PK(1), FK → `families(id)` NO ACTION |
| `entity` | `text` | tidak | — | PK(2) |
| `id` | `text` | tidak | — | PK(3) |
| `data` | `jsonb` | **ya** | — | NULL = tombstone; selain itu objek JSON |
| `version` | `bigint` | tidak | — | `>= 1` |
| `seq` | `bigint` | tidak | — | `>= 1`, unik per keluarga |
| `created_at` | `timestamptz` | tidak | — | diisi RPC; tidak berubah |
| `created_by` | `uuid` | tidak | — | tanpa FK (Q2) |
| `created_device` | `uuid` | ya | — | tanpa FK |
| `updated_at` | `timestamptz` | tidak | — | diisi RPC pada setiap perubahan |
| `updated_by` | `uuid` | tidak | — | tanpa FK |
| `updated_device` | `uuid` | ya | — | |
| `deleted_at` | `timestamptz` | ya | — | |
| `deleted_by` | `uuid` | ya | — | tanpa FK |
| `deleted_device` | `uuid` | ya | — | |

`created_device`/`updated_device`/`deleted_device` nullable sesuai dictionary. M8 selalu mengisinya dengan `p_device_id`; nilai NULL hanya mungkin dari jalur administratif di masa depan.

### 4.2 `public.audit_log`

| Kolom | Tipe | Null | Default | Keterangan |
|---|---|---|---|---|
| `id` | `bigint generated always as identity` | tidak | identity | PK |
| `family_id` | `uuid` | tidak | — | FK → `families(id)` NO ACTION |
| `at` | `timestamptz` | tidak | `now()` | |
| `actor` | `uuid` | ya | — | tanpa FK |
| `actor_kind` | `text` | tidak | — | |
| `device_id` | `uuid` | ya | — | tanpa FK |
| `mutation_id` | `uuid` | ya | — | |
| `op` | `text` | tidak | — | |
| `entity` | `text` | tidak | — | |
| `record_id` | `text` | tidak | — | ID objek (record id, UUID keluarga/anggota/undangan/perangkat/transfer, id media) |
| `version` | `bigint` | ya | — | versi sesudah operasi (record) |
| `before` | `jsonb` | ya | — | |
| `after` | `jsonb` | ya | — | |
| `note` | `text` | ya | — | |
| `snapshot_purged_at` | `timestamptz` | ya | — | |

### 4.3 `internal.applied_mutations`

| Kolom | Tipe | Null | Default | Keterangan |
|---|---|---|---|---|
| `family_id` | `uuid` | tidak | — | PK(1), FK → `families(id)` NO ACTION (Q1) |
| `mutation_id` | `uuid` | tidak | — | PK(2) |
| `device_id` | `uuid` | tidak | — | tanpa FK (Q1) |
| `client_seq` | `bigint` | tidak | — | |
| `payload_hash` | `bytea` | tidak | — | |
| `payload_hash_version` | `smallint` | tidak | — | |
| `entity` | `text` | tidak | — | |
| `record_id` | `text` | tidak | — | |
| `status` | `smallint` | tidak | — | 1 applied, 2 conflict, 3 rejected, 4 invariant |
| `version` | `bigint` | ya | — | boleh `0` (record tidak ada) |
| `seq` | `bigint` | ya | — | |
| `result_code` | `text` | ya | — | |
| `result_field` | `text` | ya | — | |
| `applied_at` | `timestamptz` | tidak | `now()` | |

---

## 5. Constraint dan index

Nama constraint di bawah adalah **kontrak**: handler M8 (§8.4) dan tes merujuknya. Semua constraint `NOT DEFERRABLE`. Setiap ekspresi CHECK ditulis **null-safe**: untuk baris yang lolos kolom `NOT NULL`, ekspresi selalu menghasilkan `true` atau `false`, tidak pernah `NULL` (perbaikan R-T5; PostgreSQL menerima CHECK yang bernilai `NULL`).

### 5.1 `records`

| Nama | Definisi |
|---|---|
| `records_pkey` | PK `(family_id, entity, id)` |
| `records_family_id_fkey` | FK `(family_id)` → `public.families(id)` |
| `records_family_seq_key` | **UNIQUE** `(family_id, seq)` [AMD-6]. Menggantikan index non-unique `records_family_seq` A4.1 baris 622; melayani pola query yang sama |
| `one_active_sleep` | UNIQUE index `(family_id) where entity = 'sleep' and deleted_at is null and (data->>'endAt') is null` (nama = kontrak A4.1 baris 911) |
| `records_entity_valid` | `entity in ('profile','growth','meals','recipes','health','vaccines','milestones','documents','sleep','stools','diapers','setting')` |
| `records_id_format` | `id ~ '^[A-Za-z0-9_-]{1,64}$'` |
| `records_profile_id` | `entity <> 'profile' or id = 'main'` |
| `records_setting_id` | `entity <> 'setting' or id in ('sleepTargetHours','sleepUseAgeRecommendation')` |
| `records_version_positive` | `version >= 1` |
| `records_tombstone_shape` | `(deleted_at is null) = (data is not null)` |
| `records_data_identity` | lihat di bawah [AMD-8 terkait R-T5] |
| `records_data_size` | `data is null or octet_length(data::text) <= 65536` [AMD-8] |

```sql
-- records_data_identity (bentuk final; null-safe)
data is null
or (
  jsonb_typeof(data) = 'object'
  and case when entity = 'setting'
        then data ? 'key' and jsonb_typeof(data->'key') = 'string' and (data->>'key') = id
        else data ? 'id'  and jsonb_typeof(data->'id')  = 'string' and (data->>'id')  = id
      end
)
```

Analisis null-safety: bila `data` tidak null, `jsonb_typeof(data)` tidak null; `data ? k` tidak null; bila kunci tidak ada, `jsonb_typeof(data->k)` = NULL tetapi didahului `data ? k = false` sehingga `false AND NULL = false`; bila nilainya JSON `null`, `jsonb_typeof` = `'null'` → false; bila bukan string (mis. angka `5` vs id `'5'`) → false. Pemeriksaan `jsonb_typeof(data) = 'object'` mencegah array `["id"]` lolos lewat operator `?`. Semua fungsi yang dipakai `IMMUTABLE` (KAT, §15).

`records_tombstone_shape`, `records_profile_id`, `records_setting_id`, `records_entity_valid`, `records_id_format`, `records_version_positive` hanya memakai kolom `NOT NULL` → tidak pernah NULL. `records_data_size`: untuk tombstone nilainya `true` secara eksplisit.

**Semantik ukuran [AMD-8, Q12].** Batas adalah panjang UTF-8 teks kanonik `jsonb` (`jsonb_out`: spasi setelah `:` dan `,`, urutan kunci jsonb). Panjang ini **berbeda** dari `JSON.stringify` di klien (tanpa spasi); untuk objek berisi banyak kunci pendek, teks jsonb lebih panjang beberapa persen. Konsekuensi: validator klien wajib memakai margin (rekomendasi: tolak bila `JSON.stringify` > 60 000 byte) dan validator server M5 memakai ekspresi yang **identik** dengan CHECK.

Tidak ada CHECK pasangan `deleted_by`/`deleted_device` ↔ `deleted_at`, `created_*`, atau `updated_*` (W17, Q13).

### 5.2 `audit_log`

| Nama | Definisi |
|---|---|
| `audit_log_pkey` | PK `(id)` |
| `audit_log_family_id_fkey` | FK `(family_id)` → `public.families(id)` |
| `audit_log_actor_kind_valid` | `actor_kind in ('user','admin','system')` |
| `audit_log_note_length` | `note is null or char_length(note) <= 200` |
| `audit_log_op_entity_valid` | daftar tertutup pasangan, di bawah [AMD-9] |
| `audit_log_family_idx` | `(family_id, id desc)` — `list_audit` |
| `audit_log_deleted_idx` | `(family_id, entity, record_id, id desc) where op = 'delete'` — `get_deleted_snapshot` |
| `audit_log_purge_idx` | `(id) where before is not null or after is not null` [AMD-10] — purge M11 |

**Pasangan `(op, entity)` yang sah** (`audit_log_op_entity_valid`):

| `op` | `entity` | Penulis |
|---|---|---|
| `create`, `update`, `delete`, `restore` | 12 entity record (§5.1) | M8 `push_changes` |
| `media_register`, `media_upload`, `media_not_uploadable`, `media_reupload`, `media_cloud_delete`, `media_cloud_delete_failed` | `media` | M9/M10 |
| `family_create`, `family_archive` | `family` | M6 |
| `member_join`, `member_remove`, `member_leave` | `member` | M6 |
| `invite_create`, `invite_revoke`, `invite_accept`, `invite_accept_failed` | `invitation` | M6 |
| `device_register`, `device_retire` | `device` | M6 |
| `settings_update` | `settings` | M6 |
| `owner_transfer_request`, `owner_transfer_cancel`, `owner_transfer_decline`, `owner_transfer_expire`, `owner_transfer_accept`, `owner_recovery` | `owner_transfer` | M7/M10 |

Total 28 op (A4.1 baris 653–655) dan 19 entity (12 + 7, baris 644). Bentuk SQL: `(op in ('create','update','delete','restore') and entity in (<12>)) or (op in (<6 media>) and entity = 'media') or …` — setiap cabang memakai kolom `NOT NULL`, jadi null-safe. Pemetaan `owner_recovery` → `owner_transfer` adalah turunan (A4.1 tidak memasangkan op dengan entity); lihat §13 butir 1.

Nama entity `setting` (record) dan `settings` (`family_settings`) memang berbeda dan dipisahkan oleh pasangan op.

### 5.3 `applied_mutations`

| Nama | Definisi |
|---|---|
| `applied_mutations_pkey` | PK `(family_id, mutation_id)` |
| `applied_mutations_family_id_fkey` | FK `(family_id)` → `public.families(id)` [AMD-1] |
| `applied_mutations_device_seq` | UNIQUE `(family_id, device_id, client_seq)` |
| `applied_mutations_client_seq_positive` | `client_seq > 0` |
| `applied_mutations_payload_hash_length` | `octet_length(payload_hash) = 32` |
| `applied_mutations_payload_hash_version_valid` | `payload_hash_version in (1)` |
| `applied_mutations_entity_valid` | sama dengan `records_entity_valid` |
| `applied_mutations_record_id_format` | `record_id ~ '^[A-Za-z0-9_-]{1,64}$'` |
| `applied_mutations_status_range` | `status between 1 and 4` |
| `applied_mutations_result_code_format` | `result_code is null or result_code ~ '^[a-z_]{1,40}$'` |
| `applied_mutations_result_field_format` | `result_field is null or result_field ~ '^[A-Za-z0-9_.\[\]]{1,64}$'` |
| `applied_mutations_result_shape` | di bawah [AMD-4] |

```sql
-- applied_mutations_result_shape (bentuk final, null-safe)
   (status = 1 and version is not null and version >= 1 and seq is not null and seq >= 1
      and result_code is null and result_field is null)                                   -- applied, berubah
or (status = 1 and version is not null and version >= 0 and seq is null
      and result_code is not null and result_code in ('noop_already_deleted')
      and result_field is null)                                                            -- applied, tanpa perubahan
or (status = 2 and version is not null and version >= 0 and seq is null
      and result_code is not null
      and result_code in ('version_mismatch','deleted','not_deleted','not_found')
      and result_field is null)                                                            -- conflict
or (status = 3 and version is null and seq is null and result_code is not null)            -- rejected
or (status = 4 and version is null and seq is null
      and result_code is not null and result_code in ('sleep_active_exists')
      and result_field is null)                                                            -- invariant
```

Catatan null-safety: setiap perbandingan pada kolom nullable didahului `IS NOT NULL` (atau `IS NULL`), sehingga setiap cabang bernilai `true`/`false` dan tidak ada kombinasi NULL yang lolos karena CHECK bernilai NULL. Tes §12.2 mencakup setiap kombinasi NULL.

Konsistensi tambahan (tidak bisa ditegakkan CHECK, ditegakkan M8 dan diuji M8): `not_found` hanya dengan `version = 0`; `noop_already_deleted` dengan `version = 0` hanya untuk delete pada record yang tidak ada.

### 5.4 Index terhadap pola query

| Query | Index | Status |
|---|---|---|
| Pull `records`: `family_id = $1 and seq > $2 and seq <= $hw order by seq` | `records_family_seq_key` | cocok |
| Push: `records` by PK `FOR UPDATE` | `records_pkey` | cocok |
| Push: `applied_mutations` by `(family_id, mutation_id)` | `applied_mutations_pkey` | cocok (UUIDv7) |
| `list_audit(family_id, before_id, limit)` | `audit_log_family_idx` | cocok |
| `get_deleted_snapshot(family_id, entity, id)` | `audit_log_deleted_idx` | cocok |
| Purge M11 (§9.5) | `audit_log_purge_idx` | cocok; baris keluar dari index setelah dipurge |
| FK `family_id` ketiga tabel | PK/UNIQUE/index berawalan `family_id` | lint `unindexed_foreign_keys` tidak terpicu |
| Pull tabel M1 (`devices`, `family_members`, `owner_transfers`) | `*_family_id_seq_idx` (non-unique, KAT) | cocok; keunikan dijamin aturan §7.4, bukan constraint |
| Pull `family_settings` | PK `(family_id)`, satu baris per keluarga | cocok |

---

## 6. Fungsi dan trigger M3

Semua fungsi: pemilik `postgres`, `set search_path = ''`, nama objek lengkap dengan schema, `REVOKE ALL ON FUNCTION … FROM public, anon, authenticated, service_role` eksplisit, **tidak** `SECURITY DEFINER` (dipanggil dari fungsi definer milik `postgres` atau oleh trigger). Allowlist definer (G4) tetap dua: `is_member`, `is_owner`.

### 6.1 `internal.mutation_hash_v1`

```text
internal.mutation_hash_v1(p_entity text, p_id text, p_op text, p_base_version bigint, p_data jsonb)
returns bytea  LANGUAGE sql  STABLE  PARALLEL SAFE  (tidak STRICT)
= sha256(convert_to(jsonb_build_object('entity',p_entity,'id',p_id,'op',p_op,
                                       'base_version',p_base_version,'data',p_data)::text, 'UTF8'))
```

- **Volatilitas `STABLE` [AMD-12, Q16].** KAT: `jsonb_build_object` = `s`, `convert_to(text,name)` = `s`, `jsonb_out` = `i`, `sha256(bytea)` = `i`. Fungsi yang memanggil fungsi `STABLE` tidak boleh dideklarasikan `IMMUTABLE`. A4.1 tidak menetapkan volatilitas; ini klarifikasi.
- Tidak `STRICT`: `p_data` NULL (delete) harus menghasilkan `"data": null`, bukan hasil NULL.
- Hasil selalu 32 byte. Stabilitas lintas versi dijaga guard + kanari + vektor emas (W11), bukan oleh volatilitas.

### 6.2 `internal.hash_v1_verified_server_versions`

`returns integer[] LANGUAGE sql IMMUTABLE PARALLEL SAFE` = `select '{170012}'::integer[]`. Pembanding: `current_setting('server_version_num')::integer = any(internal.hash_v1_verified_server_versions())` [Q16]. Daftar hanya diubah lewat migration bertingkat (A4.1 aturan 7).

### 6.3 `internal.write_audit` [AMD-3, Q4]

```text
internal.write_audit(
  p_family_id   uuid,
  p_actor_kind  text,
  p_op          text,
  p_entity      text,
  p_record_id   text,
  p_version     bigint,
  p_before      jsonb,
  p_after       jsonb,
  p_note        text,
  p_device_id   uuid,
  p_mutation_id uuid
) returns bigint            -- audit_log.id
LANGUAGE plpgsql  VOLATILE
```

Urutan:
1. `actor := case when p_actor_kind = 'user' then auth.uid() else null end`.
2. Bila `p_actor_kind = 'user'` dan `actor` NULL → `raise exception using errcode = 'insufficient_privilege', message = 'write_audit: no auth.uid() for user actor'`.
3. Bila `p_op in ('create','update','delete','restore')` dan (`p_device_id` NULL atau `p_mutation_id` NULL atau `p_version` NULL) → `raise exception using errcode = 'invalid_parameter_value'`.
4. INSERT satu baris (`at`, `id` dari default). CHECK `audit_log_op_entity_valid`, `actor_kind`, panjang `note` berlaku.
5. Kembalikan `id`.

Parameter tidak punya default: setiap pemanggil menulis kesebelas argumen, sehingga nilai `NULL` untuk konteks mutasi adalah pilihan eksplisit (op administratif), bukan lupa. Tidak ada setting sesi yang dipakai → tidak ada atribusi basi antar-mutasi dalam satu batch (R-T3).

Error dari langkah 2–4 adalah **bug pemanggil**, bukan kondisi yang diperkirakan; di push, error itu tidak ditangkap handler dan membatalkan batch (W14). Tes M8 memastikan jalur normal tidak pernah memicunya.

### 6.4 `internal.audit_log_guard()` — trigger `BEFORE UPDATE OR DELETE FOR EACH ROW` [R-T6]

```text
if TG_OP = 'DELETE'                                   → raise (errcode 'restrict_violation')
-- TG_OP = 'UPDATE': semua syarat wajib terpenuhi, selain itu raise
 1. current_setting('app.audit_purge', true) = 'on'              -- lapisan 2 (flag transaksi)
 2. current_user = 'postgres'                                    -- lapisan 5 (Q16; tambahan saja)
 3. old.at < now() - interval '12 months'                        -- umur
 4. old.snapshot_purged_at is null                               -- belum pernah dipurge
 5. old.before is not null or old.after is not null              -- snapshot memang masih ada
 6. new.before is null and new.after is null                     -- keduanya dikosongkan
 7. new.snapshot_purged_at is not null                           -- terisi
 8. (new.id, new.family_id, new.at, new.actor, new.actor_kind, new.device_id, new.mutation_id,
     new.op, new.entity, new.record_id, new.version, new.note)
    is not distinct from
    (old.id, old.family_id, old.at, old.actor, old.actor_kind, old.device_id, old.mutation_id,
     old.op, old.entity, old.record_id, old.version, old.note)   -- metadata tidak berubah
return new
```

- Syarat 8 memakai `IS NOT DISTINCT FROM` pada row constructor sehingga kolom nullable (`actor`, `device_id`, `mutation_id`, `version`, `note`) aman.
- Setiap kolom tabel tercakup: 12 di syarat 8, 3 di syarat 6–7. Penambahan kolom ke `audit_log` di masa depan **wajib** memperbarui syarat 8 dalam migration yang sama (dicek tes katalog: jumlah kolom = 15).
- Tidak ada jalur UPDATE lain: tanpa grant, trigger berlaku juga untuk `postgres`, `UPDATE … FROM`, `MERGE`, `INSERT … ON CONFLICT DO UPDATE` (tidak dipakai; tetap terkena trigger). UPDATE kedua pada baris yang sudah dipurge gagal di syarat 4 dan 5.
- Pesan error tidak memuat isi snapshot.
- Batas yang diterima (W8): pemilik tabel dapat `ALTER TABLE … DISABLE TRIGGER`; `supabase_admin` dapat melewati semuanya.

### 6.5 `internal.audit_log_no_truncate()` — `BEFORE TRUNCATE FOR EACH STATEMENT`

Selalu `raise` (`restrict_violation`).

### 6.6 `internal.applied_mutations_no_update()` — `BEFORE UPDATE FOR EACH ROW`

Selalu `raise` (`restrict_violation`). DELETE tidak diblokir trigger: tidak ada grant DELETE, tidak ada RPC yang menghapus (pemadatan K7 ditunda, penghapusan keluarga di luar Phase 1). Perilaku ini sesuai A4.1 baris 719.

---

## 7. Urutan, seq, dan alur pull

### 7.1 Invarian seq (A4.1 §7.1 baris 856–861, dipertegas)

| # | Invarian | Penegak |
|---|---|---|
| I1 | Setiap alokasi seq terjadi di transaksi yang memegang `internal.lock_family(fid)` sampai COMMIT | M6/M8 (review + tes). `next_seq` M1 tidak memeriksa lock sendiri; M3 tidak mengubah M1 |
| I2 | Setiap baris yang **berubah dan dapat di-pull** menerima `seq` baru dari `next_seq(fid, n)`; satu nilai seq dipakai oleh tepat **satu** baris di seluruh tabel yang di-pull | M6/M8; `records_family_seq_key` untuk `records` |
| I3 | Pembaruan yang tidak perlu disinkronkan **tidak** mengalokasikan seq: `devices.applied_client_seq` dan `devices.last_seen_at` (push), `families.last_seq` sendiri | M8 [AMD-6] |
| I4 | Nilai seq tidak pernah dipakai ulang; savepoint/transaksi yang di-rollback mengembalikan `last_seq` sehingga tidak ada lubang dari rollback | M1 `next_seq` (UPDATE di baris `families`) |
| I5 | Lubang seq tetap ada secara normal: baris yang berubah lagi meninggalkan seq lamanya. Pull wajib tahan lubang (§7.2) | M8 |

Dari I1: karena seq dialokasikan dan di-COMMIT bersama `families.last_seq` di bawah lock yang sama, nilai `families.last_seq` yang terlihat ter-commit = `H` menjamin **setiap** seq ≤ `H` berasal dari transaksi yang sudah COMMIT.

### 7.2 `pull_changes(p_family_id, p_since_seq, p_limit)` [M8; AMD-7, Q10, Q11, R-K1, R-K2, R-T4, R-T7]

```text
 0. Validasi argumen: p_since_seq is not null and >= 0, 1 <= p_limit <= 500   → invalid_argument
 1. is_member(p_family_id)                                                      → not_member
 2. hw := select last_seq from families where id = p_family_id                 (statement 1)
 3. if p_since_seq > hw                                                          → cursor_ahead
 4. rows := satu statement (statement 2):
       with src as (
         select seq, 'records'  as kind, … from records          where family_id = $f and seq > $since and seq <= $hw
         union all select seq, 'member',  … from family_members  where …same…
         union all select seq, 'device',  … from devices         where …
         union all select seq, 'transfer',… from owner_transfers where …
         union all select seq, 'settings',… from family_settings where …
         union all select seq, 'media',   … from media_objects   where …     -- setelah M4
       ),
       page as (select * from src order by seq, kind limit p_limit + 1)
       select * from page
 5. if count(rows) <= p_limit:   kirim semua; next_seq := hw;  has_more := false
    else:                        s := seq baris ke-p_limit
                                 kirim semua baris dengan seq <= s   (lihat "batas halaman")
                                 next_seq := s;                has_more := true
 6. Kembalikan header Q4-B + rows. last_seq di header = hw.
```

**Konsistensi snapshot (R-K1).** Di READ COMMITTED, statement 2 melihat semua yang ter-commit sebelum statement 2 dimulai, yang mencakup semua transaksi yang ter-commit sebelum statement 1. Dengan I1, semua baris yang pernah memegang seq ≤ `hw` sudah ter-commit saat `hw` terbaca, sehingga statement 2 melihat state final mereka. Baris yang berubah lagi setelah statement 1 pindah ke seq > `hw` dan muncul pada pull berikutnya; versi lamanya tidak hilang karena klien akan menerima versi yang lebih baru. Satu statement `UNION ALL` memastikan semua tabel dibaca dari **satu** snapshot; batas `seq <= hw` memastikan tidak ada baris dengan seq > `hw` yang membuat cursor melompati seq yang belum terlihat. Pull tetap hanya-baca dan tanpa lock (A4.1 §7.3); kebenarannya tidak bergantung pada volatilitas fungsi.

**Batas halaman (R-K2).** Dengan I2, seq unik sehingga "semua baris dengan seq ≤ s" = tepat `p_limit` baris. Bila I2 pernah dilanggar oleh bug di tabel M1 (keunikannya tidak ditegakkan constraint), aturan ini tetap tidak memotong satu seq di tengah: semua baris ber-seq `s` ikut terkirim, sehingga halaman bisa melebihi `p_limit` hanya sebanyak duplikat. Implementasi: `page` diambil dengan `limit p_limit + 1`, lalu bila baris ke-`p_limit+1` ber-seq `s`, query tambahan dalam **statement yang sama** (CTE kedua `where seq = s`) dipakai. Bentuk SQL final ditentukan M8; syaratnya: satu snapshot, tidak ada baris ber-seq `s` yang tertinggal.

**Lubang seq (R-T7).** Bila tidak ada baris di `(since, hw]` (semua seq di rentang itu sudah ditinggalkan), langkah 5 mengembalikan halaman kosong dengan `next_seq = hw`, `has_more = false`. Setiap panggilan dengan `since < hw` menghasilkan **kemajuan**: minimal satu baris, atau cursor melompat ke `hw`. Halaman kosong dengan `has_more = true` tidak mungkin terjadi. `since = hw` → halaman kosong, `next_seq = hw`, `has_more = false` (tidak ada perubahan; normal).

**Cursor di depan (R-T4).** `since > hw` hanya terjadi bila cursor berasal dari keluarga lain, restore IndexedDB, atau bug. Error `cursor_ahead` (tanpa data). Klien: reset cursor ke 0 untuk keluarga itu dan pull penuh; data lokal yang belum terkirim tetap di outbox.

**Kode hasil pull:** `invalid_argument`, `not_member`, `cursor_ahead`, `client_outdated` (K13, bila protokol dikirim). Keluarga `archived` tetap boleh pull (A4.1 §7.3).

**Klien menerapkan baris:** per baris, abaikan bila `version` (records) ≤ versi server yang sudah dikenal lokal; simpan `next_seq` setelah halaman diterapkan atomik di Dexie. Urutan kedatangan antarhalaman tidak bisa menimpa versi baru dengan versi lama.

### 7.3 Cursor dan watermark

| Unsur | Pemilik | Aturan |
|---|---|---|
| `client_seq` | perangkat | naik monoton per `device_id`; tegas naik dalam satu panggilan; boleh berlubang |
| `devices.applied_client_seq` | server | naik hanya oleh hasil terminal N2 di transaksi yang sama (A4.1 langkah 3.5) |
| `seq` | server | I1–I5 |
| Cursor pull (`next_seq`) | perangkat | dari respons pull; 0 = pull penuh; tidak pernah lebih besar dari `last_seq` server |

### 7.4 Alokasi seq oleh push (M8)

Satu `next_seq(fid, 1)` per mutasi `applied` yang mengubah record, dipanggil **di dalam** subtransaksi mutasi itu setelah semua pemeriksaan lolos, sebelum UPDATE/INSERT `records`. Bila subtransaksi di-rollback (handler §8.4), alokasinya ikut kembali (I4). Hasil `next_seq` ditulis ke `records.seq` dan `applied_mutations.seq`.

---

## 8. Alur push, versioning, idempotensi, dan konflik [M8]

### 8.1 Tabel keputusan lengkap (menggantikan A4.1 §7.2 tabel langkah 3.4) [AMD-4, Q6, Q7]

`row` = hasil `select … from records where (family_id, entity, id) = (…) for update`. "Tidak ada" = baris belum pernah ada. "Tombstone" = baris ada, `data is null`.

| # | Op | Baris | Kondisi | Status | `result_code` | `version` disimpan | Perubahan record / seq / audit |
|---|---|---|---|---|---|---|---|
| 1 | upsert | tidak ada | `base = 0` | applied | — | 1 | INSERT v1 / seq baru / `create` |
| 2 | upsert | tidak ada | `base > 0` | conflict | `not_found` | 0 | tidak |
| 3 | upsert | aktif | `base = version` (isi apa pun, termasuk identik; Q7) | applied | — | v+1 | UPDATE / seq baru / `update` |
| 4 | upsert | aktif | `base ≠ version` (isi apa pun, termasuk identik; Q7) | conflict | `version_mismatch` | v | tidak |
| 5 | upsert | tombstone | apa pun | conflict | `deleted` | v | tidak |
| 6 | delete | tidak ada | apa pun | applied | `noop_already_deleted` | 0 | tidak |
| 7 | delete | aktif | `base = version` | applied | — | v+1 | tombstone / seq baru / `delete` (`before` = data lama) |
| 8 | delete | aktif | `base ≠ version` | conflict | `version_mismatch` | v | tidak |
| 9 | delete | tombstone | apa pun | applied | `noop_already_deleted` | v | tidak |
| 10 | restore | tidak ada | apa pun | conflict | `not_found` | 0 | tidak |
| 11 | restore | aktif | apa pun | conflict | `not_deleted` | v | tidak |
| 12 | restore | tombstone | `base = version` | applied | — | v+1 | aktifkan / seq baru / `restore` |
| 13 | restore | tombstone | `base ≠ version` | conflict | `version_mismatch` | v | tidak |
| 14 | upsert/restore | — | perubahan melanggar `one_active_sleep` | invariant | `sleep_active_exists` | null | rollback savepoint |
| 15 | upsert/restore | — | `validate_record` gagal | rejected | kode validator | null | tidak |
| 16 | upsert/restore | — | pelanggaran CHECK `records_*` | rejected | `record_constraint` | null | rollback savepoint (§8.4) |

Tidak ada kondisi pada tabel ini yang membandingkan `row.data` dengan `p_data` (Q7). Keputusan hanya bergantung pada `op`, keberadaan baris, status tombstone, dan `base_version` vs `version`. Untuk "tidak ada" dan "tombstone", perbedaannya terlihat di respons: `not_found` + `version 0` vs `deleted` / `noop_already_deleted` + `version ≥ 2`.

**Pernyataan Q6 "delete record tidak ada → already_deleted"** dipetakan ke kode A4.1 yang sudah ada, `noop_already_deleted`, dengan `version = 0`. Tidak ada kode `already_deleted` terpisah.

**Bentuk `server` pada conflict** [AMD-4, mengganti A4.1 §7.2.2 baris "record tidak ada sama sekali"]:

| Baris | `server` |
|---|---|
| aktif | `{version, exists: true, deleted: false, data}` |
| tombstone | `{version, exists: true, deleted: true}` |
| tidak ada | `{version: 0, exists: false, deleted: false}` |

Pada retry (D1–D3) `server` dibaca ulang (A4.1 §7.2.2): conflict `not_found` yang kemudian dibuat perangkat lain akan terlihat `exists: true`.

**Tindakan klien per kode:**

| Kode | Tindakan |
|---|---|
| `version_mismatch` | gabung tiga arah (A4.1 §8.1). Bila hasil gabungan sama dengan `server.data` (termasuk kasus isi identik), tidak ada mutasi baru: klien mengadopsi `server.version` dan menandai entri outbox selesai. Selain itu kirim mutasi baru `base = server.version` |
| `deleted` | tawarkan `restore` (mutasi baru `base = server.version`) atau terima penghapusan |
| `not_deleted` | record sudah aktif; gabung seperti `version_mismatch` |
| `not_found` (upsert `base>0`) | record yang klien kira ada tidak pernah ada di server (cursor lama, keluarga lain, data impor). Kirim ulang sebagai create `base = 0` dengan mutasi baru |
| `not_found` (restore) | kirim sebagai upsert `base = 0` dengan mutasi baru |
| `noop_already_deleted` | selesai |
| `sleep_active_exists` | UI penyelesaian sesi tidur |
| kode validator, `record_constraint` | tampilkan; isi tetap di outbox lokal sebagai "ditolak", tidak dibuang |

### 8.2 Alur `push_changes` lengkap

Urutan pemeriksaan, locking, dan transaksi (A4.1 §7.2, dengan tambahan bertanda ★):

```text
Transaksi utama (satu transaksi, READ COMMITTED)
 1. Validasi panggilan — gagal: seluruh panggilan ditolak, tanpa perubahan
    1a ★ bentuk argumen: p_mutations jsonb array; setiap elemen objek dengan
         mutation_id (uuid valid), client_seq (integer > 0, ≤ 2^63-1),
         entity (string), id (string), op in (upsert|delete|restore),
         base_version (integer >= 0), data (objek untuk upsert/restore; tidak ada/null untuk delete),
         entity ∈ 12 nilai, id cocok regex + aturan profile/setting
         → invalid_batch  (tanpa cast error mentah)
    1b ≤ 200 mutasi, ≤ 1 MB                         → too_large
    1c protokol                                     → client_outdated
    1d is_member, family active                     → not_member / family_archived
    1e device milik (family, auth.uid()), belum pensiun → device_retired / unknown_device ★
    1f client_seq naik tegas, mutation_id unik dalam batch → invalid_batch
    1g guard hash: versi server → kanari            → sync_paused
 2. lock_family(p_family_id)                        — advisory xact lock
 3. baca devices.applied_client_seq (setelah lock)
 4. per mutasi, urut:
    4.1 h := mutation_hash_v1(entity, id, op, base_version, data)
    4.2 cari applied_mutations(family_id, mutation_id)
        ada & hash sama (v. baris) → D1–D3: hasil tersimpan, replayed: true
        ada & hash beda            → D4: mutation_id_reused + stored
    4.3 client_seq <= watermark    → N1: seq_reused
    4.4 BEGIN (savepoint)
          a. upsert/restore: validate_record(entity, id, data) → rejected {code, field}
          b. select … for update
          c. tabel §8.1
          d. bila mengubah: s := next_seq(fid,1); UPDATE/INSERT records (version, seq, *_at = now(),
             *_by = auth.uid(), *_device = p_device_id);
             write_audit(fid,'user',op_audit,entity,id,version_baru,before,after,null,p_device_id,mutation_id)
        EXCEPTION
          when unique_violation   → hanya bila (public, records, one_active_sleep): invariant; selain itu RAISE
          when check_violation    → hanya bila (public, records, records_*): rejected record_constraint ★; selain itu RAISE
          when <SQLSTATE validator M5> → rejected {code, field}
        END
    4.5 INSERT applied_mutations (status, version, seq, result_code, result_field,
        device_id, client_seq, payload_hash, payload_hash_version=1, entity, record_id)
    4.6 UPDATE devices set applied_client_seq = client_seq      (I3: tanpa seq)
 5. last_seen_at (≤ 1×/jam, tanpa seq)
 6. COMMIT → respons {results[], last_seq}
 Error lain di mana pun → seluruh transaksi rollback, klien menerima error panggilan
```

- ★1a: tanpa langkah ini, `base_version: "abc"` memicu error cast yang membatalkan batch selamanya (bagian R-T1). `invalid_batch` adalah error panggilan; klien memperlakukannya sebagai bug klien, mengkarantina mutasi yang malformed di outbox (tidak dibuang), dan mengirim sisanya. Validasi bentuk tidak memeriksa isi `data` (itu M5).
- ★1e: `unknown_device` untuk `device_id` yang tidak terdaftar di keluarga itu. A4.1 baris 883 hanya menyebut syarat, tidak kodenya; `device_retired` dipakai A4.1 untuk perangkat pensiun. Lihat AMD-5.
- Langkah 4.5 berada **di luar** savepoint, sehingga baris `applied_mutations` untuk `rejected`/`invariant` tetap ada setelah rollback savepoint.
- ★ `entity` di luar 12 nilai atau `id` yang gagal regex / aturan `profile`/`setting` ditolak di **1a sebagai `invalid_batch`**, untuk semua op. Alasannya: baris `applied_mutations` selalu ditulis untuk hasil terminal, dan CHECK `applied_mutations_entity_valid`/`_record_id_format` akan menolak entity/id yang tidak sah, sehingga mutasi seperti itu tidak dapat menjadi `rejected` tersimpan; tanpa pemeriksaan di 1a, INSERT di 4.5 menjadi error tak terduga yang membuat batch macet. Konsekuensinya, kode validator `unknown_entity` dan `invalid_id` (A4.1 §4.9) tidak pernah tersimpan di `applied_mutations`; `validate_record` tetap memeriksanya sebagai lapis kedua.
- Urutan final per mutasi: 1a (bentuk + entity/id) → 4.1 hash → 4.2 idempotensi → 4.3 watermark → 4.4 (`validate_record` isi → `FOR UPDATE` → tabel §8.1) → 4.5 → 4.6.
- `op_audit` = `create` (baris 1), `update` (baris 3), `delete` (baris 7), `restore` (baris 12).

### 8.3 Idempotensi (A4.1 §7.2.1, tidak berubah)

| Situasi | Hasil |
|---|---|
| Request dikirim ulang (respons hilang setelah COMMIT) | D1: hasil tersimpan + `replayed: true`; tanpa versi/seq/audit/watermark baru |
| Server gagal sebelum COMMIT | tidak ada yang tersimpan; retry = N2 |
| Isi diubah dengan `mutation_id` sama | D4 `mutation_id_reused` + `stored` |
| `client_seq` mundur pada perangkat yang sama | N1 `seq_reused` → registrasi ulang (`device_id` baru), kirim ulang outbox dengan `mutation_id` sama (D3) |
| Mutasi yang di-rejected/conflict | terpakai (D8); penyelesaian = mutasi baru |
| Dasar pengenalan duplikat | hanya `(family_id, mutation_id)` + `payload_hash` **mutasi**. Kesamaan isi dengan `records.data` tidak pernah membuat mutasi baru dianggap duplikat atau noop (Q7) |
| Retensi `applied_mutations` | selama keluarga ada (tanpa DELETE di Phase 1) |

### 8.4 Penanganan pelanggaran CHECK (R-T1, Q8) [AMD-5]

Dua lapis, keduanya wajib:

1. **Paritas M5.** `validate_record` memeriksa **setiap** kondisi `records_*` dengan ekspresi identik sebelum menyentuh `records`: entity, regex id, `profile`/`setting` id, objek JSON, kunci identitas string sama dengan id (R-T5), ukuran `octet_length(data::text) <= 65536`. Fixture M5 memuat satu kasus gagal per constraint dan satu tes yang membandingkan daftar `records_*` di katalog dengan daftar yang diperiksa validator (constraint baru tanpa validator → tes gagal).
2. **Handler M8.** `WHEN check_violation` membaca `GET STACKED DIAGNOSTICS` (`SCHEMA_NAME`, `TABLE_NAME`, `CONSTRAINT_NAME`). Hanya bila `schema = 'public'`, `table = 'records'`, dan `constraint` termasuk daftar tertutup `records_entity_valid`, `records_id_format`, `records_profile_id`, `records_setting_id`, `records_data_identity`, `records_data_size`, `records_tombstone_shape`, `records_version_positive` → rollback savepoint, `rejected`, `result_code = 'record_constraint'`, `result_field = <nama constraint>` (cocok regex `result_field`). Selain itu `RAISE;` (CHECK pada `applied_mutations`, `audit_log`, atau tabel lain tetap error tak terduga). Daftar tertutup, bukan pola `LIKE 'records_%'`, supaya constraint baru tidak otomatis tertelan.

Dengan lapis 1, lapis 2 seharusnya tidak pernah terpicu; bila terpicu, mutasi menjadi terminal (watermark naik), batch tidak macet, dan ketidaksesuaian terlihat di `applied_mutations.result_code`. `records_tombstone_shape` dan `records_version_positive` hanya dapat dilanggar oleh bug M8; tetap dipetakan agar satu bug tidak menghentikan sinkronisasi perangkat, dan ditandai untuk dipantau.

### 8.5 Skenario konflik

| # | Skenario | Jalannya | Hasil akhir | Hilang diam-diam? |
|---|---|---|---|---|
| K1 | A dan B edit record v3 | A → v4; B `base 3` → conflict `version_mismatch` + `server` v4 | B gabung tiga arah, mutasi baru `base 4` | Tidak; bentrok field → `syncConflicts` |
| K1b | A dan B mengirim isi **identik** untuk record v3 | A → v4 (`update`, audit). B `base 3` → `version_mismatch` + `server` v4 (Q7, tanpa pembandingan isi) | Gabungan B = `server.data` → B mengadopsi v4 tanpa mutasi baru | Tidak; tidak ada konflik palsu yang tertinggal |
| K2 | A edit, B hapus; edit tiba dulu | A → v4; B delete `base 3` → `version_mismatch` | B melihat isi terbaru, kirim ulang delete `base 4` atau batal | Tidak |
| K3 | A hapus, B edit; hapus tiba dulu | A → tombstone v4 (`before` di audit); B upsert → `deleted` | B `restore base 4` dengan data B, atau terima | Tidak |
| K4 | A dan B hapus bersamaan | A → tombstone v4; B → `noop_already_deleted` (v4) | Selesai | Tidak |
| K5 | B edit record yang belum pernah sampai ke server (dibuat A, push A gagal/rejected) | B upsert `base 1` → `not_found` v0 | B kirim create `base 0`; bila A kemudian push create → conflict `version_mismatch` (A `base 0` vs v1) → gabung | Tidak |
| K6 | Perangkat offline berbulan-bulan | Pull dari cursor lama (tombstone tidak pernah dihapus, lubang seq dilompati §7.2); push outbox: setiap mutasi diperiksa `base_version` | Konflik terlihat per mutasi | Tidak, selama outbox utuh. Snapshot audit > 12 bulan sudah dipurge; pemulihan dari data lokal |
| K7 | Request sama dikirim berulang | D1–D3 (pembandingan `payload_hash` mutasi yang sama, bukan isi record) | Hasil inti sama dengan pemrosesan pertama, `replayed: true` | Tidak |
| K8 | Error tak terduga di tengah batch | rollback total | retry = N2 | Tidak |
| K9 | Perangkat menerima perubahan dengan urutan berbeda | Pull terurut seq, satu snapshot, batas `hw`; klien abaikan `version` ≤ yang dikenal | State akhir sama | Tidak (R-K1, R-K2, R-T7 tertutup) |
| K10 | Dua sesi tidur aktif dari dua perangkat | yang kedua → `invariant` | UI penyelesaian | Tidak |
| K11 | Mutasi melanggar CHECK yang lolos validator | §8.4 → `rejected record_constraint` | Terminal, terlihat | Tidak; batch tidak macet |
| K12 | Mutasi malformed (tipe salah) | `invalid_batch`, karantina di klien | Sisa outbox lanjut | Tidak |
| K13 | Upgrade PostgreSQL | guard → `sync_paused` | Outbox tertahan sampai migration verifikasi | Tidak |
| K14 | Anggota dikeluarkan / keluarga diarsipkan saat offline | `not_member` / `family_archived` | Data tetap lokal; tidak bisa dikirim | Tidak hilang; tidak tersinkron (batas yang disengaja) |
| K15 | Cursor dari keluarga lain/restore IndexedDB | `cursor_ahead` → pull penuh | Konsisten | Tidak |

---

## 9. Audit dan retensi

### 9.1 Isi audit

| Kebutuhan | Pemenuhan |
|---|---|
| Siapa | `actor` = `auth.uid()` untuk `user` (diisi `write_audit`, tidak bisa dipalsukan pemanggil), null untuk `admin`/`system`; `actor_kind` |
| Sebelum/sesudah | `create`: `before` null, `after` data. `update`: keduanya. `delete`: `before` data, `after` null. `restore`: `before` null, `after` data. Op administratif: kolom non-rahasia saja (A4.1 §9) |
| Device, mutation | parameter eksplisit; wajib untuk op record (§6.3) |
| Version | versi sesudah operasi |
| Seq | tidak disimpan (Q5), lihat §9.3 |
| Atomik | satu transaksi dengan perubahannya |
| Yang tidak diaudit | noop, conflict, rejected, invariant (tercatat di `applied_mutations`) |

### 9.2 Perlindungan terhadap anggota keluarga

| Lapisan | Mekanisme |
|---|---|
| 1 | Tanpa grant apa pun ke `anon`/`authenticated`/`service_role`; tanpa policy; schema `internal` tanpa USAGE |
| 2 | Flag `app.audit_purge` (hanya bermakna bersama lapisan lain) |
| 3 | Trigger baris §6.4 (DELETE selalu ditolak; UPDATE hanya purge sah) |
| 4 | Trigger TRUNCATE §6.5; fungsi trigger di `internal` |
| 5 | `current_user = 'postgres'` di trigger (tambahan, bukan bukti identitas, P0V baris 340) |
| Baca | hanya `list_audit` / `get_deleted_snapshot` (M8), `is_member` |
| INSERT | hanya `write_audit`, dipanggil RPC definer; `actor` diambil dari JWT, bukan argumen |

Anggota tidak dapat menulis, mengubah, menghapus, atau membaca massal audit. Batas yang diterima: `postgres`/`supabase_admin`.

### 9.3 Keterlacakan seq (Q5)

| Jenis audit | Hubungan ke seq |
|---|---|
| Op record (`create`/`update`/`delete`/`restore`) | `audit_log (family_id, mutation_id)` → `applied_mutations (family_id, mutation_id).seq`; juga `version` sama dengan `applied_mutations.version` |
| Op administratif (M6/M7/M10) | **Tidak terlacak ke seq.** `mutation_id` NULL; tabel M1 hanya menyimpan seq **terakhir** baris. Penelusuran memakai `family_id`, `entity`, `record_id`, `at`. Keterbatasan ini diterima (Q5) |
| Seq yang ditinggalkan (baris berubah lagi) | Riwayat seq per record tersedia lewat urutan `audit_log.id` + `applied_mutations` |

### 9.4 Retensi

| Data | Retensi |
|---|---|
| Metadata `audit_log` | selama keluarga ada (keluarga tidak pernah dihapus di Phase 1) |
| `before`/`after` | 12 bulan, lalu dikosongkan M11 |
| Tombstone `records` | selamanya |
| `applied_mutations` | selamanya di Phase 1 (K7 ditunda) |

### 9.5 Kontrak dengan purge M11 [AMD-10]

Kueri batch M11 **wajib** memakai predikat yang sama dengan index dan trigger:

```text
update public.audit_log set before = null, after = null, snapshot_purged_at = now()
 where id in (select id from public.audit_log
               where (before is not null or after is not null)
                 and snapshot_purged_at is null
                 and at < now() - interval '12 months'
               order by id limit p_batch_size for update skip locked)
```

Sketsa P0V baris 752–758 hanya memakai `snapshot_purged_at is null`; dengan trigger §6.4 syarat 5, baris tanpa snapshot (mis. `invite_accept_failed`) akan **menggagalkan seluruh batch**. M11 wajib memakai predikat di atas (dependensi §11). `snapshot_purged_at is null` dipertahankan sebagai pengaman ganda; `id` sebagai urutan memakai `audit_log_purge_idx`.

### 9.6 Pertumbuhan

- `audit_log`: hingga 2 × 64 KB per update; estimasi P0V 10–50 MB/tahun/keluarga untuk pemakaian normal; unggahan awal menambah satu `create` per record. Purge 12 bulan wajib aktif sebelum produksi.
- `applied_mutations`: 6–12 MB/tahun.
- `records`: tumbuh dengan jumlah record + tombstone.
- Dipantau lewat `usage_report` (P0V Risiko B); kuota 500 MB.

---

## 10. RLS dan privilege matrix

| Objek | RLS | Policy | `PUBLIC` | `anon` | `authenticated` | `service_role` |
|---|---|---|---|---|---|---|
| `public.records` | aktif | `records_select_member` FOR SELECT TO authenticated USING `public.is_member(family_id)` | — | — | `SELECT` | — |
| `public.audit_log` | aktif | — | — | — | — | — |
| `public.audit_log_id_seq` | — | — | — | — | — | — |
| `internal.applied_mutations` | aktif | — | — | — | — | — |
| 6 fungsi `internal.*` M3 | — | — | — | — | — | — |

- Per tabel: `owner to postgres`; `revoke all … from public, anon, authenticated, service_role`; `enable row level security`; tanpa `force`. Ini juga menetralkan hak MAINTAIN/REFERENCES/TRIGGER/TRUNCATE dari default ACL `public` (T8).
- `SELECT` langsung `records` melewati versioning/audit? Tidak: hanya baca. Semua tulis wajib lewat `push_changes`; tanpa grant tulis, PostgREST mengembalikan 401/403 untuk INSERT/UPDATE/DELETE.
- Isolasi keluarga: policy `is_member(family_id)`; RPC M8 memeriksa `is_member` dan memakai `p_family_id` di setiap predikat; seq, `mutation_id`, dan audit semuanya berkunci `family_id`.
- `is_member` dipanggil per baris dalam policy (tidak di-inline karena `SECURITY DEFINER`). Diterima untuk akses diagnostik; jalur sinkron memakai pull definer.

---

## 11. Risiko dan status perbaikan

| ID | Tingkat | Temuan | Perbaikan dalam desain ini | Status |
|---|---|---|---|---|
| R-K1 | Kritis | Pull multi-statement melewatkan seq yang COMMIT di tengah | §7.2: `hw` dibaca dulu, satu statement `UNION ALL`, batas `seq <= hw`; I1 | **Tertutup di desain** (diimplementasikan M8, tes S1) |
| R-K2 | Kritis | Seq tidak unik + `limit` memotong seq | `records_family_seq_key` UNIQUE [M3]; I2/I3; batas halaman tidak memotong seq | **Tertutup** (M3 + M6/M8) |
| R-T1 | Tinggi | Pelanggaran CHECK / input malformed membuat batch gagal berulang | §8.4 paritas M5 + handler daftar tertutup; §8.2 1a validasi bentuk + entity/id (`invalid_batch`) | **Tertutup** |
| R-T2 | Tinggi | Record tidak ada tidak terdefinisi | §8.1 baris 2, 6, 10; `not_found`; CHECK shape izinkan `version 0` | **Tertutup** |
| R-T3 | Tinggi | `write_audit` tanpa device/mutation | §6.3 parameter eksplisit, wajib untuk op record | **Tertutup** [M3] |
| R-T4 | Tinggi | Cursor > `last_seq` | §7.2 `cursor_ahead` | **Tertutup** (M8) |
| R-T5 | Tinggi | CHECK bernilai NULL dianggap lolos | §5.1 `records_data_identity` null-safe + objek JSON; §5.3 `result_shape` null-safe; null-safety semua CHECK dianalisis | **Tertutup** [M3] |
| R-T6 | Tinggi | Purge trigger terlalu longgar | §6.4 syarat 1–8 | **Tertutup** [M3]; M11 wajib memakai predikat §9.5 |
| R-T7 | Tinggi | Pagination macet pada lubang seq | §7.2 `next_seq = hw` bila tidak ada baris lagi; tidak ada halaman kosong dengan `has_more = true` | **Tertutup** (M8) |
| R-S1 | Sedang | Teks jsonb ≠ `JSON.stringify` untuk batas 64 KB | margin klien; M5 ekspresi identik | Diterima, dimitigasi |
| R-S2 | Sedang | Pertumbuhan audit | §9.6 | Diterima, dipantau |
| R-S3 | Sedang | `is_member` per baris di SELECT langsung | §10 | Diterima |
| R-S4 | Sedang | Keunikan seq di tabel M1 tidak ditegakkan constraint | I2 + batas halaman defensif §7.2; tes M6/M8 | Diterima, dimitigasi |
| R-S5 | Sedang | `next_seq` M1 tidak memeriksa `lock_family` | I1 ditegakkan lewat review + tes RPC | Diterima |
| R-R1 | Rendah | Anggota dapat mendahului `mutation_id` milik perangkat lain | D4 terlihat dan dapat dipulihkan | Diterima |
| R-R2 | Rendah | Lubang `audit_log.id` dari rollback | bukan indikasi manipulasi | Didokumentasikan |
| R-R3 | Rendah | `setting` vs `settings` | dipisahkan pasangan `(op, entity)` | Didokumentasikan |

**Deadlock.** Urutan lock push: advisory `lock_family` → `records` row `FOR UPDATE` → `families` `FOR NO KEY UPDATE` (`next_seq`) → INSERT `audit_log`/`applied_mutations` (FK `FOR KEY SHARE` pada `families`, kompatibel). `UPDATE devices` (watermark) di bawah lock yang sama. Semua penulis satu keluarga terserialisasi oleh advisory lock, jadi tidak ada siklus. Pull hanya-baca dan tidak mengambil lock. Purge M11 hanya UPDATE baris audit lama dengan `skip locked`.

**Offline berbulan-bulan.** Tidak ada data server yang kedaluwarsa kecuali snapshot audit (12 bulan): tombstone, `applied_mutations`, watermark tetap. Pull melompati lubang seq dalam O(perubahan). Push menghasilkan banyak conflict yang diselesaikan klien.

---

## 12. Matriks pengujian

### 12.1 Verifikasi katalog M3 (SELECT-only)

| # | Pemeriksaan | Diharapkan |
|---|---|---|
| V1 | 3 tabel, lokasi, pemilik, RLS aktif, tanpa FORCE | §1.1 |
| V2 | Kolom (jumlah: records 15, audit_log 15, applied_mutations 14), tipe, null, default, identity | §4 |
| V3 | Constraint per nama + `pg_get_constraintdef` + `convalidated` + non-deferrable; FK `confdeltype = 'a'` | §5 |
| V4 | Index: `records_family_seq_key` unique, `one_active_sleep` unique partial, 3 index audit + predikat | §5 |
| V5 | ACL tabel + sequence | §10 |
| V6 | Policy | M1 (5) + `records_select_member` |
| V7 | Fungsi: 6 baru, pemilik, `prosecdef = false`, `provolatile` (`mutation_hash_v1` = `s`, `hash_v1_verified_server_versions` = `i`), `proconfig` search_path, ACL | §6 |
| V8 | Trigger: nama, tabel, timing, event, level | 3 trigger |
| V9 | `hash_v1_verified_server_versions()` = `{170012}` bertipe `integer[]` | §6.2 |
| V10 | Sidik jari A3/M1/M2 tidak berubah (kecuali trigger RI internal baru di `families` akibat 3 FK baru) | |
| V11 | Riwayat migration 4 baris; hash statements = hash disetujui | README §3 |
| V12 | Advisors security/performance: tidak ada temuan baru selain yang sudah diterima | README §5 |

### 12.2 Uji perilaku M3 (skema saja, rollback)

| Kelompok | Kasus |
|---|---|
| Akses | anggota `SELECT records` hanya keluarganya; non-anggota 0 baris; INSERT/UPDATE/DELETE/TRUNCATE `records` ditolak; semua operasi `audit_log` ditolak; `applied_mutations` dan fungsi `internal` tidak terjangkau; `anon`/`service_role` ditolak; `nextval` sequence audit ditolak |
| `records` CHECK | satu kasus gagal per constraint §5.1; **R-T5:** `data` tanpa `id`, `id` JSON null, `id` angka, `data` array `["id"]`, `data` skalar, setting tanpa `key` → semua ditolak `records_data_identity`; data 65 536 byte teks diterima, 65 537 ditolak `records_data_size`; tombstone dengan data / aktif tanpa data ditolak |
| `records` index | seq ganda dalam satu keluarga ditolak `records_family_seq_key`, seq sama di keluarga lain diterima; dua sleep aktif ditolak `one_active_sleep`; sleep aktif + tombstone sleep tanpa `endAt` diterima |
| `audit_log` | setiap pasangan `(op, entity)` sah diterima (28 op); op sah dengan entity salah ditolak; `id` eksplisit ditolak; note 201 ditolak |
| Trigger audit (R-T6) | DELETE ditolak (juga `postgres`); TRUNCATE ditolak; UPDATE tanpa flag ditolak; dengan flag: baris < 12 bulan ditolak; baris ≥ 12 bulan tanpa snapshot ditolak; hanya `before` dikosongkan ditolak; `snapshot_purged_at` tetap null ditolak; kolom metadata diubah (satu kasus per kolom, termasuk null→nilai pada kolom nullable) ditolak; purge sah diterima; purge kedua ditolak. Baris "≥ 12 bulan" dibuat dengan INSERT `at` eksplisit oleh `postgres` di transaksi rollback |
| `applied_mutations` | setiap bentuk sah §5.3 diterima (termasuk `version 0` untuk `not_found`, `noop_already_deleted`); setiap kombinasi tidak sah ditolak, **termasuk** kasus NULL (status 2 `result_code` null, status 1 `version` null, status 4 kode null); status 1 dengan `result_code = 'noop_identical'` ditolak (kode dihapus, Q7); FK family tidak ada ditolak; device_id acak diterima (tanpa FK); UPDATE ditolak trigger |
| `write_audit` | actor dari JWT simulasi; `actor_kind='user'` tanpa JWT ditolak; op record tanpa `device_id`/`mutation_id`/`version` ditolak; op administratif dengan NULL diterima |
| `mutation_hash_v1` | deterministik; urutan kunci/spasi tidak berpengaruh; `1` vs `1.0` berbeda (`jsonb::text`); `data` SQL NULL = JSON null; panjang 32 |

Tidak diuji di M3: push/pull/konflik/idempotensi/guard (M8), validator (M5).

### 12.3 Skenario wajib M5/M8/M11

| # | Skenario | Diharapkan |
|---|---|---|
| S1 | Dua sesi: push COMMIT di antara statement 1 dan 2 pull | Tidak ada seq terlewat; `next_seq <= hw` |
| S2 | Halaman `limit` tepat di batas; dan duplikat seq buatan di tabel M1 | Tidak ada baris tertinggal |
| S3 | Rentang `(since, hw]` hanya lubang | Halaman kosong, `next_seq = hw`, `has_more = false` |
| S4 | `since > last_seq`; `since < 0`; `limit` 0/501 | `cursor_ahead`; `invalid_argument` |
| S5 | §8.1 baris 1–16, termasuk retry setiap baris (D1); baris 3 dan 4 masing-masing dengan isi identik | Sesuai tabel; baris 3 identik → v+1 + audit `update`; baris 4 identik → `version_mismatch`; retry menghasilkan hasil inti yang sama |
| S6 | §8.5 K1–K15 | Sesuai |
| S7 | Paritas validator ↔ katalog `records_*` | Setiap constraint punya kasus validator |
| S8 | Mutasi yang lolos validator tetapi melanggar CHECK (validator dinonaktifkan di tes) | `rejected record_constraint`, batch lanjut |
| S9 | Mutasi malformed (tipe `base_version`, uuid salah) | `invalid_batch`, tanpa perubahan |
| S10 | Mutasi (termasuk delete) dengan entity tidak dikenal atau id gagal regex | `invalid_batch`, tanpa perubahan, bukan error tak terduga |
| S11 | Purge M11 pada campuran baris dengan/tanpa snapshot | Hanya baris bersnapshot dipurge; batch tidak gagal |
| S12 | Push memperbarui watermark/last_seen | `devices.seq` tidak berubah |
| S13 | A4.1 §15 butir 5–7, 14, 20–33 | tetap berlaku |

---

## 13. Konflik desain dan asumsi yang tersisa

Tidak ada kontradiksi yang belum diputuskan. Q7 sudah final (revisi 3) dan tidak lagi tercantum di sini. Yang tersisa adalah **interpretasi** yang saya nyatakan terbuka agar bisa dikoreksi; tidak satu pun menjadi blocker bila interpretasinya diterima.

| # | Hal | Interpretasi yang dipakai | Dampak bila owner berpendapat lain |
|---|---|---|---|
| 1 | Entity untuk `owner_recovery` | `owner_transfer` (A4.1 tidak memasangkan op–entity) | Pasangan di `audit_log_op_entity_valid` berubah (mis. ke `family`) |
| 2 | Kode baru di luar daftar A4.1 | `not_found` (Q6), `record_constraint` (Q8), `cursor_ahead` (Q11), `invalid_argument`, `unknown_device` | Nama kode berubah; hanya `not_found` yang masuk CHECK M3 |
| 3 | `devices` watermark/`last_seen_at` tanpa seq (I3) | Tidak disinkronkan; perangkat lain melihat nilai pada perubahan seq berikutnya | Bila harus sinkron: setiap push mengalokasikan seq untuk baris perangkat (lebih banyak baris pull) |
| 4 | CHECK tambahan di luar A4.1 | **Tidak ada** yang ditambahkan selain yang diputuskan (Q9 UNIQUE seq, Q12 ukuran, Q13 pasangan op–entity, R-T5 null-safety). Tidak ada `seq >= 1` atau batas panjang `audit_log.record_id` (pola M2) | — |
| 5 | Batas `octet_length` dengan `jsonb::text` vs `JSON.stringify` | Margin klien 60 000 byte | Angka margin |
| 6 | A4.1 §4.5 baris 551 menyebut `last_seen_at` diperbarui push **dan pull**, tetapi signature `pull_changes` (§7.3) tidak membawa `device_id` dan pull dinyatakan hanya-baca | Pull tidak memperbarui `last_seen_at`; hanya push | Bila pull harus memperbaruinya, signature pull bertambah `p_device_id` dan pull menjadi penulis (tanpa seq, I3). Tidak memengaruhi M3 |

---

## 14. Dependensi dan amendemen

### 14.1 Amendemen A4.1 yang diperlukan sebelum SQL M3

Owner menetapkan bahwa AMD-8 memerlukan amendemen formal A4.1 sebelum SQL. Amendemen lain di bawah juga mengubah **teks** A4.1 revisi 8; agar A4.1 tetap satu-satunya spesifikasi, semuanya diusulkan masuk **satu** revisi A4.1 (revisi 9). Kolom "Blok SQL M3" menunjukkan apakah SQL M3 bergantung padanya.

| # | Bagian A4.1 | Perubahan | Blok SQL M3 |
|---|---|---|---|
| AMD-1 | §4.9 dictionary `family_id` | tandai FK → `families(id)`; `device_id` tanpa FK (Q1) | Ya |
| AMD-2 | K19 baris 1353 | FK identitas pengguna hanya pada kolom yang ditandai dictionary; `records.*_by` tanpa FK (Q2) | Tidak (memperjelas) |
| AMD-3 | §9 baris 1227 | signature `write_audit` dengan `p_device_id`, `p_mutation_id`, aturan wajib (Q4) | Ya |
| AMD-4 | §4.9 tabel CHECK per status; §7.2 tabel keputusan; §7.2.2 bentuk `server` | `not_found`, `version >= 0`, baris tidak ada, `exists` (Q6) | Ya |
| AMD-5 | §7.2 langkah 1, 3.4; §4.9 daftar kode validator | handler `check_violation` daftar tertutup, `record_constraint`, validasi bentuk + entity/id sebagai `invalid_batch`, `unknown_device` (Q8, R-T1) | Tidak (M8) |
| AMD-6 | §4.7 baris 622; §7.1 | `records_family_seq_key` UNIQUE; invarian I1–I5 (Q9) | Ya |
| AMD-7 | §7.3 | high-water mark, satu statement, `cursor_ahead`, lubang seq, batas halaman, `invalid_argument` (Q10, Q11, R-T7) | Tidak (M8) |
| AMD-8 | §4.7 baris 612 | `octet_length(data::text) <= 65536` menggantikan `pg_column_size(data) <= 65536`; identitas null-safe (Q12, R-T5) | **Ya — ditetapkan owner** |
| AMD-9 | §4.8 | CHECK pasangan `(op, entity)` (Q13) | Ya |
| AMD-10 | §4.8 baris 660; P0V C.3 sketsa | predikat index purge; predikat kueri purge M11 (Q14) | Ya (index) |
| AMD-11 | §4.9 baris 719, §7.2.2 | hapus rujukan "penghapusan keluarga"; arsip saja (Q15) | Tidak |
| AMD-12 | §7.2.3; §4.8 append-only | `mutation_hash_v1` `STABLE`; tipe `integer[]`; syarat trigger purge §6.4 (Q16, R-T6) | Ya |
| AMD-13 | §4.9 tabel CHECK per status (baris "applied, tanpa perubahan"); §7.2 tabel langkah 3.4 baris 3 dan butir "applied tanpa perubahan"; §7.2.2 tabel respons; rujukan RF-B §5 | hapus `noop_identical` dan pembandingan isi; upsert `base ≠ version` selalu `version_mismatch`; `noop_already_deleted` satu-satunya noop (Q7 final) | Ya (`applied_mutations_result_shape`) |

### 14.2 Dependensi M3 terhadap objek yang sudah ada

| Kebutuhan | Tersedia | Bukti |
|---|---|---|
| `public.families(id)` | M1 baris 31–54 | — |
| `public.is_member(uuid)` | M1 baris 217–231 | — |
| `internal` tanpa USAGE | A3 baris 93–95 | — |
| Default EXECUTE dicabut | A3 baris 45 | — |
| `auth.uid()` | Supabase Auth | — |
| PG 17.12 | `server_version_num = 170012` | KAT |
| Objek M3 belum ada | `records`, `audit_log`, `applied_mutations` tidak ditemukan | KAT |

M3 **tidak** memakai `lock_family`/`next_seq` (dipakai M6/M8), dan tidak menyentuh tabel M1/M2.

### 14.3 Yang bergantung pada M3

| Migration | Kebutuhan dari M3 | Syarat tambahan dari dokumen ini |
|---|---|---|
| Vektor emas (tahap 2–4) | `mutation_hash_v1` | data contoh per entity dari fixture klien |
| M4 `media_objects` | tidak ada (skema). Op media sudah ada di CHECK audit | `media_objects.seq` mengikuti I1–I2 dan ikut pull |
| M5 | nama dan ekspresi CHECK `records_*` | paritas §8.4 + tes katalog |
| M6 | `write_audit` (11 parameter) | I1–I3 untuk `family_members`, `devices`, `owner_transfers`, `family_settings`; pasangan `(op, entity)` |
| M8 | semua objek M3 | §7.2, §8.1–§8.4; S1–S12 |
| M11 | trigger §6.4, `audit_log_purge_idx` | predikat §9.5 |

---

## 15. Bukti katalog read-only (staging, 6 Des 2026)

Hanya `SELECT` ke `pg_catalog`; tidak ada perubahan.

| Pemeriksaan | Hasil |
|---|---|
| `server_version_num` | `170012` |
| `jsonb_build_object("any")`, `jsonb_build_object()` | `provolatile = s` |
| `convert_to(text,name)` | `s` |
| `sha256(bytea)` | `i` |
| `jsonb_out(jsonb)` (cast `jsonb → text` lewat I/O; tidak ada entri `pg_cast`) | `i` |
| `octet_length(text)`, `jsonb_typeof`, `jsonb_exists` (`?`), `jsonb_object_field(_text)` (`->`, `->>`) | `i` |
| Index seq tabel M1 | `devices_family_id_seq_idx`, `family_members_family_id_seq_idx`, `owner_transfers_family_id_seq_idx` — semua **non-unique**; `family_settings` PK `(family_id)` |
| Objek bernama `records`/`audit_log`/`applied_mutations` | tidak ada |

Kesimpulan: `mutation_hash_v1` harus `STABLE`; semua fungsi dalam ekspresi CHECK `records` `IMMUTABLE` (syarat CHECK deterministik terpenuhi).

---

## 16. Audit mandiri dokumen

| Pemeriksaan | Hasil |
|---|---|
| Setiap kolom di §4 punya baris constraint/keterangan di §5 dan tercakup syarat trigger §6.4 (audit_log: 15 kolom = 12 + 3) | OK |
| Nama constraint dipakai konsisten di §5, §8.4, §12 (`records_family_seq_key`, `records_data_identity`, `records_data_size`, `applied_mutations_result_shape`, `one_active_sleep`) | OK |
| Kode hasil: `result_shape` §5.3 memuat semua kode status 1/2/4 di §8.1; status 3 bebas (kode validator + `record_constraint`) | OK |
| Tabel §8.1 vs CHECK: `version 0` hanya untuk `not_found` dan `noop_already_deleted` → diizinkan `version >= 0` di cabang status 1 noop dan 2 | OK |
| Q1–Q16 masing-masing muncul di §3 dan bagian penerapannya | OK |
| Revisi 3 (Q7): tidak ada jalur di §5.3, §8.1–§8.5, §12 yang menghasilkan atau mengharapkan `noop_identical`; satu-satunya noop = `noop_already_deleted`; tidak ada pembandingan `data` mutasi vs `data` tersimpan | OK |
| R-K1–R-T7 masing-masing punya mekanisme konkret di §5–§9 dan status di §11 | OK |
| Tidak ada fitur M5/M6/M8/M11 yang diklaim diimplementasikan M3; §12.2 hanya menguji skema | OK |
| Urutan lock dan transaksi push/pull tertulis (§8.2, §7.2, §11 deadlock) | OK |
| Semua penyimpangan dari teks A4.1 berlabel AMD dan terdaftar di §14.1 | OK |
| Tidak ada SQL migration, tidak ada perubahan database, aplikasi, A4.1/A3/M1/M2 | OK |
