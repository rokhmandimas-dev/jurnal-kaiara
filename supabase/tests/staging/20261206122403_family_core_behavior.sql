-- =============================================================================
-- Uji perilaku M1 (family_core) — pengecualian satu kali README §1 (disetujui owner)
-- Target   : staging qndvbiwooqaqbsfixrqi SAJA, SETELAH M1 diterapkan dan
--            pemeriksaan katalog (file verifikasi) lulus.
-- Jalankan : SATU panggilan execute_sql berisi SELURUH file ini (satu statement DO).
--
-- Jaminan rollback (tidak bergantung pada cara execute_sql membungkus query):
--   * Seluruh uji berada di dalam SATU statement DO, jadi di dalam satu transaksi.
--   * Statement DO SELALU diakhiri RAISE EXCEPTION (M1T_ROLLED_BACK ...). Statement
--     yang gagal tidak pernah meninggalkan efek: baik dalam transaksi implisit
--     maupun eksplisit, semua perubahannya dibatalkan. Hasil uji dikirim lewat
--     pesan exception itu.
--   * Setiap kasus berjalan dalam blok BEGIN ... EXCEPTION (subtransaction/
--     savepoint implisit) dan juga SELALU diakhiri exception, sehingga perubahan
--     data, SET LOCAL ROLE, set_config(..., true), dan SET CONSTRAINTS di kasus itu
--     dibatalkan sebelum kasus berikutnya. Transaksi luar tidak pernah tertinggal
--     dalam keadaan aborted.
--   * xid transaksi dicatat di laporan; pemeriksaan pasca-uji (file terpisah)
--     membuktikan pg_xact_status(xid) = 'aborted' dan tidak ada data uji tersisa.
--
-- Efek samping di luar transaksi: tidak ada. Tidak ada DDL (event trigger tidak
-- terpicu), tidak ada nextval, NOTIFY, pg_net/http/dblink (tidak terpasang),
-- auth.users tanpa trigger (diperiksa P03), publikasi realtime kosong. Satu-satunya
-- jejak non-transaksional adalah nomor xid yang terpakai dan statistik tabel.
--
-- Simulasi JWT: auth.uid() staging = coalesce(nullif(request.jwt.claim.sub,''),
-- request.jwt.claims->>'sub')::uuid. Setiap kasus authenticated mengosongkan
-- request.jwt.claim.sub dan mengisi request.jwt.claims seperti PostgREST
-- ({"sub": ..., "role": "authenticated"}), lalu SET LOCAL ROLE authenticated.
-- Kasus J01–J03 membuktikan simulasi ini benar.
--
-- Pengujian constraint deferred: perubahan dibuat dalam mode DEFERRED, lalu
-- SET CONSTRAINTS ALL IMMEDIATE memicu pemeriksaan yang sama dengan saat COMMIT.
-- =============================================================================
do $m1test$
declare
  c_expected_version constant text := '170012';
  -- UUID uji, ditandai jelas (tidak mungkin bentrok dengan user nyata)
  A  constant uuid := '00000000-0000-4000-8000-00000000a001';
  B  constant uuid := '00000000-0000-4000-8000-00000000a002';
  C  constant uuid := '00000000-0000-4000-8000-00000000a003';
  D  constant uuid := '00000000-0000-4000-8000-00000000a004';
  F1 constant uuid := '00000000-0000-4000-8000-00000000f001';
  F2 constant uuid := '00000000-0000-4000-8000-00000000f002';
  DV constant uuid := '00000000-0000-4000-8000-00000000d001';
  r      text[] := '{}';
  v      text;
  v_cnt  bigint;
  v_txt  text;
  v_xid  text;
  n_pass int;
  n_fail int;
begin
  -- ---------------------------------------------------------------------------
  -- P. Prakondisi (gagal = seluruh uji dibatalkan, tidak ada yang dijalankan)
  -- ---------------------------------------------------------------------------
  if current_setting('server_version_num') <> c_expected_version then
    raise exception 'M1T_ABORT P01 server_version_num % <> %',
      current_setting('server_version_num'), c_expected_version;
  end if;
  if current_user <> 'postgres' or current_setting('transaction_read_only') <> 'off' then
    raise exception 'M1T_ABORT P02 current_user=% read_only=%',
      current_user, current_setting('transaction_read_only');
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) then
    raise exception 'M1T_ABORT P03 auth.users punya trigger; uji dibatalkan (efek samping)';
  end if;
  if to_regclass('public.families') is null or to_regclass('public.family_members') is null
     or to_regclass('public.owner_transfers') is null or to_regclass('public.devices') is null
     or to_regclass('public.family_settings') is null
     or to_regprocedure('internal.next_seq(uuid,integer)') is null then
    raise exception 'M1T_ABORT P04 objek M1 belum lengkap';
  end if;
  if exists (select 1 from public.families) or exists (select 1 from public.family_members)
     or exists (select 1 from public.owner_transfers) or exists (select 1 from public.devices)
     or exists (select 1 from public.family_settings)
     or exists (select 1 from auth.users where id in (A, B, C, D)) then
    raise exception 'M1T_ABORT P05 tabel M1 tidak kosong atau user uji sudah ada';
  end if;

  v_xid := pg_current_xact_id()::text;

  -- ---------------------------------------------------------------------------
  -- Fixture (dibatalkan bersama seluruh statement):
  --   F1 active: A owner, B member, perangkat DV milik A, family_settings
  --   F2 active: C owner
  --   D: user tanpa keanggotaan
  -- ---------------------------------------------------------------------------
  set constraints all deferred;
  insert into auth.users (id) values (A), (B), (C), (D);
  insert into public.families (id, name, created_by) values (F1, 'Uji M1 Satu', A), (F2, 'Uji M1 Dua', C);
  insert into public.family_members (family_id, user_id, role, display_name, seq) values
    (F1, A, 'owner',  'Ayah',  1),
    (F1, B, 'member', 'Ibu',   2),
    (F2, C, 'owner',  'Kakek', 1);
  insert into public.devices (id, family_id, user_id, label, seq) values (DV, F1, A, 'HP Ayah', 3);
  insert into public.family_settings (family_id, seq) values (F1, 4);
  set constraints all immediate;   -- fixture harus memenuhi semua invariant
  set constraints all deferred;

  -- ===========================================================================
  -- J. Simulasi JWT (audit C2)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := coalesce(auth.uid()::text, 'NULL') || '|' || current_user;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL ' || A || '|authenticated' then 'PASS ' else 'FAIL ' end) || 'J01 klaim sub=A -> auth.uid()=A, role authenticated :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    set local role authenticated;
    v_txt := coalesce(auth.uid()::text, 'NULL');
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL NULL' then 'PASS ' else 'FAIL ' end) || 'J02 tanpa klaim -> auth.uid() NULL :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', C, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := coalesce(auth.uid()::text, 'NULL');
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL ' || C then 'PASS ' else 'FAIL ' end) || 'J03 ganti klaim ke C -> auth.uid()=C :: ' || v);

  v_txt := current_user || '|' || coalesce(nullif(current_setting('request.jwt.claims', true), ''), 'EMPTY');
  r := r || ((case when v_txt = 'postgres|EMPTY' then 'PASS ' else 'FAIL ' end) || 'J04 setelah kasus: role dan klaim kembali (tidak bocor) :: ' || v_txt);

  -- ===========================================================================
  -- G1. Tulis langsung sebagai authenticated ditolak privilege (§4.2.1)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.family_members (family_id, user_id, role, display_name, seq) values (F2, A, 'member', 'X', 9);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T01 authenticated INSERT family_members ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.family_members set display_name = 'X' where user_id = A;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T02 authenticated UPDATE family_members ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.families where id = F1;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T03 authenticated DELETE families ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    truncate public.devices;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T04 authenticated TRUNCATE devices ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.family_settings set retention_months = 2 where family_id = F1;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T05 authenticated UPDATE family_settings ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq)
      values (F1, A, B, 1, 'pending', 9);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T06 authenticated INSERT owner_transfers ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', D, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.families (name, created_by) values ('Liar', D);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T06b authenticated INSERT families ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.devices where id = DV;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T06c authenticated DELETE devices ditolak :: ' || v);

  -- ===========================================================================
  -- RLS dan recursion (§3.3)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) || '|' || string_agg(distinct family_id::text, ',') into v_txt from public.family_members;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 2|' || F1 then 'PASS ' else 'FAIL ' end) || 'T07 A select family_members: tanpa recursion, hanya F1 (2 baris) :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', C, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) || '|' || string_agg(id::text, ',') into v_txt from public.families;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 1|' || F2 then 'PASS ' else 'FAIL ' end) || 'T08 C select families: hanya F2 :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.devices) || '|' || (select count(*) from public.family_settings)
             || '|' || (select count(*) from public.owner_transfers) || '|' || (select count(*) from public.families);
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 1|1|0|1' then 'PASS ' else 'FAIL ' end) || 'T09 A select devices|settings|transfers|families: hanya F1 :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', C, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.devices) || '|' || (select count(*) from public.family_settings)
             || '|' || (select count(*) from public.family_members);
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 0|0|1' then 'PASS ' else 'FAIL ' end) || 'T09b C tidak melihat devices/settings F1, hanya dirinya di F2 :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    set local role authenticated;
    select count(*)::text into v_txt from public.family_members;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 0' then 'PASS ' else 'FAIL ' end) || 'T10 authenticated tanpa sub: 0 baris :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := public.is_member(F1)::text || '|' || public.is_member(F2)::text || '|' || public.is_owner(F1)::text;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL true|false|true' then 'PASS ' else 'FAIL ' end) || 'T11 A: is_member(F1)|is_member(F2)|is_owner(F1) :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := public.is_member(F1)::text || '|' || public.is_owner(F1)::text;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL true|false' then 'PASS ' else 'FAIL ' end) || 'T11b B (member): is_member(F1)|is_owner(F1) :: ' || v);

  begin
    update public.family_members set removed_at = now(), removed_by = A where family_id = F1 and user_id = B;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.family_members) || '|' || (select count(*) from public.families)
             || '|' || (select count(*) from public.devices) || '|' || public.is_member(F1)::text;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 0|0|0|false' then 'PASS ' else 'FAIL ' end) || 'T11c B dikeluarkan: tidak bisa membaca apa pun dari F1 :: ' || v);

  -- ===========================================================================
  -- anon dan service_role
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform count(*) from public.families;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T12 anon SELECT families ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform public.is_member(F1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for function%' then 'PASS ' else 'FAIL ' end) || 'T13 anon EXECUTE is_member ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform count(*) from public.family_members;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T14 service_role SELECT family_members ditolak (BYPASSRLS tidak menolong) :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform public.is_owner(F1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for function%' then 'PASS ' else 'FAIL ' end) || 'T15 service_role EXECUTE is_owner ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    insert into public.devices (id, family_id, user_id, label, seq) values (gen_random_uuid(), F1, A, 'X', 9);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table%' then 'PASS ' else 'FAIL ' end) || 'T15b service_role INSERT devices ditolak :: ' || v);

  -- ===========================================================================
  -- G3. internal tidak dapat dirujuk klien
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform internal.next_seq(F1, 1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'T16 authenticated internal.next_seq ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform internal.lock_family(F1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'T17 authenticated internal.lock_family ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform internal.next_seq(F1, 1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'T18 service_role internal.next_seq ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform internal.lock_family(F1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'T18b anon internal.lock_family ditolak :: ' || v);

  -- ===========================================================================
  -- lock_family / next_seq sebagai postgres (§7.1)
  -- ===========================================================================
  begin
    perform internal.lock_family(F1);
    v_txt := internal.next_seq(F1, 3)::text;
    v_txt := v_txt || '|' || internal.next_seq(F1, 1)::text;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 3|4' then 'PASS ' else 'FAIL ' end) || 'T19 next_seq(F1,3)=3 lalu next_seq(F1,1)=4 :: ' || v);

  begin
    perform internal.next_seq(F1, 0);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '22023 %' then 'PASS ' else 'FAIL ' end) || 'T20 next_seq n=0 ditolak :: ' || v);

  begin
    perform internal.next_seq('00000000-0000-4000-8000-00000000ffff'::uuid, 1);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like 'P0002 %' then 'PASS ' else 'FAIL ' end) || 'T21 next_seq keluarga tak ada ditolak :: ' || v);

  begin
    perform internal.lock_family(F1);
    select count(*)::text into v_txt from pg_locks
     where locktype = 'advisory' and pid = pg_backend_pid() and granted;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL 1' then 'PASS ' else 'FAIL ' end) || 'T22 lock_family memegang 1 advisory lock :: ' || v);

  -- ===========================================================================
  -- Satu owner aktif (RF-C). Kasus COMMIT diuji dengan SET CONSTRAINTS ALL IMMEDIATE.
  -- ===========================================================================
  begin
    update public.family_members set role = 'owner' where family_id = F1 and user_id = B;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %one_active_owner%' then 'PASS ' else 'FAIL ' end) || 'T23 owner kedua ditolak seketika :: ' || v);

  begin
    update public.family_members set role = 'member' where family_id = F1 and user_id = A;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'T24 keluarga tanpa owner (UPDATE) ditolak saat COMMIT :: ' || v);

  begin
    delete from public.family_members where family_id = F2 and user_id = C;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'T25 keluarga tanpa owner (DELETE) ditolak saat COMMIT :: ' || v);

  begin
    insert into public.families (name, created_by) values ('Tanpa Anggota', D);
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'T26 keluarga baru tanpa anggota ditolak saat COMMIT :: ' || v);

  begin
    update public.family_members set removed_at = now() where family_id = F1 and user_id = A;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_members_owner_not_removed%' then 'PASS ' else 'FAIL ' end) || 'T27 owner berstatus dikeluarkan ditolak CHECK :: ' || v);

  begin
    update public.family_members set role = 'member' where family_id = F1 and user_id = A;
    update public.family_members set role = 'owner'  where family_id = F1 and user_id = B;
    set constraints all immediate;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T28 pengalihan owner (turunkan dulu, naikkan) lolos pemeriksaan COMMIT :: ' || v);

  begin
    set constraints all immediate;
    update public.family_members set role = 'member' where family_id = F1 and user_id = A;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'T29 mode IMMEDIATE: tanpa owner ditolak di akhir statement :: ' || v);

  begin
    update public.family_members set role = 'member' where family_id = F1 and user_id = A;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T29b mode kembali DEFERRED setelah T29 di-rollback :: ' || v);

  -- ===========================================================================
  -- K3 (Q2)
  -- ===========================================================================
  begin
    insert into public.family_members (family_id, user_id, role, display_name, seq) values (F2, B, 'member', 'Ibu', 5);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %one_active_family_per_user%' then 'PASS ' else 'FAIL ' end) || 'T30 keanggotaan aktif kedua ditolak :: ' || v);

  begin
    insert into public.family_members (family_id, user_id, role, display_name, seq, removed_at)
      values (F2, B, 'member', 'Ibu', 5, now());
    set constraints all immediate;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T31 keanggotaan nonaktif di keluarga lain diterima :: ' || v);

  -- ===========================================================================
  -- Konsistensi family_archived (§4.2.1)
  -- ===========================================================================
  begin
    update public.family_members set family_archived = true where family_id = F1 and user_id = B;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'T32 family_archived=true di keluarga active ditolak saat COMMIT :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'T33 status archived tanpa menyalin family_archived ditolak :: ' || v);

  begin
    insert into public.family_members (family_id, user_id, role, display_name, seq, family_archived, removed_at)
      values (F2, D, 'member', 'X', 7, true, now());
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'T34 INSERT family_archived=true ke keluarga active ditolak :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    set constraints all immediate;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T35 arsip lengkap (status + salinan) lolos :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    insert into public.family_members (family_id, user_id, role, display_name, seq) values (F1, C, 'member', 'Kakek', 8);
    set constraints all immediate;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T36 setelah arsip, C boleh aktif di F1 (K3 tidak menghitung archived) :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    update public.family_members set role = 'member' where family_id = F2 and user_id = C;
    set constraints all immediate;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'T37 keluarga archived tidak diuji owner :: ' || v);

  begin
    update public.families set archived_at = now() where id = F1;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %families_archived_at_matches_status%' then 'PASS ' else 'FAIL ' end) || 'T38 archived_at tanpa status archived ditolak CHECK :: ' || v);

  -- ===========================================================================
  -- Perubahan kunci family_members (audit C1)
  -- ===========================================================================
  begin
    update public.family_members set family_id = F2 where family_id = F1 and user_id = B;
    set constraints all immediate;
    select count(*)::text into v_txt from public.family_members m join public.families f on f.id = m.family_id
     where m.family_archived <> (f.status = 'archived');
    if v_txt <> '0' then raise exception 'M1T_ASSERT mismatch=%', v_txt; end if;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'K01 pindah member F1->F2 (active->active): lolos, tidak ada baris tidak sinkron :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    update public.family_members set family_id = F2 where family_id = F1 and user_id = B;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'K02 pindah member ke keluarga archived dengan family_archived=false ditolak :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    update public.family_members set family_id = F1, role = 'member' where family_id = F2 and user_id = C;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'K03 pindah dari archived ke active dengan family_archived=true ditolak :: ' || v);

  begin
    update public.family_members set family_id = F2, role = 'member' where family_id = F1 and user_id = A;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'K04 pindah owner keluar dari F1: keluarga lama tanpa owner ditolak :: ' || v);

  begin
    update public.family_members set user_id = D where family_id = F1 and user_id = B;
    set constraints all immediate;
    select count(*)::text into v_txt from public.family_members m join public.families f on f.id = m.family_id
     where m.family_archived <> (f.status = 'archived');
    if v_txt <> '0' then raise exception 'M1T_ASSERT mismatch=%', v_txt; end if;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'K05 ubah user_id baris member: lolos dan tetap sinkron :: ' || v);

  begin
    update public.families set status = 'archived', archived_at = now() where id = F2;
    update public.family_members set family_archived = true where family_id = F2;
    update public.family_members set family_id = F2, family_archived = true where family_id = F1 and user_id = B;
    set constraints all immediate;
    select count(*)::text into v_txt from public.family_members m join public.families f on f.id = m.family_id
     where m.family_archived <> (f.status = 'archived');
    if v_txt <> '0' then raise exception 'M1T_ASSERT mismatch=%', v_txt; end if;
    raise exception 'M1T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_OK' then 'PASS ' else 'FAIL ' end) || 'K06 pindah ke archived dengan salinan benar: lolos, F1 tetap sinkron :: ' || v);

  begin
    update public.family_members set family_archived = true, family_id = F2 where family_id = F1 and user_id = B;
    set constraints all immediate;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_archived_out_of_sync%' then 'PASS ' else 'FAIL ' end) || 'K07 pindah ke keluarga active dengan family_archived=true ditolak :: ' || v);

  -- ===========================================================================
  -- CHECK lain dan K19
  -- ===========================================================================
  begin
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq, expires_at)
      values (F1, A, B, 1, 'pending', 9, now() + interval '169 hours');
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %owner_transfers_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'T39 TTL > 168 jam ditolak :: ' || v);

  begin
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq, expires_at)
      values (F1, A, B, 1, 'pending', 9, now() + interval '59 minutes');
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %owner_transfers_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'T40 TTL < 1 jam ditolak :: ' || v);

  begin
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq)
      values (F1, A, B, 1, 'pending', 9)
      returning ((expires_at - created_at) = interval '72 hours')::text into v_txt;
    raise exception 'M1T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M1T_VAL true' then 'PASS ' else 'FAIL ' end) || 'T41 default expires_at = created_at + 72 jam :: ' || v);

  begin
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq)
      values (F1, A, B, 1, 'pending', 9), (F1, A, C, 1, 'pending', 10);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %one_pending_transfer%' then 'PASS ' else 'FAIL ' end) || 'T42 pending kedua per keluarga ditolak :: ' || v);

  begin
    insert into public.owner_transfers (family_id, from_user, to_user, owner_epoch, status, seq)
      values (F1, A, A, 1, 'pending', 9);
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %owner_transfers_distinct_users%' then 'PASS ' else 'FAIL ' end) || 'T43 from_user = to_user ditolak :: ' || v);

  begin
    update public.family_settings set cloud_max_file_bytes = 52428801 where family_id = F1;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_settings_cloud_max_file_bytes_range%' then 'PASS ' else 'FAIL ' end) || 'T44 cloud_max_file_bytes > 50 MB ditolak :: ' || v);

  begin
    update public.family_settings set warn_ratio = 0.49 where family_id = F1;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_settings_warn_ratio_range%' then 'PASS ' else 'FAIL ' end) || 'T45 warn_ratio 0.49 ditolak :: ' || v);

  begin
    update public.devices set label = '' where id = DV;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %devices_label_length%' then 'PASS ' else 'FAIL ' end) || 'T46 label perangkat kosong ditolak :: ' || v);

  begin
    delete from auth.users where id = A;
    raise exception 'M1T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %' then 'PASS ' else 'FAIL ' end) || 'T47 K19: hapus auth.users anggota ditolak (RESTRICT) :: ' || v);

  -- ---------------------------------------------------------------------------
  -- Akhir: role tidak bocor, lalu SELALU batalkan seluruh statement.
  -- ---------------------------------------------------------------------------
  v_txt := current_user || '|' || coalesce(nullif(current_setting('request.jwt.claims', true), ''), 'EMPTY');
  r := r || ((case when v_txt = 'postgres|EMPTY' then 'PASS ' else 'FAIL ' end) || 'Z01 akhir uji: role postgres, klaim kosong :: ' || v_txt);

  select count(*) filter (where x like 'PASS %'), count(*) filter (where x like 'FAIL %')
    into n_pass, n_fail
    from unnest(r) as x;

  raise exception using
    errcode = 'P0001',
    message = format(E'M1T_ROLLED_BACK xid=%s server_version_num=%s pass=%s fail=%s\n%s',
                     v_xid, current_setting('server_version_num'), n_pass, n_fail,
                     array_to_string(r, E'\n'));
end
$m1test$;
