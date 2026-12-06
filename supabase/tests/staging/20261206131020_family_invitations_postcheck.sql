-- Pemeriksaan pasca-uji M2 (SELECT saja). Ganti :xid dengan xid dari pesan M2T_ROLLED_BACK.
-- PREFIX SEMENTARA: 20261206131020 (ikut diganti bila versi server berbeda).
-- Diharapkan: xact_status = 'aborted'; semua hitungan tabel M1/M2 = 0; test_users = 0;
--             test_families = 0; test_state_rows = 0.
-- Catatan: nilai sequence internal.invitation_attempts_id_seq tidak ikut di-rollback
-- (sifat sequence PostgreSQL); itu bukan data uji dan tidak diperiksa di sini.
select pg_xact_status(:'xid'::xid8)                                      as xact_status,
       (select count(*) from internal.family_invitations)                 as family_invitations,
       (select count(*) from internal.invitation_attempts)                as invitation_attempts,
       (select count(*) from internal.invitation_user_state)              as invitation_user_state,
       (select count(*) from internal.invitation_user_state
         where user_id::text like '00000000-0000-4000-8000-00000000b00_'
            or user_id = '00000000-0000-4000-8000-00000000efff')          as test_state_rows,
       (select count(*) from public.families)                             as families,
       (select count(*) from public.families
         where id::text like '00000000-0000-4000-8000-00000000e00_')      as test_families,
       (select count(*) from public.family_members)                       as family_members,
       (select count(*) from public.owner_transfers)                      as owner_transfers,
       (select count(*) from public.devices)                              as devices,
       (select count(*) from public.family_settings)                      as family_settings,
       (select count(*) from auth.users
         where id::text like '00000000-0000-4000-8000-00000000b00_')      as test_users,
       (select count(*) from auth.users)                                  as auth_users_total;
