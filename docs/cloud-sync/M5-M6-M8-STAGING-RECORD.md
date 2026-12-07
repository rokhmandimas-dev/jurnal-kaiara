# M5, M6, M8 — Staging record

Date: 2026-12-07. Project: `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`), PostgreSQL 17.12 (`170012`). Production was not touched. M7 (owner transfer) is not implemented yet; it is not needed for two-parent testing.

| Version | Name | File SHA-256 |
|---|---|---|
| `20261207050535` | `record_validation` (M5) | `3cd7bb2399dce4c4471b6a2cd0c4c15d27d1697913cc313b16214bbbc6795970` |
| `20261207050735` | `family_rpc` (M6) | `c99bec6dc667653bbd683ce10053ad19ae8b15b5a99e7d6e004196bf1657aed4` |
| `20261207051015` | `sync_rpc` (M8) | `0b6b5d4d586fb277663305b6ecee9d536c110e581057bc2e0f0aadf5758ed05b` |

## Verification

- Local PostgreSQL 17.12 with the Supabase stub (A3, M1–M4 applied first):
  - M5: 13/13 official fixtures valid, 28/28 negative and positive cases (`supabase/tests/m5_record_validation_test.sql`).
  - M6: 41/41 (`supabase/tests/m6_family_rpc_test.sql`).
  - M8: 31/31 (`supabase/tests/m8_sync_rpc_test.sql`), plus guard tests: unverified server version and wrong canary both return `sync_paused`.
- M8's DO block checks V1–V10, N = 32, digest `0a99f0c4…`, canaries ⊂ golden set, and `_v1` over all 32 vectors. It passed both locally and on staging. `GRANT EXECUTE push_changes` is the last statement.
- `supabase/tests/m8_generate_from_golden.mjs` regenerates the M8 file from the template and the golden file, byte-identical (`cmp`).
- Staging and local function definitions match. For all 30 functions, `md5(prosrc)`, owner, `SECURITY DEFINER` flag and ACL were compared and found identical.
- Staging behavior test, run in a DO block that always ends with an exception so everything rolls back: 8/8. Covered: create family, invite, push, accept invite as the second user, pull including the first user's record without email, second-user update, `version_mismatch` conflict carrying the server data. Afterwards all tables were empty (users 0, families 0, records 0, audit 0, applied_mutations 0).
- Security Advisor: the WARN entries are the intended RPC allowlist (A4.1 §3.4). The INFO entries are "RLS enabled, no policy" on tables that are accessed only through RPCs (by design).

## Implementation decisions inside A4.1

- RPC failures are returned as `{ok:false, code}` (not raised), so attempt logs and cooldowns commit (§4.3.2).
- `update_member_display_name` is deferred: the M3 audit `op` CHECK has no op for it.
- Invitation code: 26 characters from a 32-character alphabet (130 bits); only the SHA-256 of the normalized code is stored.
