-- Pemeriksaan pasca-uji M1 (SELECT saja). Ganti :xid dengan xid dari pesan M1T_ROLLED_BACK.
-- Diharapkan: xact_status = 'aborted'; semua hitungan = 0; test_users = 0.
select pg_xact_status(:'xid'::xid8)                                   as xact_status,
       (select count(*) from public.families)                          as families,
       (select count(*) from public.family_members)                    as family_members,
       (select count(*) from public.owner_transfers)                   as owner_transfers,
       (select count(*) from public.devices)                           as devices,
       (select count(*) from public.family_settings)                   as family_settings,
       (select count(*) from auth.users
         where id::text like '00000000-0000-4000-8000-00000000a00_')   as test_users,
       (select count(*) from auth.users)                               as auth_users_total;
