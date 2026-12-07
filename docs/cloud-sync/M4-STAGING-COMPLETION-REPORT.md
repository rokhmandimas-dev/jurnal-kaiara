# M4 Staging Completion Record

Date: 2026-12-07 (repository synchronization of an already-applied migration)
Project: `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`)
Database: PostgreSQL 17.12 (`server_version_num=170012`)
Environment: staging only. Production was not accessed or changed.

This record was written during repository synchronization. No SQL was executed and Supabase was not accessed while it was written. Staging results below are the results **reported by the owner**. Items without such a report are marked "not verified".

## Migration record

- Server migration version: `20261207033931`
- Name: `media_metadata`
- Repository file: `supabase/migrations/20261207033931_media_metadata.sql`
- File SHA-256 (owner-supplied file, and repository copy after byte-for-byte copy): `7468ed0d9e649ddd94fd2081ae26346f1622102a535de2f54c195556505191c9`
- File size: 3349 bytes. The file was copied unchanged (`cmp` identical) and was not executed again.
- Server-recorded SQL (`supabase_migrations.schema_migrations.statements`) compared with the file: **not verified** (no result available in the repository).
- Migration history after M4 (`list_migrations`), expected 5 entries, A3, M1, M2, M3, M4: **not verified** here.

Scope of the migration: `public.media_objects` table, two secondary indexes, owner, `REVOKE`, RLS, one SELECT policy, and `GRANT SELECT` to `authenticated`. It creates no Storage bucket, Storage policy, RPC, trigger, sequence, or cleanup object. Those belong to M9/M10 (A4.1 §11).

## Staging verification (owner-reported)

- `public.media_objects`: 24 columns.
- 15 constraints present and validated.
- 4 indexes.
- RLS enabled.
- Policy: `SELECT` for authenticated family members (`media_objects_select_member`, `public.is_member(family_id)`).
- `authenticated` has `SELECT` only; no write privileges.
- No test data remains.
- 12 negative constraint tests and the foreign key test passed.

Not reported, therefore **not verified**: owner of the table, `anon`/`service_role` privileges per role, `FORCE RLS` state, M1/M2/M3 fingerprints before/after, Security/Performance Advisor results, the transaction ID and postcheck of the tests, and the SQL text of the 12 negative tests (no M4 verification or test file exists in the repository). No claim is made that any other test set (for example a V0–V18 series) was run.

## Consistency with A4.1 revision 9 (static review of the SQL file)

### §4.10 `public.media_objects`

| A4.1 §4.10 | M4 SQL | Result |
|---|---|---|
| 24 columns, names and types (`family_id` … `seq`) | Same 24 columns and types; `upload_gen` `integer` (= `int`) | Consistent |
| PK `(family_id, media_id)`, FK `family_id` → `families` | `media_objects_pkey`, `media_objects_family_id_fkey` (NO ACTION, as in M1) | Consistent |
| `media_id`: regex same as T2 (`^[A-Za-z0-9_-]{1,64}$`) | `media_objects_media_id_check` | Consistent |
| `kind in ('image','video')` | `media_objects_kind_check` | Consistent |
| `mime ~* '^(image\|video)/[a-z0-9.+-]+$'`, `<= 100` | `media_objects_mime_check` | Consistent |
| `name` `char_length <= 255` **[K8]** | `media_objects_name_check` | Consistent |
| `size >= 0` **[K8]** | `media_objects_size_check` | Consistent |
| `sha256 ~ '^[0-9a-f]{64}$'` | `media_objects_sha256_check` | Consistent |
| `upload_state in ('pending','uploaded','not_uploadable')` | `media_objects_upload_state_check`, default `'pending'` | Consistent |
| `not_uploadable_reason in ('too_large','empty','unsupported')`, filled if and only if `not_uploadable` | `media_objects_not_uploadable_reason_check` + `media_objects_not_uploadable_consistency_check` | Consistent |
| `upload_gen` `1`, `>= 1` | default `1`, `media_objects_upload_gen_check` | Consistent |
| `storage_path = family_id \|\| '/' \|\| media_id \|\| '/' \|\| upload_gen`, UNIQUE | `media_objects_storage_path_check`, `media_objects_storage_path_key` | Consistent |
| `version >= 1` | default `1`, `media_objects_version_check` | Consistent |
| Index `(family_id, seq)` | `media_objects_family_seq_idx` (non-unique) | Consistent |
| Retention index `(family_id, uploaded_at) where upload_state = 'uploaded' and cloud_deleted_at is null` | `media_objects_retention_idx` | Consistent |
| RLS `SELECT using (public.is_member(family_id))`; `GRANT SELECT` to `authenticated` | `media_objects_select_member`; `grant select … to authenticated` | Consistent |

The 15 named constraints in the file (PK, FK, 12 CHECK, 1 UNIQUE) and the 4 indexes (PK, `storage_path` UNIQUE, `family_seq`, `retention`) match the owner-reported counts.

### §3.2 template / G1, §5

- Step (1) `revoke all … from public, anon, authenticated, service_role`: present.
- Step (2) `enable row level security`: present, explicit.
- Steps (3)–(4) apply because §5 lists `media_objects` as "baca langsung": `GRANT SELECT` and member policy present; no write grant, no `anon` grant, no `service_role` grant.
- Owner `postgres`: explicit `alter table … owner to postgres`.
- No identity column or sequence, so step (6) does not apply.

### K8

`name ≤ 255` and `size ≥ 0` are enforced, matching the decision. The second half of K8 ("0-byte media is marked `not_uploadable('empty')`") is **not** a table CHECK; A4.1 does not require one. It is to be enforced by the media RPCs (M9) and is **not verified** yet.

### Observations (no change made, no deviation from A4.1 found)

1. `registered_by` and `registered_device` are `NOT NULL`. A4.1 §4.10 does not state their nullability explicitly (the Null column is blank; the note says "Diisi server"). `NOT NULL` is an implementation interpretation based on "Diisi server", not an explicit A4.1 requirement. A4.1 is not changed.
2. `registered_by`/`uploaded_by`/`cloud_deleted_by`, the `*_device` columns, `cleanup_batch_id`, and `cleanup_lock` have no foreign keys. A4.1 does not specify any; `cleanup_batches` does not exist yet (§4.11).
3. `seq` has no UNIQUE constraint and no default, unlike `records_family_seq_key`. This matches §4.10 (non-unique index) and §7.1 I2, where uniqueness for non-`records` tables is guaranteed by the RPCs and the page boundary rule. I2 lists the M1 tables by name, not `media_objects`; enforcement for `media_objects` will depend on the M9 media RPCs.

## Golden vectors and A4.1 ordering deviation

A4.1 §7.2.3 rule 8 (stage 3: "sebelum M4"; stage 4: "Lulus sebelum M4"), §11 A4.2, K18, and §15 item 31(a) ("File vektor emas ada di Git **sebelum** M4 diterapkan (riwayat commit)") require the golden vector file to be committed to Git and re-verified before M4.

Facts:

- Golden vector set: 32 vectors (G001–G032), digest `0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f`.
- Stage 2 (owner-reported): 32/32 `_v1 = oracle`, `pass = true`.
- Stage 3: `supabase/verification/20261206154842_mutation_hash_v1_golden.sql`, SHA-256 `98f83c0abf237da2dac02d9d8a549f6c8b321041425ba7f6addcc1bc8ca0b257`, N = 32, static checks passed.
- Stage 4 (owner-reported) was run on staging **before** M4 was applied, with the file `20261206154842_mutation_hash_v1_golden.sql`, SHA-256 `98f83c0abf237da2dac02d9d8a549f6c8b321041425ba7f6addcc1bc8ca0b257` (owner-confirmed): 32/32 match, 0 mismatch, V1–V10 PASS, V6b PASS, digest `0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f`.
- The golden vector file was **not** in Git when M4 was applied. At the time of this record it is still uncommitted.

Assessment: this is a **deviation in Git ordering**, not a failure of the stage 4 test. The database-side ordering (stage 4 passed before M4) holds. Item 31(a) cannot be satisfied by the commit history: any commit of the golden file will be later than the application of M4. This record does not change dates, history, or claims to make the order appear compliant.

The exact time of the stage 4 run is not known precisely and is not recorded here.

## Repository checks (2026-12-07)

- `npm run typecheck`: passed.
- `npm test` (vitest): 19 files, 183 tests passed.
- Secret scan of the M4 file (`supabase/README.md` §2 pattern): no findings.
- Scan of the M4 file for `DROP`/`TRUNCATE`/`DELETE`/`ALTER ROLE`: no findings.
- `supabase/README.md`: describes the procedure only and contains no migration index; no update required.
- Migration files A3, M1, M2, M3 unchanged.
