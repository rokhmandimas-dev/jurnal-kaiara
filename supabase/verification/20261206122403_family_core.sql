-- =============================================================================
-- Verifikasi : migration 20261206122403_family_core.sql (M1)
-- BUKAN migration. Jangan diterapkan dengan apply_migration atau db push.
-- Isi file ini hanya SELECT (read-only), dijalankan setelah migration
-- diterapkan ke staging (supabase/README.md §5; desain §3.2 G1–G6).
--
-- Setiap blok mencantumkan HASIL YANG DIHARAPKAN. Hasil yang tidak cocok
-- berarti migration belum dianggap selesai (README §3 langkah 7).
--
-- Konvensi pemeriksaan hak akses (sama dengan verifikasi A3):
--   * PUBLIC TIDAK diperiksa dengan has_*_privilege(). Hak PUBLIC dibaca langsung
--     dari ACL dengan aclexplode(), grantee = 0.
--   * ACL NULL berarti "hak bawaan", bukan "tanpa hak". ACL selalu dibaca sebagai
--     coalesce(<acl>, acldefault(<jenis>, <pemilik>)).
--   * anon, authenticated, service_role diperiksa sebagai hak efektif
--     (has_*_privilege) DAN grant eksplisit di ACL.
--   * Tampilan regprocedure/regclass dan qual pg_policies menghilangkan prefiks
--     schema bila schema itu ada di search_path sesi (mis. "is_member(uuid)"
--     untuk public.is_member(uuid)). Ini hanya tampilan, bukan perbedaan objek.
--
-- Cakupan: pemeriksaan katalog (keberadaan, pemilik, definisi, RLS, policy,
-- privilege G1–G3, allowlist G4, realtime G6). Uji perilaku yang membutuhkan
-- INSERT/UPDATE atau pergantian role (§4.2.1 "Tes M1", §3.3 tes recursion)
-- TIDAK ada di file ini karena file verifikasi wajib SELECT saja; lihat
-- laporan persiapan M1 untuk status uji tersebut.
-- =============================================================================


-- V1a. Kelima tabel M1 ada, pemiliknya postgres, RLS aktif, tanpa FORCE RLS (G1, §3.3)
-- Diharapkan: 5 baris (devices, families, family_members, family_settings,
--             owner_transfers); owner = postgres; relrowsecurity = true;
--             relforcerowsecurity = false; relkind = 'r'.
select c.relname,
       c.relkind,
       pg_get_userbyid(c.relowner)  as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
order by c.relname;


-- V1b. Tidak ada tabel/view/sequence lain di public dan internal selain kelima tabel M1
--      (tidak ada objek di luar cakupan M1)
-- Diharapkan: tidak ada baris.
select n.nspname, c.relname, c.relkind
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  and not (n.nspname = 'public'
           and c.relname in ('families', 'family_members', 'owner_transfers',
                             'devices', 'family_settings'))
order by n.nspname, c.relname;


-- V1c. RLS aktif di SEMUA tabel public dan internal (G1)
-- Diharapkan: tidak ada baris.
select n.nspname, c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by n.nspname, c.relname;


-- V2a. Definisi kolom (tipe, null, default) kelima tabel M1 (§4.1, §4.2, §4.4–§4.6)
-- Diharapkan (ringkas; dibandingkan baris per baris dengan data dictionary):
--   families        : id uuid NN gen_random_uuid(); name text NN; status text NN 'active';
--                     archived_at timestamptz NULL; replaced_by uuid NULL;
--                     last_seq bigint NN 0; owner_epoch bigint NN 1;
--                     created_by uuid NN; created_at timestamptz NN now()
--   family_members  : family_id uuid NN; user_id uuid NN; role text NN; display_name text NN;
--                     joined_at timestamptz NN now(); removed_at timestamptz NULL;
--                     removed_by uuid NULL; seq bigint NN; updated_at timestamptz NN now();
--                     family_archived boolean NN false
--   owner_transfers : id uuid NN gen_random_uuid(); family_id uuid NN; from_user uuid NN;
--                     to_user uuid NN; owner_epoch bigint NN; status text NN;
--                     cancel_reason text NULL; created_at timestamptz NN now();
--                     expires_at timestamptz NN (now() + '72:00:00'::interval);
--                     decided_at timestamptz NULL; decided_by uuid NULL; seq bigint NN
--   devices         : id uuid NN (tanpa default); family_id uuid NN; user_id uuid NN;
--                     label text NN; platform text NULL; created_at timestamptz NN now();
--                     last_seen_at timestamptz NULL; retired_at timestamptz NULL;
--                     retired_by uuid NULL; applied_client_seq bigint NN 0; seq bigint NN
--   family_settings : family_id uuid NN; retention_months integer NN 5;
--                     cloud_quota_bytes bigint NN 1073741824; warn_ratio numeric(3,2) NN 0.80;
--                     cloud_max_file_bytes bigint NN 52428800; version bigint NN 1;
--                     seq bigint NN; updated_by uuid NULL; updated_at timestamptz NN now()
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
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attnum;


-- V2b. Constraint (PK, FK, CHECK, UNIQUE) kelima tabel
-- Diharapkan:
--   * PK: families(id), family_members(family_id, user_id), owner_transfers(id),
--     devices(id), family_settings(family_id);
--   * FK ke auth.users(id) ON DELETE RESTRICT (confdeltype = 'r') TEPAT pada
--     families.created_by, family_members.user_id, devices.user_id (K19);
--   * FK ke public.families(id) (confdeltype = 'a', NO ACTION) pada
--     families.replaced_by, family_members.family_id, owner_transfers.family_id,
--     devices.family_id, family_settings.family_id;
--   * TIDAK ada FK lain (removed_by, retired_by, decided_by, updated_by, from_user,
--     to_user tanpa FK);
--   * CHECK sesuai data dictionary, termasuk
--     families_archived_at_matches_status, family_members_owner_not_removed,
--     owner_transfers_distinct_users, owner_transfers_ttl_range;
--   * semua constraint convalidated = true;
--   * constraint biasa (contype 'p', 'f', 'c') TIDAK deferrable:
--     condeferrable = false, condeferred = false;
--   * TEPAT empat baris contype 't' (constraint trigger dari bagian 10 migration,
--     sesuai desain M1) DEFERRABLE INITIALLY DEFERRED: condeferrable = true,
--     condeferred = true, yaitu
--       families.families_one_owner_check,
--       families.families_archived_sync_check,
--       family_members.family_members_one_owner_check,
--       family_members.family_members_archived_sync_check
--     (detail event dan fungsinya diperiksa di V6).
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
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
order by c.relname, k.contype, k.conname;


-- V2c. Index kelima tabel
-- Diharapkan (selain index PK):
--   one_active_owner           UNIQUE family_members (family_id)
--                              WHERE role = 'owner' AND removed_at IS NULL
--   one_active_family_per_user UNIQUE family_members (user_id)
--                              WHERE removed_at IS NULL AND NOT family_archived
--   family_members_family_id_seq_idx   family_members (family_id, seq)
--   one_pending_transfer       UNIQUE owner_transfers (family_id) WHERE status = 'pending'
--   owner_transfers_family_id_seq_idx  owner_transfers (family_id, seq)
--   devices_family_id_seq_idx          devices (family_id, seq)
--   devices_user_id_family_id_idx      devices (user_id, family_id)
--   families dan family_settings: index PK saja. Semua indisvalid = true.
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
where n.nspname = 'public'
  and t.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
order by t.relname, i.relname;


-- V3a. Privilege tabel per role API: hak efektif (G1, T8)
-- Diharapkan: 15 baris (5 tabel × anon/authenticated/service_role).
--   * authenticated: sel = true HANYA untuk kolom "select"; semua lainnya false;
--   * anon dan service_role: semua kolom false;
--   * khususnya truncate, "references", "trigger", maintain = false untuk ketiga role
--     (menghapus Dxtm dari default privileges staging, T8).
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
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.relname, r.rolname;


-- V3b. ACL tabel eksplisit, termasuk PUBLIC (G1)
-- Diharapkan: untuk setiap tabel hanya
--   * postgres: semua hak (pemilik: SELECT, INSERT, UPDATE, DELETE, TRUNCATE,
--     REFERENCES, TRIGGER, MAINTAIN);
--   * authenticated: SELECT saja;
--   TIDAK ada baris grantee = 'PUBLIC', 'anon', 'service_role'.
select c.relname                                   as table_name,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end    as grantee,
       a.privilege_type,
       c.relacl is null                            as acl_is_builtin_default
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
order by c.relname, grantee, a.privilege_type;


-- V3c. Tidak ada privilege tingkat kolom (kolom grant bisa melewati REVOKE tabel)
-- Diharapkan: tidak ada baris.
select c.relname, a.attname, a.attacl
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and a.attnum > 0
  and a.attacl is not null
order by c.relname, a.attname;


-- V3d. Pemindaian G1 menyeluruh: hak tulis atau hak khusus untuk role API di SEMUA
--      tabel public dan internal; SELECT hanya pada tabel daftar §5 yang ada di M1.
-- Diharapkan: tidak ada baris.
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


-- V4. Policy RLS (§3.2 langkah 4, §5)
-- Diharapkan: tepat 5 baris, satu per tabel:
--   families_select_member        qual = is_member(id)
--   family_members_select_member  qual = is_member(family_id)
--   owner_transfers_select_member qual = is_member(family_id)
--   devices_select_member         qual = is_member(family_id)
--   family_settings_select_member qual = is_member(family_id)
--   semua: permissive = 'PERMISSIVE', roles = {authenticated}, cmd = 'SELECT',
--   with_check = NULL. Tidak ada policy INSERT/UPDATE/DELETE/ALL di public/internal.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'internal')
order by schemaname, tablename, policyname;


-- V5a. Definisi dan atribut fungsi M1 (§3.3, §7.1, §4.2, §4.2.1)
-- Diharapkan: tepat 6 baris (selain public.rls_auto_enable dari platform):
--   public.is_member(uuid)                  sql     stable   definer=true  -> boolean
--   public.is_owner(uuid)                   sql     stable   definer=true  -> boolean
--   internal.lock_family(uuid)              sql     volatile definer=false -> void
--   internal.next_seq(uuid,integer)         plpgsql volatile definer=false -> bigint
--   internal.check_family_owner()           plpgsql volatile definer=false -> trigger
--   internal.check_family_archived_sync()   plpgsql volatile definer=false -> trigger
--   semua: owner = postgres, proconfig = {search_path=""}, prokind = 'f'.
select n.nspname                         as schema,
       p.oid::regprocedure               as function,
       pg_get_userbyid(p.proowner)       as owner,
       l.lanname                         as language,
       p.provolatile,
       p.prosecdef,
       p.proleakproof,
       p.prokind,
       p.proconfig,
       pg_get_function_result(p.oid)     as returns
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_language l on l.oid = p.prolang
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
order by n.nspname, p.proname;


-- V5b. ACL fungsi M1, termasuk PUBLIC (G2, G3)
-- Diharapkan:
--   * public.is_member, public.is_owner : postgres (EXECUTE), authenticated (EXECUTE);
--   * keempat fungsi internal           : postgres (EXECUTE) saja;
--   TIDAK ada baris grantee = 'PUBLIC', 'anon', 'service_role'; tidak ada
--   'authenticated' pada fungsi internal. acl_is_builtin_default = false.
select p.oid::regprocedure                         as function,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end    as grantee,
       a.privilege_type,
       p.proacl is null                            as acl_is_builtin_default
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
order by function, grantee;


-- V5c. Hak EXECUTE efektif vs eksplisit untuk role API pada fungsi M1
-- Diharapkan: 18 baris (6 fungsi × 3 role).
--   effective_execute = true HANYA untuk authenticated pada is_member dan is_owner;
--   semua baris lain effective_execute = false dan explicit_execute = false.
select p.oid::regprocedure                                          as function,
       r.rolname,
       has_function_privilege(r.oid, p.oid, 'EXECUTE')              as effective_execute,
       exists (select 1
               from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = r.oid and a.privilege_type = 'EXECUTE') as explicit_execute,
       has_schema_privilege(r.oid, p.pronamespace, 'USAGE')         as schema_usage
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join pg_roles r
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by function, r.rolname;


-- V5d. Isi definisi fungsi bantu RLS dan fungsi internal (bukti tanpa SQL dinamis,
--      identitas hanya dari auth.uid(), nama objek lengkap)
-- Diharapkan: definisi identik dengan file migration; is_member/is_owner memakai
--   (SELECT auth.uid()) dan public.family_members; lock_family memakai
--   pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(fid::text, 0));
--   next_seq memakai UPDATE public.families ... RETURNING last_seq.
--   uses_execute (SQL dinamis) = false untuk semua.
select p.oid::regprocedure                        as function,
       p.prosrc ~* '\mexecute\M'                  as uses_execute,
       pg_get_functiondef(p.oid)                  as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
order by function;


-- V6. Constraint trigger (§4.2, §4.2.1)
-- Diharapkan: tepat 4 baris, semua tgconstraint <> 0 (constraint trigger),
--   tgdeferrable = true, tginitdeferred = true, tgenabled = 'O', tgisinternal = false:
--   families.families_archived_sync_check      AFTER UPDATE OF status
--                                              -> internal.check_family_archived_sync()
--   families.families_one_owner_check          AFTER INSERT
--                                              -> internal.check_family_owner()
--   family_members.family_members_archived_sync_check AFTER INSERT OR UPDATE
--                                              -> internal.check_family_archived_sync()
--   family_members.family_members_one_owner_check     AFTER INSERT OR DELETE OR UPDATE
--                                              -> internal.check_family_owner()
--   Semua FOR EACH ROW. Tidak ada trigger lain (non-internal) di kelima tabel.
select c.relname                         as table_name,
       t.tgname,
       t.tgconstraint <> 0               as is_constraint_trigger,
       t.tgdeferrable,
       t.tginitdeferred,
       t.tgenabled,
       t.tgfoid::regprocedure            as function,
       pg_get_triggerdef(t.oid)          as definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('families', 'family_members', 'owner_transfers',
                    'devices', 'family_settings')
  and not t.tgisinternal
order by c.relname, t.tgname;


-- V7a. Schema internal: ACL tetap tanpa akses role API (D1, G3)
-- Diharapkan: hanya grantee = 'postgres' (USAGE, CREATE); tidak ada PUBLIC/anon/
--   authenticated/service_role.
select case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end      as grantee,
       a.privilege_type
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname = 'internal'
order by grantee, a.privilege_type;


-- V7b. Pemindaian katalog internal (README §5 butir 2, G3, D4): semua objek internal
--      milik postgres; role API tanpa EXECUTE/SELECT apa pun di internal.
-- Diharapkan: tidak ada baris.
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
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and (c.relowner <> 'postgres'::regrole
       or has_table_privilege(r.oid, c.oid, 'SELECT'))
order by 1, 2, 4;


-- V8. Allowlist SECURITY DEFINER (G4, §3.4; format V5a A3)
-- Diharapkan: tepat 2 baris:
--   public.is_member(uuid) | authenticated | via_public=false | explicit_grant=true | schema_usage=true
--   public.is_owner(uuid)  | authenticated | via_public=false | explicit_grant=true | schema_usage=true
--   Tidak ada baris untuk anon atau service_role; tidak ada fungsi internal;
--   public.rls_auto_enable() tidak muncul (A3).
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
-- Diharapkan: tidak ada baris.
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
order by schemaname, tablename;


-- V10. Default privileges tidak diubah oleh M1 (pembanding A3 V2b)
-- Diharapkan: sama persis dengan hasil V2b A3 (global 'f' hanya postgres; public
--   tabel tetap Dxtm untuk role API — inilah alasan REVOKE ALL per tabel).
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


-- V11. Tabel M1 kosong setelah migration (migration tidak memasukkan data)
-- Diharapkan: semua hitungan = 0.
select (select count(*) from public.families)        as families,
       (select count(*) from public.family_members)  as family_members,
       (select count(*) from public.owner_transfers) as owner_transfers,
       (select count(*) from public.devices)         as devices,
       (select count(*) from public.family_settings) as family_settings;


-- V12. Riwayat migration (README §4)
-- Diharapkan: dua baris berurutan: security_baseline, lalu family_core dengan
--   version = versi server hasil apply_migration (nama file disesuaikan bila berbeda).
--   Kolom statements dibandingkan dengan isi file migration (README §4 "Kesamaan isi").
select version, name, statements
from supabase_migrations.schema_migrations
order by version;
