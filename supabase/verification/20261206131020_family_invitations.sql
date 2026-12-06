-- =============================================================================
-- Verifikasi : migration 20261206131020_family_invitations.sql (M2)
-- BUKAN migration. Jangan diterapkan dengan apply_migration atau db push.
-- Isi file ini hanya SELECT (read-only), dijalankan setelah migration
-- diterapkan ke staging (supabase/README.md §5; desain §3.2 G1–G6).
--
-- PREFIX SEMENTARA: 20261206131020. Bila server memberi versi lain, nama file
-- ini dan rujukan di header ikut diganti (README langkah 5).
--
-- Setiap blok mencantumkan HASIL YANG DIHARAPKAN. Hasil yang tidak cocok
-- berarti migration belum dianggap selesai (README §3 langkah 7).
--
-- Konvensi pemeriksaan hak akses (sama dengan A3 dan M1):
--   * PUBLIC TIDAK diperiksa dengan has_*_privilege(). Hak PUBLIC dibaca langsung
--     dari ACL dengan aclexplode(), grantee = 0.
--   * ACL NULL berarti "hak bawaan", bukan "tanpa hak". ACL selalu dibaca sebagai
--     coalesce(<acl>, acldefault(<jenis>, <pemilik>)).
--   * anon, authenticated, service_role diperiksa sebagai hak efektif
--     (has_*_privilege) DAN grant eksplisit di ACL.
--   * Tampilan regprocedure/regclass bergantung pada search_path sesi; nama
--     tanpa prefiks schema hanyalah tampilan.
--
-- Cakupan: katalog M2 (keberadaan, pemilik, kolom, constraint, index, identity,
-- RLS, privilege G1/G3, allowlist G4, realtime G6, default privileges) dan
-- bukti bahwa objek M1 tidak berubah (V13). Uji perilaku ada di
-- supabase/tests/staging/20261206131020_family_invitations_behavior.sql.
-- =============================================================================


-- V1a. Ketiga tabel M2 ada di internal, pemilik postgres, RLS aktif, tanpa FORCE RLS
-- Diharapkan: 3 baris (family_invitations, invitation_attempts,
--             invitation_user_state); relkind = 'r'; owner = postgres;
--             relrowsecurity = true; relforcerowsecurity = false.
select n.nspname,
       c.relname,
       c.relkind,
       pg_get_userbyid(c.relowner)  as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
order by c.relname;


-- V1b. Tidak ada relasi lain di public dan internal selain objek M1 dan M2
-- Diharapkan: TEPAT 1 baris: internal.invitation_attempts_id_seq, relkind 'S'
--             (sequence identity invitation_attempts.id). Tidak ada tabel, view,
--             materialized view, atau foreign table lain.
select n.nspname, c.relname, c.relkind
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  and not (n.nspname = 'public'
           and c.relname in ('families', 'family_members', 'owner_transfers',
                             'devices', 'family_settings'))
  and not (n.nspname = 'internal'
           and c.relname in ('family_invitations', 'invitation_attempts',
                             'invitation_user_state'))
order by n.nspname, c.relname;


-- V1c. RLS aktif di SEMUA tabel public dan internal (G1, R15)
-- Diharapkan: 0 baris.
select n.nspname, c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by n.nspname, c.relname;


-- V2a. Definisi kolom ketiga tabel (§4.3, §4.3.1)
-- Diharapkan:
--   family_invitations (15 kolom):
--     id uuid NOT NULL default gen_random_uuid()
--     family_id uuid NOT NULL
--     code_hash text NOT NULL
--     invited_email text NOT NULL
--     role text NOT NULL default 'member'::text
--     created_by uuid NOT NULL
--     created_at timestamptz NOT NULL default now()
--     expires_at timestamptz NOT NULL default (now() + '72:00:00'::interval)
--       (created_at memakai now() yang sama dalam satu transaksi, sehingga
--        default keduanya berselisih tepat 72 jam)
--     accepted_by uuid NULL; accepted_at timestamptz NULL
--     revoked_by uuid NULL; revoked_at timestamptz NULL
--     mismatch_count smallint NOT NULL default 0
--     mismatch_window_start timestamptz NULL
--     cooldown_until timestamptz NULL
--   invitation_attempts (6 kolom):
--     id bigint NOT NULL, identity = 'a' (GENERATED ALWAYS), tanpa default
--     user_id uuid NOT NULL
--     invitation_id uuid NULL
--     attempted_at timestamptz NOT NULL default now()
--     result text NOT NULL
--     counted boolean NOT NULL, tanpa default
--   invitation_user_state (6 kolom):
--     user_id uuid NOT NULL
--     fail_count smallint NOT NULL default 0
--     fail_window_start timestamptz NULL
--     cooldown_until timestamptz NULL
--     suppressed_count integer NOT NULL default 0
--     updated_at timestamptz NOT NULL, TANPA default (keputusan owner M2)
--   Semua kolom generated = '' (bukan generated column).
select c.relname                                       as table_name,
       a.attnum,
       a.attname                                       as column_name,
       format_type(a.atttypid, a.atttypmod)            as data_type,
       a.attnotnull                                    as not_null,
       pg_get_expr(d.adbin, d.adrelid)                 as column_default,
       a.attidentity                                   as identity,
       a.attgenerated                                  as generated
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attnum;


-- V2b. Constraint ketiga tabel
-- Diharapkan (15 baris), semuanya convalidated = true, condeferrable = false,
-- condeferred = false (tidak ada constraint trigger di M2):
--   family_invitations:
--     p family_invitations_pkey                      PRIMARY KEY (id)
--     u family_invitations_code_hash_key             UNIQUE (code_hash)
--     f family_invitations_family_id_fkey            FOREIGN KEY (family_id)
--                                                    REFERENCES families(id),
--                                                    confdeltype = 'a' (NO ACTION)
--     c family_invitations_code_hash_format          code_hash ~ '^[0-9a-f]{64}$'
--     c family_invitations_invited_email_normalized  invited_email = lower(btrim(invited_email))
--     c family_invitations_invited_email_length      char_length between 3 and 254
--     c family_invitations_invited_email_format      ~ '^[^@[:space:]]+@[^@[:space:]]+$'
--     c family_invitations_role_valid                role = 'member'
--     c family_invitations_ttl_range                 expires_at > created_at AND
--                                                    expires_at <= created_at + 168 jam
--     c family_invitations_single_outcome            accepted_at IS NULL OR revoked_at IS NULL
--     c family_invitations_mismatch_count_range      mismatch_count between 0 and 5
--   invitation_attempts:
--     p invitation_attempts_pkey                     PRIMARY KEY (id)
--     c invitation_attempts_result_valid             12 nilai result §4.3.1
--   invitation_user_state:
--     p invitation_user_state_pkey                   PRIMARY KEY (user_id)
--     c invitation_user_state_fail_count_range       fail_count between 0 and 5
--   Ditambah NOT NULL constraint (contype 'n') bila PostgreSQL mencatatnya di
--   pg_constraint; PG 17 TIDAK mencatatnya, sehingga tidak ada baris 'n'.
--   TIDAK ada FK lain: user_id, invitation_id, created_by, accepted_by,
--   revoked_by tanpa FK.
--   (Jumlah: family_invitations 11, invitation_attempts 2, invitation_user_state 2 = 15.)
select c.relname                         as table_name,
       k.conname,
       k.contype,
       k.condeferrable,
       k.condeferred,
       k.convalidated,
       k.confdeltype,
       k.confrelid::regclass             as references_table,
       pg_get_constraintdef(k.oid)       as definition
from pg_constraint k
join pg_class c on c.oid = k.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
order by c.relname, k.contype, k.conname;


-- V2c. Index ketiga tabel
-- Diharapkan (8 baris), semuanya indisvalid = true:
--   family_invitations_pkey              UNIQUE (id)
--   family_invitations_code_hash_key     UNIQUE (code_hash)
--   family_invitations_open_family_idx   (family_id)
--                                        WHERE accepted_at IS NULL AND revoked_at IS NULL
--   family_invitations_open_email_idx    (family_id, invited_email), TIDAK UNIQUE,
--                                        WHERE accepted_at IS NULL AND revoked_at IS NULL
--   invitation_attempts_pkey             UNIQUE (id)
--   invitation_attempts_user_counted_idx (user_id, attempted_at DESC) WHERE counted
--   invitation_attempts_invitation_idx   (invitation_id, attempted_at DESC)
--                                        WHERE invitation_id IS NOT NULL
--   invitation_user_state_pkey           UNIQUE (user_id)
--   (Jumlah 8 baris.)
select t.relname                     as table_name,
       i.relname                     as index_name,
       x.indisunique,
       x.indisprimary,
       x.indisvalid,
       pg_get_indexdef(x.indexrelid) as definition
from pg_index x
join pg_class i on i.oid = x.indexrelid
join pg_class t on t.oid = x.indrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'internal'
  and t.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
order by t.relname, i.relname;


-- V2d. Sequence identity invitation_attempts.id
-- Diharapkan: 1 baris; sequence internal.invitation_attempts_id_seq, pemilik
-- postgres, deptype = 'i' (milik kolom identity), kolom = id, seqtypid bigint.
select s.seqrelid::regclass                   as sequence_name,
       pg_get_userbyid(c.relowner)            as owner,
       d.deptype,
       a.attname                              as owned_by_column,
       format_type(s.seqtypid, null)          as seq_type
from pg_sequence s
join pg_class c on c.oid = s.seqrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_depend d on d.classid = 'pg_class'::regclass and d.objid = s.seqrelid
                 and d.refclassid = 'pg_class'::regclass
join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
where n.nspname = 'internal'
order by 1;


-- V3a. Privilege tabel per role API: hak efektif (G1, G3)
-- Diharapkan: 9 baris (3 tabel × anon/authenticated/service_role); SEMUA kolom
-- privilege = false, termasuk SELECT dan MAINTAIN.
select c.relname                                           as table_name,
       r.rolname,
       has_table_privilege(r.oid, c.oid, 'SELECT')         as "select",
       has_table_privilege(r.oid, c.oid, 'INSERT')         as "insert",
       has_table_privilege(r.oid, c.oid, 'UPDATE')         as "update",
       has_table_privilege(r.oid, c.oid, 'DELETE')         as "delete",
       has_table_privilege(r.oid, c.oid, 'TRUNCATE')       as "truncate",
       has_table_privilege(r.oid, c.oid, 'REFERENCES')     as "references",
       has_table_privilege(r.oid, c.oid, 'TRIGGER')        as "trigger",
       has_table_privilege(r.oid, c.oid, 'MAINTAIN')       as "maintain"
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join pg_roles r
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.relname, r.rolname;


-- V3b. ACL tabel dan sequence M2 secara eksplisit, termasuk PUBLIC (G1, G3)
-- Diharapkan: hanya grantee postgres (8 hak per tabel: DELETE, INSERT,
-- MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; 3 hak untuk
-- sequence: SELECT, UPDATE, USAGE). TIDAK ada PUBLIC, anon, authenticated,
-- atau service_role. acl_is_builtin_default boleh true atau false; yang
-- menentukan adalah daftar grantee.
select c.relname                                   as object_name,
       c.relkind,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end    as grantee,
       a.privilege_type,
       c.relacl is null                            as acl_is_builtin_default
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl,
                     acldefault((case when c.relkind = 'S' then 's' else 'r' end)::"char",
                                c.relowner))) a
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state',
                    'invitation_attempts_id_seq')
order by c.relname, grantee, a.privilege_type;


-- V3c. Tidak ada privilege tingkat kolom di public dan internal
-- Diharapkan: 0 baris.
select n.nspname, c.relname, a.attname, a.attacl
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and a.attnum > 0
  and a.attacl is not null
order by n.nspname, c.relname, a.attname;


-- V3d. Pemindaian G1 menyeluruh: hak tabel untuk role API di SEMUA tabel public
-- dan internal, selain SELECT authenticated pada lima tabel baca langsung M1 (§5)
-- Diharapkan: 0 baris.
select n.nspname, c.relname, r.rolname, p.priv
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join pg_roles r
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
                   ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as p(priv)
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and has_table_privilege(r.oid, c.oid, p.priv)
  and not (r.rolname = 'authenticated'
           and p.priv = 'SELECT'
           and n.nspname = 'public'
           and c.relname in ('families', 'family_members', 'owner_transfers',
                             'devices', 'family_settings'))
order by n.nspname, c.relname, r.rolname, p.priv;


-- V3e. Pemindaian sequence di public dan internal untuk role API (§3.2 langkah 6)
-- Diharapkan: 0 baris.
select n.nspname, c.relname, r.rolname, p.priv
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join pg_roles r
cross join (values ('SELECT'), ('UPDATE'), ('USAGE')) as p(priv)
where n.nspname in ('public', 'internal')
  and c.relkind = 'S'
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and has_sequence_privilege(r.oid, c.oid, p.priv)
order by n.nspname, c.relname, r.rolname, p.priv;


-- V4. Policy RLS di public dan internal (§4.3, §5)
-- Diharapkan: TEPAT 5 baris, semuanya milik M1 (public.*_select_member).
-- TIDAK ada policy di schema internal (tabel M2: RLS aktif tanpa policy).
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'internal')
order by schemaname, tablename, policyname;


-- V5. Fungsi di public dan internal tidak bertambah (M2 tanpa fungsi)
-- Diharapkan: TEPAT 6 baris, semuanya milik M1:
--   internal.check_family_archived_sync(), internal.check_family_owner(),
--   internal.lock_family(uuid), internal.next_seq(uuid,integer),
--   public.is_member(uuid), public.is_owner(uuid).
-- (public.rls_auto_enable() milik platform dikecualikan seperti di M1.)
select n.nspname                         as schema,
       p.oid::regprocedure               as function,
       pg_get_userbyid(p.proowner)       as owner,
       p.prosecdef
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
order by n.nspname, p.proname;


-- V6. Trigger non-internal pada tabel M2
-- Diharapkan: 0 baris (M2 tidak membuat trigger). Trigger RI internal milik FK
-- family_invitations_family_id_fkey (tgisinternal = true) sengaja tidak ditampilkan.
select c.relname, t.tgname, pg_get_triggerdef(t.oid) as definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'internal'
  and c.relname in ('family_invitations', 'invitation_attempts', 'invitation_user_state')
  and not t.tgisinternal
order by c.relname, t.tgname;


-- V7a. ACL schema internal tidak berubah (D1, G3)
-- Diharapkan: 2 baris: postgres CREATE, postgres USAGE. Tanpa PUBLIC,
-- anon, authenticated, service_role.
select case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end      as grantee,
       a.privilege_type
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname = 'internal'
order by grantee, a.privilege_type;


-- V7b. Pemindaian katalog internal: semua objek milik postgres dan tidak ada hak
-- SELECT/EXECUTE/USAGE efektif untuk role API (D4, G3)
-- Diharapkan: 0 baris.
select 'function' as kind, p.oid::regprocedure::text as object,
       pg_get_userbyid(p.proowner) as owner, r.rolname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join pg_roles r
where n.nspname = 'internal'
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and (p.proowner <> 'postgres'::regrole
       or has_function_privilege(r.oid, p.oid, 'EXECUTE'))
union all
select 'relation', c.oid::regclass::text, pg_get_userbyid(c.relowner), r.rolname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join pg_roles r
where n.nspname = 'internal'
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and (c.relowner <> 'postgres'::regrole
       or has_table_privilege(r.oid, c.oid, 'SELECT'))
union all
select 'sequence', c.oid::regclass::text, pg_get_userbyid(c.relowner), r.rolname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join pg_roles r
where n.nspname = 'internal'
  and c.relkind = 'S'
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and (c.relowner <> 'postgres'::regrole
       or has_sequence_privilege(r.oid, c.oid, 'USAGE'))
order by 1, 2, 4;


-- V8. Allowlist SECURITY DEFINER (G4, §3.4)
-- Diharapkan: TEPAT 2 baris (tidak berubah dari M1): public.is_member(uuid) dan
-- public.is_owner(uuid) untuk authenticated; via_public = false;
-- explicit_grant = true.
select n.nspname                                                   as schema,
       p.oid::regprocedure                                         as function,
       pg_get_userbyid(p.proowner)                                 as owner,
       r.rolname,
       exists (select 1
               from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = 0 and a.privilege_type = 'EXECUTE')     as via_public,
       exists (select 1
               from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = r.oid and a.privilege_type = 'EXECUTE') as explicit_grant,
       has_schema_privilege(r.oid, n.oid, 'USAGE')                 as schema_usage
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join pg_roles r
where p.prosecdef
  and n.nspname in ('public', 'graphql_public', 'internal')
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and has_function_privilege(r.oid, p.oid, 'EXECUTE')
order by schema, function, r.rolname;


-- V9. Tidak ada tabel di publikasi realtime (G6, K14)
-- Diharapkan: 0 baris.
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
order by schemaname, tablename;


-- V10. Default privileges tidak diubah oleh M2 (pembanding A3 dan M1)
-- Diharapkan: sama dengan hasil V10 M1:
--   <global> f: postgres EXECUTE (tanpa PUBLIC);
--   public S/f/r: entri postgres; public r juga memberi anon, authenticated,
--     service_role MAINTAIN, REFERENCES, TRIGGER, TRUNCATE (T8, dinetralkan
--     per tabel oleh REVOKE ALL);
--   storage: entri platform;
--   TIDAK ada entri untuk schema internal.
select coalesce(n.nspname, '<global>')                              as schema,
       d.defaclobjtype                                              as objtype,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end                     as grantee,
       a.privilege_type
from pg_default_acl d
left join pg_namespace n on n.oid = d.defaclnamespace
cross join lateral aclexplode(d.defaclacl) a
where d.defaclrole = 'postgres'::regrole
order by schema, objtype, grantee, privilege_type;


-- V11. Tabel M2 (dan M1) kosong setelah migration
-- Diharapkan: semua hitungan 0.
select (select count(*) from internal.family_invitations)    as family_invitations,
       (select count(*) from internal.invitation_attempts)   as invitation_attempts,
       (select count(*) from internal.invitation_user_state) as invitation_user_state,
       (select count(*) from public.families)                as families,
       (select count(*) from public.family_members)          as family_members;


-- V12. Riwayat migration dan hash isi (README §4)
-- Diharapkan: 3 baris berurutan:
--   20261206091344 security_baseline  sha256 c81421d72f19174fbb33d17378667d72b5f94cb8ad21c47e692ab478dd45133b
--   20261206122403 family_core        sha256 d13fd13a49aa8a8d9b677cb41caac5b670a0255a354d4f9fd888ccab9f037110
--   <versi server> family_invitations sha256 = SHA-256 file migration M2 yang disetujui
--   n_statements = 1 untuk setiap baris.
select version,
       name,
       cardinality(statements)                                                   as n_statements,
       encode(sha256(convert_to(array_to_string(statements, ''), 'UTF8')), 'hex') as statements_sha256
from supabase_migrations.schema_migrations
order by version;


-- V13. Objek M1 tidak berubah (sidik jari katalog)
-- Diharapkan: n_parts = 119 (col 51, con 36, idx 12, trg 4, pol 5, tacl 5, fn 6)
-- dan m1_fingerprint = 'c4af270ff294c1a6aaf6723f7ab55cb1', nilai yang diambil
-- dari staging SEBELUM M2 diterapkan (6 Desember 2026, read-only).
-- Catatan: FK family_invitations → families menambah trigger RI internal
-- (tgisinternal = true) pada families; trigger internal tidak dihitung, dan
-- constraint FK itu tercatat pada tabel family_invitations, bukan families.
with m1_tables as (
  select c.oid, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('families','family_members','owner_transfers','devices','family_settings')
), parts as (
  select 'col' as k, t.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod)
         || ':' || a.attnotnull::text || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') as v
  from m1_tables t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all
  select 'con', t.relname || '.' || k.conname || ':' || k.contype::text || ':' || k.condeferrable::text
         || ':' || k.condeferred::text || ':' || k.convalidated::text || ':' || pg_get_constraintdef(k.oid)
  from m1_tables t join pg_constraint k on k.conrelid = t.oid
  union all
  select 'idx', pg_get_indexdef(x.indexrelid) || ':' || x.indisvalid::text
  from m1_tables t join pg_index x on x.indrelid = t.oid
  union all
  select 'trg', pg_get_triggerdef(g.oid) || ':' || g.tgenabled::text
  from m1_tables t join pg_trigger g on g.tgrelid = t.oid and not g.tgisinternal
  union all
  select 'pol', p.tablename || '.' || p.policyname || ':' || p.cmd || ':' || p.roles::text || ':' || coalesce(p.qual, '')
  from pg_policies p where p.schemaname = 'public'
    and p.tablename in ('families','family_members','owner_transfers','devices','family_settings')
  union all
  select 'tacl', t.relname || ':' || coalesce(c.relacl::text, 'NULL') || ':' || c.relrowsecurity::text
         || ':' || c.relforcerowsecurity::text || ':' || pg_get_userbyid(c.relowner)
  from m1_tables t join pg_class c on c.oid = t.oid
  union all
  select 'fn', p.oid::regprocedure::text || ':' || md5(pg_get_functiondef(p.oid)) || ':'
         || coalesce(p.proacl::text, 'NULL') || ':' || pg_get_userbyid(p.proowner)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname in ('is_member','is_owner'))
     or (n.nspname = 'internal' and p.proname in ('lock_family','next_seq','check_family_owner','check_family_archived_sync'))
)
select count(*) as n_parts,
       count(*) filter (where k = 'col') as n_col,
       count(*) filter (where k = 'con') as n_con,
       count(*) filter (where k = 'idx') as n_idx,
       count(*) filter (where k = 'trg') as n_trg,
       count(*) filter (where k = 'pol') as n_pol,
       count(*) filter (where k = 'tacl') as n_tacl,
       count(*) filter (where k = 'fn') as n_fn,
       md5(string_agg(k || '|' || v, E'\n' order by k, v collate "C")) as m1_fingerprint
from parts;
