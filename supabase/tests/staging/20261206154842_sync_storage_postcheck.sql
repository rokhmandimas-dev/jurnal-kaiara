-- Pemeriksaan pasca-uji M3 (SELECT saja).
-- :'xid' adalah substitusi variabel psql (mis. psql -v xid=1316 -f <file>), diisi
-- dengan xid dari pesan M3T_ROLLED_BACK. Supabase execute_sql tidak mengenal
-- variabel psql: ganti :'xid' dengan literal xid aktual, mis. '1316'::xid8.
-- VERSI MIGRATION FINAL: 20261206154842 (sync_storage).
-- Hasil staging 2026-12-07 (xid 1316): xact_status = aborted, semua hitungan 0,
-- audit_purge_setting NULL.
-- Diharapkan: xact_status = 'aborted'; semua hitungan = 0 (termasuk test_users,
--             test_families, test_records); audit_purge_setting = '' atau NULL.
-- Catatan: nilai sequence identity public.audit_log_id_seq yang terpakai oleh uji tidak
-- ikut di-rollback (sifat sequence PostgreSQL); itu bukan data uji dan tidak diperiksa.
select pg_xact_status(:'xid'::xid8)                                      as xact_status,
       (select count(*) from public.records)                              as records,
       (select count(*) from public.records
         where family_id::text like '00000000-0000-4000-8000-00000000f00_') as test_records,
       (select count(*) from public.audit_log)                            as audit_log,
       (select count(*) from internal.applied_mutations)                  as applied_mutations,
       (select count(*) from public.families)                             as families,
       (select count(*) from public.families
         where id::text like '00000000-0000-4000-8000-00000000f00_')      as test_families,
       (select count(*) from public.family_members)                       as family_members,
       (select count(*) from public.owner_transfers)                      as owner_transfers,
       (select count(*) from public.devices)                              as devices,
       (select count(*) from public.family_settings)                      as family_settings,
       (select count(*) from internal.family_invitations)                 as family_invitations,
       (select count(*) from auth.users
         where id::text like '00000000-0000-4000-8000-00000000c00_')      as test_users,
       (select count(*) from auth.users)                                  as auth_users_total,
       current_setting('app.audit_purge', true)                           as audit_purge_setting;
