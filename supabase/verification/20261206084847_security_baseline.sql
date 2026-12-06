-- =============================================================================
-- Verifikasi : migration 20261206091344_security_baseline.sql
-- BUKAN migration. Jangan diterapkan dengan apply_migration atau db push.
-- Isi file ini hanya SELECT (read-only), dijalankan setelah migration
-- diterapkan ke staging (supabase/README.md §5).
--
-- Setiap blok mencantumkan HASIL YANG DIHARAPKAN. Hasil yang tidak cocok
-- berarti migration belum dianggap selesai (README §3 langkah 7).
--
-- Konvensi pemeriksaan hak akses:
--   * PUBLIC TIDAK diperiksa dengan has_*_privilege(). Hak PUBLIC dibaca langsung
--     dari ACL dengan aclexplode(), grantee = 0.
--   * ACL bernilai NULL berarti "hak bawaan", bukan "tanpa hak". Karena itu ACL
--     selalu dibaca sebagai coalesce(<acl>, acldefault(<jenis>, <pemilik>)).
--     Tanpa coalesce, aclexplode(NULL) tidak menghasilkan baris dan hak bawaan
--     PUBLIC (EXECUTE pada fungsi) akan tampak seolah-olah tidak ada.
--   * anon, authenticated, service_role diperiksa dua cara:
--       effective_*  : has_*_privilege() = hak efektif (eksplisit, lewat PUBLIC,
--                      atau lewat keanggotaan role);
--       explicit_*   : grant yang tercatat atas nama role itu sendiri di ACL.
--     effective = true dan explicit = false berarti hak berasal dari PUBLIC atau
--     dari role lain yang diwarisi.
-- =============================================================================


-- V1a. ACL public.rls_auto_enable(): siapa saja yang tercatat, termasuk PUBLIC
-- Diharapkan: tepat satu baris, grantee = 'postgres', privilege_type = 'EXECUTE';
--             acl_is_builtin_default = false (ACL sudah dimaterialisasi oleh REVOKE);
--             TIDAK ada baris grantee = 'PUBLIC', 'anon', 'authenticated', 'service_role'.
select case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end      as grantee,
       a.privilege_type,
       pg_get_userbyid(a.grantor)                    as grantor,
       p.proacl is null                              as acl_is_builtin_default
from pg_proc p
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where p.oid = 'public.rls_auto_enable()'::regprocedure
order by grantee;


-- V1b. Hak EXECUTE efektif vs eksplisit untuk role API
-- Diharapkan: effective_execute = false dan explicit_execute = false untuk
--             anon, authenticated, service_role (tiga baris).
select r.rolname,
       has_function_privilege(r.oid, p.oid, 'EXECUTE')              as effective_execute,
       exists (select 1
               from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = r.oid and a.privilege_type = 'EXECUTE') as explicit_execute
from pg_proc p
cross join pg_roles r
where p.oid = 'public.rls_auto_enable()'::regprocedure
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by r.rolname;


-- V1c. Pemilik fungsi tidak berubah dan event trigger ensure_rls tetap aktif
-- Diharapkan: owner = postgres, prosecdef = true;
--             satu baris event trigger ensure_rls dengan evtenabled = 'O'.
select p.oid::regprocedure          as function,
       pg_get_userbyid(p.proowner)  as owner,
       p.prosecdef
from pg_proc p
where p.oid = 'public.rls_auto_enable()'::regprocedure;

select evtname, evtevent, evtenabled, evtfoid::regprocedure as function
from pg_event_trigger
where evtname = 'ensure_rls';


-- V2a. Default privileges GLOBAL milik postgres untuk fungsi (objtype 'f')
-- Membaca entri global (defaclnamespace = 0). Bila entri tidak ada, yang berlaku
-- adalah default bawaan acldefault('f', postgres), yang memuat EXECUTE untuk PUBLIC.
-- Diharapkan: global_entry_exists = true; tepat satu baris grantee = 'postgres'
--             (EXECUTE); TIDAK ada baris grantee = 'PUBLIC'.
with g as (
  select exists (select 1 from pg_default_acl d
                 where d.defaclrole = 'postgres'::regrole
                   and d.defaclnamespace = 0
                   and d.defaclobjtype = 'f')                      as global_entry_exists,
         coalesce((select d.defaclacl from pg_default_acl d
                   where d.defaclrole = 'postgres'::regrole
                     and d.defaclnamespace = 0
                     and d.defaclobjtype = 'f'),
                  acldefault('f', 'postgres'::regrole))            as effective_acl
)
select g.global_entry_exists,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end                     as grantee,
       a.privilege_type
from g
cross join lateral aclexplode(g.effective_acl) a
order by grantee;


-- V2b. Inventaris seluruh default privileges milik postgres (global dan per schema)
-- Informasi pendukung, bukan lulus/gagal. Diharapkan: baris global (schema = '<global>',
-- objtype 'f') hanya memuat postgres; entri per schema lain sama seperti audit staging
-- sebelum migration (public: fungsi {postgres=X}, tabel Dxtm untuk role API, dst.).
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


-- V2c. Prasyarat D1: tidak ada default privileges ON SCHEMAS (objtype 'n') yang memberi
--      hak ke PUBLIC atau role API, untuk role pembuat mana pun.
-- Diharapkan: tidak ada baris.
select pg_get_userbyid(d.defaclrole)                                as creator_role,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end                     as grantee,
       a.privilege_type
from pg_default_acl d
cross join lateral aclexplode(d.defaclacl) a
where d.defaclobjtype = 'n'
  and (a.grantee = 0
       or a.grantee in (select oid from pg_roles
                        where rolname in ('anon', 'authenticated', 'service_role')));


-- V3. Keberadaan, pemilik, dan komentar schema internal
-- Diharapkan: satu baris, owner = postgres, comment terisi.
select n.nspname,
       pg_get_userbyid(n.nspowner)              as owner,
       n.nspacl,
       obj_description(n.oid, 'pg_namespace')   as comment
from pg_namespace n
where n.nspname = 'internal';


-- V4a. ACL schema internal, termasuk PUBLIC
-- Diharapkan: hanya baris grantee = 'postgres' (USAGE dan CREATE);
--             TIDAK ada baris grantee = 'PUBLIC', 'anon', 'authenticated', 'service_role'.
select case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end      as grantee,
       a.privilege_type,
       n.nspacl is null                              as acl_is_builtin_default
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname = 'internal'
order by grantee, privilege_type;


-- V4b. Hak USAGE/CREATE efektif vs eksplisit pada schema internal untuk role API
-- Diharapkan: semua kolom = false untuk anon, authenticated, service_role.
select r.rolname,
       has_schema_privilege(r.oid, n.oid, 'USAGE')                 as effective_usage,
       has_schema_privilege(r.oid, n.oid, 'CREATE')                as effective_create,
       exists (select 1
               from aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
               where a.grantee = r.oid)                            as explicit_any
from pg_namespace n
cross join pg_roles r
where n.nspname = 'internal'
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by r.rolname;


-- V4c. Schema internal masih kosong (migration ini tidak membuat objek di dalamnya)
-- Diharapkan: schema_count = 1 dan object_count = 0. (Tidak memakai cast ::regnamespace
-- agar query memberi hasil, bukan error, bila schema ternyata tidak ada; schema_count
-- membedakan "schema kosong" dari "schema tidak ada".)
select (select count(*) from pg_namespace where nspname = 'internal')   as schema_count,
       (select count(*) from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'internal')
     + (select count(*) from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'internal')                                  as object_count;


-- V5a. Fungsi SECURITY DEFINER yang dapat dieksekusi role API — schema terekspos
--      (public, graphql_public) dan internal.
-- Kolom:
--   via_public      : PUBLIC memegang EXECUTE di ACL (termasuk ACL bawaan bila NULL)
--   explicit_grant  : role itu sendiri tercatat di ACL
--   schema_usage    : role punya USAGE pada schema fungsi (tanpa USAGE fungsi tidak
--                     dapat dirujuk; baris tetap ditampilkan agar pelanggaran D3 terlihat)
-- Diharapkan: tidak ada baris. Sebelum migration, staging memuat
--             public.rls_auto_enable() untuk anon, authenticated, dan service_role
--             (audit §7.1; service_role tidak dilaporkan advisor karena bukan role klien).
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


-- V5b. Fungsi SECURITY DEFINER di schema lain milik platform (auth, storage, realtime,
--      graphql, vault, extensions, ...). INVENTARIS, bukan lulus/gagal: dicatat sebagai
--      baseline staging dan dibandingkan pada migration berikutnya. Objek milik
--      supabase_admin berada di luar kendali migration (F2).
select n.nspname                                                   as schema,
       p.oid::regprocedure                                         as function,
       pg_get_userbyid(p.proowner)                                 as owner,
       string_agg(r.rolname, ', ' order by r.rolname)              as executable_by,
       bool_or(has_schema_privilege(r.oid, n.oid, 'USAGE'))        as any_schema_usage
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join pg_roles r
where p.prosecdef
  and n.nspname not in ('public', 'graphql_public', 'internal',
                        'pg_catalog', 'information_schema')
  and n.nspname !~ '^pg_'
  and r.rolname in ('anon', 'authenticated', 'service_role')
  and has_function_privilege(r.oid, p.oid, 'EXECUTE')
group by n.nspname, p.oid, p.proowner
order by schema, function;


-- V6. Riwayat migration (pelengkap list_migrations; README §4)
-- Diharapkan: satu baris dengan name = 'security_baseline'. Kolom statements
-- dibandingkan dengan isi file migration (README §4 "Kesamaan isi").
-- Catatan: tabel ini dibuat oleh tooling Supabase saat migration pertama dicatat.
-- Keberadaan dan format kolom statements untuk penerapan lewat MCP belum diketahui;
-- bila query ini error karena tabel/kolom tidak ada, catat apa adanya.
select version, name, statements
from supabase_migrations.schema_migrations
order by version;
