# M3 Staging Completion Record

Date: 2026-12-06 (migration and structural verification); 2026-12-07 (staging behavior test)
Project: `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`)
Database: PostgreSQL 17.12.0.002 (`server_version_num=170012`)
Environment: staging only. Production was not accessed or changed.

## Migration record

- Server migration version: `20261206154842`
- Name: `sync_storage`
- Server-recorded SQL SHA-256: `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e`
- Local migration file SHA-256: `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e`
- Migration statements: 1
- Apply result: success

## Verification evidence

- M3 tables present: `public.records`, `public.audit_log`, `internal.applied_mutations`.
- All three tables owned by `postgres`, RLS enabled, FORCE RLS disabled.
- All three tables empty after migration.
- M3 constraints: 28 present, validated, non-deferrable; FK actions NO ACTION.
- M3 indexes: 9 present, all valid.
- Client table privileges: only `authenticated SELECT` on `public.records`; no client write privileges; no client privileges on audit_log/applied_mutations.
- M3 policies: only `records_select_member`; no policies on audit_log/applied_mutations (deny-by-default design).
- M3 triggers: 3 present and enabled.
- M3 functions: all owned by postgres, SECURITY INVOKER, empty search_path, execute ACL limited to postgres.
- `internal.write_audit`: 11 arguments, no defaults.
- Realtime publication: no tables in publication.
- Internal schema ACL: only postgres CREATE/USAGE.
- Internal schema privilege scan for API roles: no findings.
- Column ACL scan: no findings.
- API role effective table privilege scan: no unexpected findings.
- API role sequence privilege scan: no findings.
- SECURITY DEFINER allowlist: exactly `public.is_member(uuid)` and `public.is_owner(uuid)`, authenticated only, explicit grant, not PUBLIC. These are pre-existing M1 functions and are required by existing RLS policies; not changed.
- Hash contract: verified_versions `170012`, hash length 32, oracle match true, delete NULL handling true, key order independent true, 1 vs 1.0 differs true.
- M1 fingerprint before/after: `c4af270ff294c1a6aaf6723f7ab55cb1` (119 parts) — unchanged.
- M2 fingerprint before/after: `6456d1450126d6db064b0aee947d1cab` (54 parts) — unchanged.
- Migration history: A3, M1, M2, M3; all recorded with one statement each. A3/M1/M2 hashes match the documented values. M3 hash matches the file.

## Staging behavior test (2026-12-07)

The M3 schema behavior test was run directly on staging (`qndvbiwooqaqbsfixrqi`, PostgreSQL 17.12, `server_version_num` 170012) against migration `20261206154842_sync_storage`. Results below are the actual results reported by the owner.

- Test file submitted for the run: `supabase/tests/staging/20261206154842_sync_storage_behavior.sql`, SHA-256 at the time `4c06f3ebc66951bb140ea3728d8d91c2125a84edd19b799406b68a7cea3f8e3c`. Afterwards only its header comments were updated (status, results, "VERSI MIGRATION FINAL"); the executed SQL is unchanged. Current SHA-256: `972b497e0b13dc834fba1d73ff2073783cc356f45c013a5c473343a9b5f74ee4`.
- Postcheck file: `supabase/tests/staging/20261206154842_sync_storage_postcheck.sql`, SHA-256 at the time `ab2195a19a0ec2178de865659df1bea0e3b9e0c56ecc41b6afabd490b8660908`. Afterwards only its header comments were updated (`:'xid'` psql substitution note, "VERSI MIGRATION FINAL", results). Current SHA-256: `397a843cd7415f7e9624ea879fae748876a3d5521b8341d2443ac9551687a332`.
- Transaction xid: **1316**.
- Result: **207 PASS, 0 FAIL**. This matches the earlier local PostgreSQL 16 run.
- Postcheck: `xact_status = aborted`. records 0, audit_log 0, applied_mutations 0, families 0, family_members 0, owner_transfers 0, devices 0, family_settings 0, family_invitations 0, test_users 0, auth_users_total 0. `app.audit_purge` NULL. No test data remains.
- Sequence `public.audit_log_id_seq` ended at `last_value` 98, `is_called` true. This is the expected non-transactional sequence advance in PostgreSQL. The audit rows themselves were rolled back.
- Migration history unchanged, 4 entries: `20261206091344` security_baseline, `20261206122403` family_core, `20261206131020` family_invitations, `20261206154842` sync_storage.

Scope: access and RLS, constraints, unique indexes, audit append-only and purge trigger, `write_audit`, hash contract, and schema-level seq behavior. **Not covered:** RPCs of M5/M8/M11 (`validate_record`, `push_changes`, `pull_changes`, `get_deleted_snapshot`, `list_audit`, scheduled purge). They do not exist yet and have not passed any test. Hash v1 golden vectors are not created yet (separate approval).

## Advisor findings

- Security Advisor reports two `authenticated_security_definer_function_executable` warnings for the pre-existing `public.is_member(uuid)` and `public.is_owner(uuid)`. Both functions are `STABLE SECURITY DEFINER`, use `search_path=''`, derive identity from `auth.uid()`, and are explicitly executable only by `authenticated`. Their behavior is intentionally used by M1 RLS policies. No privilege change was made because removing execution would break the policy design. This remains a reviewed/accepted warning, not a newly introduced M3 issue.
- `rls_enabled_no_policy` findings for `public.audit_log` and `internal.applied_mutations` are intentional deny-by-default behavior. Other internal tables already had the same pattern.
- Performance Advisor reports two unindexed foreign keys on the existing M1 `public.families` table (`created_by`, `replaced_by`) and unused indexes in an otherwise empty staging database. These are not M3 failures and were not changed.

## A4.1 revision 9 hash (two states, no design change)

- `8bbb811f2e67f965c2ea371649f0a96b9562311b2c62100508effca498417e4c` is A4.1 revision 9 **before finalization**. This copy was used for this staging verification, and it is the revision 9 hash recorded in `PHASE-1-REVISION-9-CROSSCHECK.md` §1.
- `871839d6a19526d1a9248757828d2942c6793c9cfa52336af09d425a24ad63fa` is A4.1 revision 9 **final** (after the owner's finalization, §14.11), the file in the repository, and the reference value in `M3-SQL-DRAFT-REPORT.md` §0. It was not stale.
- A full content comparison of the two files shows differences only in status, metadata, and notes: header status and finalization row, repository basis and migration list, the final M2 name in §11, the `owner_recovery` → `owner_transfer` status (interpretation → owner decision; CHECK content unchanged), the P0V C.3 obsolescence note, and §14.11. **The database design did not change.** No table, column, constraint, index, function, trigger, privilege, RLS, policy, hash contract, or verification procedure differs.
- **The applied M3 SQL (`27c98677…`) is consistent with both versions.**
- Documentation correction note (2026-12-06, after commit `270008f`): `871839d6…` above refers to A4.1 revision 9 final **before the fixture-source correction** and remains recorded as a historical hash. The correction only replaced one reference in §7.2.3 rule 6, from "fixture `validation.ts`" to the official fixture `tests/fixtures/record-fixtures.ts`, tested to pass the active validator `src/lib/validation.ts` through `tests/unit/record-fixtures.test.ts`. The M3 contract, the migration SQL (`27c98677…`), and the staging verification results did not change. A4.1 SHA-256 after the correction: `95dd56abad6c1cafae423ba5d08a7c6f3c43c6cc37fb9c5c72bbed473fb3fdd7`.

## Not completed / boundary

- Repository integration was done locally afterwards (not committed): migration `supabase/migrations/20261206154842_sync_storage.sql`, verification `supabase/verification/20261206154842_sync_storage.sql`, and the behavior/postcheck tests renamed to prefix `20261206154842`.
- Staging behavior test: run on 2026-12-07, 207 PASS / 0 FAIL (see "Staging behavior test" above). Its scope is M3 schema behavior only; RPCs of M5/M8/M11 do not exist yet and are not tested.
- No vektor emas hash was created; that remains a separate approval item per the design.
- No commit or push was made.
- No production project was accessed or modified.

- Updated verification SQL SHA-256: `2edf21eb5c6e0d4efafd3380c064f95290525eec757cd97bb793edf27a7a8762` (header now records server version and V17 baseline).

## Files

- `supabase/migrations/20261206154842_sync_storage.sql` — exact migration bytes applied to staging (SHA-256 `27c986770d2fc6b069ec50da50cec9f45f86d1e87d79385366ec264f58e6675e`).
- `supabase/verification/20261206154842_sync_storage.sql` — read-only verification file with server-assigned version in its header (SHA-256 `2edf21eb5c6e0d4efafd3380c064f95290525eec757cd97bb793edf27a7a8762`; delivered in the package as `20261206154842_sync_storage_verification.sql`).

## Addendum 2026-12-07: golden vectors (A4.2 stages 2–4)

This addendum does not change the statements above; they describe the state at the time they were written.

- Golden vectors were created afterwards: `supabase/verification/20261206154842_mutation_hash_v1_golden.sql`, SHA-256 `98f83c0abf237da2dac02d9d8a549f6c8b321041425ba7f6addcc1bc8ca0b257`, N = 32, digest `0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f`.
- Stage 2 and stage 4 on staging (owner-reported): 32/32 match, 0 mismatch, V1–V10 PASS, V6b PASS. Stage 4 ran the file with SHA-256 `98f83c0a…b257` (owner-confirmed), before M4 was applied; the exact time is not known precisely.
- The file was not in Git when M4 (`20261207033931_media_metadata`) was applied. This is a deviation from the Git ordering in A4.1 §7.2.3 rule 8 and §15 item 31(a). See `docs/cloud-sync/M4-STAGING-COMPLETION-REPORT.md`.
