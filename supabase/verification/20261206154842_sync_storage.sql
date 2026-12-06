-- =============================================================================
-- Verifikasi : migration 20261206154842_sync_storage.sql (M3)
-- BUKAN migration. Jangan diterapkan dengan apply_migration atau db push.
-- Isi file ini hanya SELECT (read-only), dijalankan setelah migration
-- diterapkan ke staging (supabase/README.md §5; A4.1 §3.2 G1–G6; M3 §12.1).
--
-- PREFIX SEMENTARA: 20261206154842. Bila server memberi versi lain, nama file
-- ini, nama file migration, dan rujukan di header ikut diganti (README
-- langkah 5).
--
-- Setiap blok mencantumkan HASIL YANG DIHARAPKAN. Hasil yang tidak cocok
-- berarti migration belum dianggap selesai (README §3 langkah 7).
--
-- Konvensi pemeriksaan hak akses (sama dengan A3, M1, M2):
--   * PUBLIC TIDAK diperiksa dengan has_*_privilege(). Hak PUBLIC dibaca langsung
--     dari ACL dengan aclexplode(), grantee = 0.
--   * ACL NULL berarti "hak bawaan", bukan "tanpa hak". ACL selalu dibaca sebagai
--     coalesce(<acl>, acldefault(<jenis>, <pemilik>)).
--   * anon, authenticated, service_role diperiksa sebagai hak efektif
--     (has_*_privilege) DAN grant eksplisit di ACL.
--
-- Blok V15 memanggil fungsi internal M3 yang STABLE/IMMUTABLE (tanpa efek
-- samping); dijalankan sebagai postgres. Tidak ada INSERT/UPDATE/DELETE/DDL.
--
-- Cakupan: katalog M3 (M3 §12.1 V1–V12) dan bukti bahwa objek A3/M1/M2 tidak
-- berubah. Uji perilaku ada di
-- supabase/tests/staging/20261206154842_sync_storage_behavior.sql.
-- =============================================================================


-- V0. Versi server
-- Diharapkan: server_version_num = 170012 (kontrak hash v1, A4.1 §7.2.3).
select current_setting('server_version_num') as server_version_num;


-- V1a. Ketiga tabel M3: lokasi, pemilik, RLS aktif, tanpa FORCE RLS (M3 §12.1 V1)
-- Diharapkan: 3 baris
--   internal.applied_mutations, public.audit_log, public.records;
--   relkind 'r'; owner postgres; relrowsecurity = true; relforcerowsecurity = false.
select n.nspname,
       c.relname,
       c.relkind,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname in ('records', 'audit_log'))
   or (n.nspname = 'internal' and c.relname = 'applied_mutations')
order by n.nspname, c.relname;


-- V1b. Tidak ada relasi lain di public dan internal selain objek M1, M2, M3
-- Diharapkan: TEPAT 2 baris, keduanya sequence identity (relkind 'S'):
--   internal.invitation_attempts_id_seq (M2), public.audit_log_id_seq (M3).
select n.nspname, c.relname, c.relkind
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  and not (n.nspname = 'public'
           and c.relname in ('families', 'family_members', 'owner_transfers',
                             'devices', 'family_settings', 'records', 'audit_log'))
  and not (n.nspname = 'internal'
           and c.relname in ('family_invitations', 'invitation_attempts',
                             'invitation_user_state', 'applied_mutations'))
order by n.nspname, c.relname;


-- V1c. RLS aktif di SEMUA tabel public dan internal (G1)
-- Diharapkan: 0 baris.
select n.nspname, c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by n.nspname, c.relname;


-- V2a. Definisi kolom (M3 §4; M3 §12.1 V2)
-- Diharapkan (44 baris):
--   records (15): family_id uuid NN; entity text NN; id text NN; data jsonb NULL;
--     version bigint NN; seq bigint NN; created_at timestamptz NN;
--     created_by uuid NN; created_device uuid NULL; updated_at timestamptz NN;
--     updated_by uuid NN; updated_device uuid NULL; deleted_at timestamptz NULL;
--     deleted_by uuid NULL; deleted_device uuid NULL.
--     TIDAK ADA default pada kolom mana pun (M3-Q3).
--   audit_log (15): id bigint NN identity 'a' (GENERATED ALWAYS), tanpa default;
--     family_id uuid NN; at timestamptz NN default now(); actor uuid NULL;
--     actor_kind text NN; device_id uuid NULL; mutation_id uuid NULL;
--     op text NN; entity text NN; record_id text NN; version bigint NULL;
--     before jsonb NULL; after jsonb NULL; note text NULL;
--     snapshot_purged_at timestamptz NULL. Default hanya pada "at".
--   applied_mutations (14): family_id uuid NN; mutation_id uuid NN;
--     device_id uuid NN; client_seq bigint NN; payload_hash bytea NN;
--     payload_hash_version smallint NN; entity text NN; record_id text NN;
--     status smallint NN; version bigint NULL; seq bigint NULL;
--     result_code text NULL; result_field text NULL;
--     applied_at timestamptz NN default now(). Default hanya pada applied_at.
--   Semua kolom generated = '' dan identity = '' kecuali audit_log.id.
select n.nspname || '.' || c.relname                   as table_name,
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
where ((n.nspname = 'public' and c.relname in ('records', 'audit_log'))
       or (n.nspname = 'internal' and c.relname = 'applied_mutations'))
  and a.attnum > 0
  and not a.attisdropped
order by table_name, a.attnum;


-- V2b. Jumlah kolom audit_log = 15 (syarat 8 trigger purge mencakup 12 kolom,
-- syarat 6–7 mencakup 3; M3 §6.4)
-- Diharapkan: 1 baris, n_columns = 15.
select count(*) as n_columns
from pg_attribute
where attrelid = 'public.audit_log'::regclass
  and attnum > 0
  and not attisdropped;


-- V3a. Constraint ketiga tabel (M3 §5; M3 §12.1 V3)
-- Diharapkan: 28 baris; semuanya convalidated = true, condeferrable = false,
-- condeferred = false. FK: confdeltype = 'a' (NO ACTION), confupdtype = 'a'.
--   records (11):
--     p records_pkey                PRIMARY KEY (family_id, entity, id)
--     u records_family_seq_key      UNIQUE (family_id, seq)
--     f records_family_id_fkey      FOREIGN KEY (family_id) REFERENCES families(id)
--     c records_entity_valid        entity = ANY (12 entity)
--     c records_id_format           id ~ '^[A-Za-z0-9_-]{1,64}$'
--     c records_profile_id          entity <> 'profile' OR id = 'main'
--     c records_setting_id          entity <> 'setting' OR id = ANY (sleepTargetHours, sleepUseAgeRecommendation)
--     c records_version_positive    version >= 1
--     c records_tombstone_shape     (deleted_at IS NULL) = (data IS NOT NULL)
--     c records_data_identity       data IS NULL OR (jsonb_typeof(data) = 'object' AND CASE ... END)
--     c records_data_size           data IS NULL OR octet_length((data)::text) <= 65536
--   audit_log (5):
--     p audit_log_pkey              PRIMARY KEY (id)
--     f audit_log_family_id_fkey    FOREIGN KEY (family_id) REFERENCES families(id)
--     c audit_log_actor_kind_valid  actor_kind = ANY (user, admin, system)
--     c audit_log_note_length       note IS NULL OR char_length(note) <= 200
--     c audit_log_op_entity_valid   8 cabang (op, entity); owner_recovery → owner_transfer
--   applied_mutations (12):
--     p applied_mutations_pkey                       PRIMARY KEY (family_id, mutation_id)
--     u applied_mutations_device_seq                 UNIQUE (family_id, device_id, client_seq)
--     f applied_mutations_family_id_fkey             FOREIGN KEY (family_id) REFERENCES families(id)
--     c applied_mutations_client_seq_positive        client_seq > 0
--     c applied_mutations_payload_hash_length        octet_length(payload_hash) = 32
--     c applied_mutations_payload_hash_version_valid payload_hash_version = 1
--     c applied_mutations_entity_valid               entity = ANY (12 entity)
--     c applied_mutations_record_id_format           record_id ~ '^[A-Za-z0-9_-]{1,64}$'
--     c applied_mutations_status_range               status >= 1 AND status <= 4
--     c applied_mutations_result_code_format         result_code IS NULL OR ~ '^[a-z_]{1,40}$'
--     c applied_mutations_result_field_format        result_field IS NULL OR ~ '^[A-Za-z0-9_.\[\]]{1,64}$'
--     c applied_mutations_result_shape               5 cabang; noop hanya
--                                                    'noop_already_deleted';
--                                                    conflict: version_mismatch,
--                                                    deleted, not_deleted, not_found;
--                                                    invariant: sleep_active_exists
select n.nspname || '.' || c.relname as table_name,
       k.contype,
       k.conname,
       k.convalidated,
       k.condeferrable,
       k.condeferred,
       k.confdeltype,
       k.confupdtype,
       pg_get_constraintdef(k.oid)   as definition
from pg_constraint k
join pg_class c on c.oid = k.conrelid
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname in ('records', 'audit_log'))
   or (n.nspname = 'internal' and c.relname = 'applied_mutations')
order by table_name, k.contype, k.conname;


-- V3b. Tidak ada kode noop_identical di constraint mana pun (Q7 final, AMD-13)
-- Diharapkan: 0 baris.
select k.conrelid::regclass as table_name, k.conname
from pg_constraint k
where pg_get_constraintdef(k.oid) like '%noop_identical%';


-- V3c. Daftar tertutup handler check_violation M8 (M3 §8.4) ada semua sebagai
-- CHECK pada public.records, dan tidak ada CHECK records_* lain
-- Diharapkan: 8 baris dengan in_handler_list = true, tidak ada baris false:
--   records_data_identity, records_data_size, records_entity_valid,
--   records_id_format, records_profile_id, records_setting_id,
--   records_tombstone_shape, records_version_positive.
select k.conname,
       k.conname in ('records_entity_valid', 'records_id_format', 'records_profile_id',
                     'records_setting_id', 'records_data_identity', 'records_data_size',
                     'records_tombstone_shape', 'records_version_positive') as in_handler_list
from pg_constraint k
where k.conrelid = 'public.records'::regclass
  and k.contype = 'c'
order by k.conname;


-- V4. Index ketiga tabel (M3 §5; M3 §12.1 V4)
-- Diharapkan: 9 baris, semuanya indisvalid = true:
--   records_pkey            UNIQUE (family_id, entity, id)
--   records_family_seq_key  UNIQUE (family_id, seq)
--   one_active_sleep        UNIQUE (family_id) WHERE ((entity = 'sleep'::text)
--                           AND (deleted_at IS NULL) AND ((data ->> 'endAt'::text) IS NULL))
--   audit_log_pkey          UNIQUE (id)
--   audit_log_family_idx    (family_id, id DESC)
--   audit_log_deleted_idx   (family_id, entity, record_id, id DESC) WHERE (op = 'delete'::text)
--   audit_log_purge_idx     (id) WHERE ((before IS NOT NULL) OR (after IS NOT NULL))
--   applied_mutations_pkey        UNIQUE (family_id, mutation_id)
--   applied_mutations_device_seq  UNIQUE (family_id, device_id, client_seq)
select x.indrelid::regclass          as table_name,
       x.indexrelid::regclass        as index_name,
       x.indisunique,
       x.indisvalid,
       pg_get_indexdef(x.indexrelid) as definition
from pg_index x
join pg_class c on c.oid = x.indrelid
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname in ('records', 'audit_log'))
   or (n.nspname = 'internal' and c.relname = 'applied_mutations')
order by x.indrelid::regclass::text, x.indexrelid::regclass::text;


-- V4b. Sequence identity audit_log.id
-- Diharapkan: 1 baris: public.audit_log_id_seq, owner postgres,
-- seqtypid bigint, increment 1, cycle false.
select s.seqrelid::regclass          as sequence_name,
       pg_get_userbyid(c.relowner)   as owner,
       format_type(s.seqtypid, null) as type,
       s.seqincrement,
       s.seqcycle
from pg_sequence s
join pg_class c on c.oid = s.seqrelid
where s.seqrelid = 'public.audit_log_id_seq'::regclass;


-- V5a. Privilege tabel per role API: hak efektif (G1, G3; M3 §10)
-- Diharapkan: 9 baris (3 tabel × anon/authenticated/service_role). SEMUA kolom
-- false, KECUALI public.records / authenticated / select = true.
select c.oid::regclass                                     as table_name,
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
where ((n.nspname = 'public' and c.relname in ('records', 'audit_log'))
       or (n.nspname = 'internal' and c.relname = 'applied_mutations'))
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.oid::regclass::text, r.rolname;


-- V5b. ACL tabel dan sequence M3 secara eksplisit, termasuk PUBLIC
-- Diharapkan:
--   * audit_log, applied_mutations: hanya grantee postgres (8 hak: DELETE,
--     INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE);
--   * records: postgres (8 hak) + authenticated SELECT;
--   * audit_log_id_seq: hanya postgres (SELECT, UPDATE, USAGE).
--   TIDAK ada PUBLIC, anon, service_role; authenticated hanya SELECT pada records.
select c.oid::regclass                             as object_name,
       c.relkind,
       case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end    as grantee,
       a.privilege_type
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl,
                     acldefault((case when c.relkind = 'S' then 's' else 'r' end)::"char",
                                c.relowner))) a
where (n.nspname = 'public' and c.relname in ('records', 'audit_log', 'audit_log_id_seq'))
   or (n.nspname = 'internal' and c.relname = 'applied_mutations')
order by c.oid::regclass::text, 3, a.privilege_type;


-- V5c. Tidak ada privilege tingkat kolom di public dan internal
-- Diharapkan: 0 baris.
select n.nspname, c.relname, a.attname, a.attacl
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'internal')
  and a.attnum > 0
  and a.attacl is not null
order by n.nspname, c.relname, a.attname;


-- V5d. Pemindaian G1 menyeluruh: hak tabel role API di SEMUA tabel public dan
-- internal, selain SELECT authenticated pada lima tabel M1 dan public.records (§5)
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
                             'devices', 'family_settings', 'records'))
order by n.nspname, c.relname, r.rolname, p.priv;


-- V5e. Pemindaian sequence di public dan internal untuk role API (§3.2 langkah 6)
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


-- V6. Policy RLS di public dan internal (M3 §12.1 V6)
-- Diharapkan: TEPAT 6 baris: 5 policy M1 (public.*_select_member) dan
--   public.records records_select_member, permissive, roles {authenticated},
--   cmd SELECT, qual is_member(family_id), with_check NULL.
-- TIDAK ada policy pada audit_log, applied_mutations, atau tabel internal mana pun.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'internal')
order by schemaname, tablename, policyname;


-- V7a. Fungsi di public dan internal (M3 §12.1 V7)
-- Diharapkan: TEPAT 12 baris (6 M1 + 6 M3), semuanya pemilik postgres:
--   M1: internal.check_family_archived_sync(), internal.check_family_owner(),
--       internal.lock_family(uuid), internal.next_seq(uuid,integer),
--       public.is_member(uuid) [definer], public.is_owner(uuid) [definer];
--   M3: internal.applied_mutations_no_update(), internal.audit_log_guard(),
--       internal.audit_log_no_truncate(), internal.hash_v1_verified_server_versions(),
--       internal.mutation_hash_v1(text,text,text,bigint,jsonb),
--       internal.write_audit(uuid,text,text,text,text,bigint,jsonb,jsonb,text,uuid,uuid).
-- (public.rls_auto_enable() milik platform dikecualikan seperti di M1/M2.)
select n.nspname                   as schema,
       p.oid::regprocedure         as function,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'internal')
  and p.oid <> 'public.rls_auto_enable()'::regprocedure
order by n.nspname, p.proname;


-- V7b. Atribut fungsi M3 (M3 §6; AMD-12)
-- Diharapkan: 6 baris, semuanya owner postgres, prosecdef = false,
-- proconfig = {search_path=""}, proacl hanya postgres=X/postgres:
--   applied_mutations_no_update        plpgsql  v  strict f  parallel u  returns trigger
--   audit_log_guard                    plpgsql  v  strict f  parallel u  returns trigger
--   audit_log_no_truncate              plpgsql  v  strict f  parallel u  returns trigger
--   hash_v1_verified_server_versions   sql      i  strict f  parallel s  returns integer[]
--   mutation_hash_v1                   sql      s  strict f  parallel s  returns bytea
--   write_audit                        plpgsql  v  strict f  parallel u  returns bigint
select p.proname,
       l.lanname,
       p.provolatile,
       p.proisstrict,
       p.proparallel,
       format_type(p.prorettype, null) as returns,
       p.prosecdef,
       p.proconfig,
       p.proacl,
       pg_get_userbyid(p.proowner)     as owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_language l on l.oid = p.prolang
where n.nspname = 'internal'
  and p.proname in ('audit_log_guard', 'audit_log_no_truncate', 'applied_mutations_no_update',
                    'write_audit', 'mutation_hash_v1', 'hash_v1_verified_server_versions')
order by p.proname;


-- V7c. Parameter write_audit: 11, urutan tetap, tanpa default (AMD-3)
-- Diharapkan: 1 baris: pronargs = 11, pronargdefaults = 0,
--   args = p_family_id uuid, p_actor_kind text, p_op text, p_entity text,
--          p_record_id text, p_version bigint, p_before jsonb, p_after jsonb,
--          p_note text, p_device_id uuid, p_mutation_id uuid
select p.pronargs,
       p.pronargdefaults,
       pg_get_function_arguments(p.oid) as args
from pg_proc p
where p.oid = 'internal.write_audit(uuid,text,text,text,text,bigint,jsonb,jsonb,text,uuid,uuid)'::regprocedure;


-- V8. Trigger non-internal pada tabel M3 (M3 §12.1 V8)
-- Diharapkan: 3 baris, tgenabled = 'O':
--   audit_log         audit_log_append_only        BEFORE UPDATE OR DELETE FOR EACH ROW
--                     EXECUTE FUNCTION internal.audit_log_guard()
--   audit_log         audit_log_no_truncate        BEFORE TRUNCATE FOR EACH STATEMENT
--                     EXECUTE FUNCTION internal.audit_log_no_truncate()
--   applied_mutations applied_mutations_no_update  BEFORE UPDATE FOR EACH ROW
--                     EXECUTE FUNCTION internal.applied_mutations_no_update()
select t.tgrelid::regclass         as table_name,
       t.tgname,
       t.tgenabled,
       pg_get_triggerdef(t.oid)    as definition
from pg_trigger t
where t.tgrelid in ('public.records'::regclass, 'public.audit_log'::regclass,
                    'internal.applied_mutations'::regclass)
  and not t.tgisinternal
order by t.tgrelid::regclass::text, t.tgname;


-- V9a. ACL schema internal tidak berubah (D1, G3)
-- Diharapkan: 2 baris: postgres CREATE, postgres USAGE.
select case when a.grantee = 0 then 'PUBLIC'
            else pg_get_userbyid(a.grantee) end as grantee,
       a.privilege_type
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname = 'internal'
order by grantee, a.privilege_type;


-- V9b. Pemindaian katalog internal: semua objek milik postgres dan tanpa hak
-- EXECUTE/SELECT/USAGE efektif untuk role API (D4, G3)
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


-- V10. Allowlist SECURITY DEFINER (G4, §3.4)
-- Diharapkan: TEPAT 2 baris (tidak berubah dari M1/M2): public.is_member(uuid)
-- dan public.is_owner(uuid) untuk authenticated; via_public = false;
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


-- V11. Tidak ada tabel di publikasi realtime (G6, K14)
-- Diharapkan: 0 baris.
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
order by schemaname, tablename;


-- V12. Default privileges tidak diubah oleh M3 (pembanding A3, M1, M2)
-- Diharapkan: sama dengan hasil V10 M2:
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


-- V13. Tabel M1, M2, M3 kosong setelah migration
-- Diharapkan: semua hitungan 0 (staging belum punya data keluarga).
select (select count(*) from public.records)                 as records,
       (select count(*) from public.audit_log)               as audit_log,
       (select count(*) from internal.applied_mutations)     as applied_mutations,
       (select count(*) from public.families)                as families,
       (select count(*) from public.family_members)          as family_members,
       (select count(*) from internal.family_invitations)    as family_invitations;


-- V14. Riwayat migration dan hash isi (README §4; M3 §12.1 V11)
-- Diharapkan: 4 baris berurutan, n_statements = 1 untuk setiap baris:
--   20261206091344 security_baseline  sha256 c81421d72f19174fbb33d17378667d72b5f94cb8ad21c47e692ab478dd45133b
--   20261206122403 family_core        sha256 d13fd13a49aa8a8d9b677cb41caac5b670a0255a354d4f9fd888ccab9f037110
--   20261206131020 family_invitations sha256 7c1be2d41a1b999e9fb05d6d81b767ccb8a7b3724f94c38da9da40403fd6e9cb
--                                     (SHA-256 file M2 di Git)
--   <versi server> sync_storage       sha256 = SHA-256 file migration M3 yang disetujui
select version,
       name,
       cardinality(statements)                                                   as n_statements,
       encode(sha256(convert_to(array_to_string(statements, ''), 'UTF8')), 'hex') as statements_sha256
from supabase_migrations.schema_migrations
order by version;


-- V15. Kontrak hash v1 (M3 §6.1, §6.2; M3 §12.1 V9). Hanya memanggil fungsi
-- STABLE/IMMUTABLE; tidak menulis apa pun.
-- Diharapkan: 1 baris:
--   verified_versions = {170012}, verified_type = integer[],
--   version_listed = true,
--   hash_len = 32, hash_matches_oracle = true, hash_deterministic = true,
--   delete_null_is_json_null = true, key_order_independent = true,
--   one_vs_one_point_zero_differ = true.
-- Ini BUKAN vektor emas (vektor emas dibuat setelah M3 terverifikasi,
-- persetujuan terpisah, A4.1 §7.2.3 aturan 8).
with s as (
  select '{"id": "g1", "cm": 50.5, "date": "2026-12-06"}'::jsonb as d
)
select internal.hash_v1_verified_server_versions()                            as verified_versions,
       pg_typeof(internal.hash_v1_verified_server_versions())::text           as verified_type,
       current_setting('server_version_num')::integer
         = any (internal.hash_v1_verified_server_versions())                  as version_listed,
       octet_length(internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, s.d)) as hash_len,
       internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, s.d)
         = sha256(convert_to(('{"entity": "growth", "id": "g1", "op": "upsert", '
                              || '"base_version": 0, "data": ' || s.d::text || '}')::jsonb::text,
                             'UTF8'))                                          as hash_matches_oracle,
       internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, s.d)
         = internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, s.d)        as hash_deterministic,
       internal.mutation_hash_v1('growth', 'g1', 'delete', 3, null)
         = sha256(convert_to('{"id": "g1", "op": "delete", "data": null, "entity": "growth", '
                             || '"base_version": 3}', 'UTF8'))                as delete_null_is_json_null,
       internal.mutation_hash_v1('growth', 'g1', 'upsert', 0,
                                 '{"date": "2026-12-06", "cm": 50.5, "id": "g1"}'::jsonb)
         = internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, s.d)        as key_order_independent,
       internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1", "v": 1}'::jsonb)
         <> internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1", "v": 1.0}'::jsonb)
                                                                              as one_vs_one_point_zero_differ
from s;


-- V16. Objek M1 tidak berubah (sidik jari katalog, sama dengan V13 M2)
-- Diharapkan: n_parts = 119 (col 51, con 36, idx 12, trg 4, pol 5, tacl 5, fn 6)
-- dan m1_fingerprint = 'c4af270ff294c1a6aaf6723f7ab55cb1' (nilai V13 M2).
-- Catatan: tiga FK baru M3 → families menambah trigger RI internal
-- (tgisinternal = true) pada families; trigger internal tidak dihitung, dan
-- constraint FK itu tercatat pada tabel M3, bukan families.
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


-- V17. Objek M2 tidak berubah (sidik jari katalog)
-- Diharapkan: n_parts = 54 dan m2_fingerprint =
--   6456d1450126d6db064b0aee947d1cab. Nilai ini diambil read-only di staging
-- SEBELUM M3 diterapkan dan diperiksa kembali setelah M3; hasilnya identik.
-- Nilai lokal PostgreSQL 16 tidak dipakai sebagai pembanding staging.
with m2_tables as (
  select c.oid, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'internal'
    and c.relname in ('family_invitations','invitation_attempts','invitation_user_state')
), parts as (
  select 'col' as k, t.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod)
         || ':' || a.attnotnull::text || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '')
         || ':' || a.attidentity::text as v
  from m2_tables t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all
  select 'con', t.relname || '.' || k.conname || ':' || k.contype::text || ':' || k.condeferrable::text
         || ':' || k.condeferred::text || ':' || k.convalidated::text || ':' || pg_get_constraintdef(k.oid)
  from m2_tables t join pg_constraint k on k.conrelid = t.oid
  union all
  select 'idx', pg_get_indexdef(x.indexrelid) || ':' || x.indisvalid::text
  from m2_tables t join pg_index x on x.indrelid = t.oid
  union all
  select 'trg', pg_get_triggerdef(g.oid) || ':' || g.tgenabled::text
  from m2_tables t join pg_trigger g on g.tgrelid = t.oid and not g.tgisinternal
  union all
  select 'tacl', t.relname || ':' || coalesce(c.relacl::text, 'NULL') || ':' || c.relrowsecurity::text
         || ':' || c.relforcerowsecurity::text || ':' || pg_get_userbyid(c.relowner)
  from m2_tables t join pg_class c on c.oid = t.oid
  union all
  select 'seq', c.relname || ':' || coalesce(c.relacl::text, 'NULL') || ':' || pg_get_userbyid(c.relowner)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'internal' and c.relname = 'invitation_attempts_id_seq'
)
select count(*) as n_parts,
       count(*) filter (where k = 'col') as n_col,
       count(*) filter (where k = 'con') as n_con,
       count(*) filter (where k = 'idx') as n_idx,
       count(*) filter (where k = 'trg') as n_trg,
       count(*) filter (where k = 'tacl') as n_tacl,
       count(*) filter (where k = 'seq') as n_seq,
       md5(string_agg(k || '|' || v, E'\n' order by k, v collate "C")) as m2_fingerprint
from parts;


-- V18. Advisors (README §5 langkah 3; M3 §12.1 V12)
-- Bukan SQL: jalankan get_advisors security dan performance setelah penerapan.
-- Diharapkan: tidak ada temuan baru selain yang sudah diterima di laporan M1/M2.
-- Temuan yang mungkin muncul dan alasannya (dijelaskan di laporan M3):
--   * rls_enabled_no_policy untuk public.audit_log dan internal.applied_mutations
--     → disengaja (K5, G1: tanpa policy = semua ditolak).
