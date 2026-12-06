-- =============================================================================
-- Uji perilaku M3 (sync_storage) — pola rollback yang sama dengan uji M1/M2
-- Target   : staging qndvbiwooqaqbsfixrqi SAJA, SETELAH M3 diterapkan dan
--            pemeriksaan katalog (file verifikasi M3) lulus.
-- Jalankan : SATU panggilan execute_sql berisi SELURUH file ini (satu statement DO).
-- Status   : SUDAH DIJALANKAN DI STAGING pada 2026-12-07 (PostgreSQL 17.12,
--            server_version_num 170012):
--            xid 1316, 207 PASS, 0 FAIL; postcheck: xact_status = aborted dan
--            semua hitungan 0. Sebelumnya dijalankan di database uji LOKAL
--            (PostgreSQL 16, stub platform Supabase): 207 PASS, 0 FAIL.
--            Lihat docs/cloud-sync/M3-STAGING-COMPLETION-REPORT.md.
--            Menjalankannya lagi membutuhkan persetujuan owner.
--
-- VERSI MIGRATION FINAL: 20261206154842 (sync_storage).
--
-- Cakupan: M3 hanya berisi SKEMA (M3 §1.1). File ini HANYA menguji perilaku
-- yang ditegakkan skema M3 (M3 §12.2):
--   * akses: role API terhadap records/audit_log/applied_mutations/fungsi internal;
--   * CHECK records satu kasus gagal per constraint, termasuk R-T5 (null-safety)
--     dan batas ukuran 65 536 byte;
--   * UNIQUE seq, one_active_sleep, PK;
--   * audit_log: 28 pasangan (op, entity) sah, pasangan salah, id eksplisit,
--     note, trigger append-only syarat 1–8, predikat purge M11 (§9.5);
--   * applied_mutations: setiap bentuk sah/tidak sah result_shape, termasuk
--     kasus NULL dan noop_identical (harus ditolak), FK, UNIQUE, trigger;
--   * write_audit; mutation_hash_v1; hash_v1_verified_server_versions;
--   * seq di tingkat skema: rollback savepoint mengembalikan last_seq (I4),
--     seq ganda ditolak, bentuk kueri pull tahan lubang, keadaan kosong.
-- TIDAK DIUJI dan TIDAK DIKLAIM (logika RPC M5/M8/M11): push_changes,
-- pull_changes, tabel keputusan §8.1, idempotensi D1–D4, guard hash + kanari,
-- validate_record, handler check_violation/unique_violation, purge terjadwal.
--
-- Jaminan rollback (sama dengan M1/M2):
--   * Seluruh uji di dalam SATU statement DO = satu transaksi.
--   * Statement DO SELALU diakhiri RAISE EXCEPTION (M3T_ROLLED_BACK ...), sehingga
--     semua perubahannya dibatalkan. Hasil uji dikirim lewat pesan exception itu.
--   * Setiap kasus berjalan dalam blok BEGIN ... EXCEPTION yang SELALU diakhiri
--     exception, sehingga data, SET LOCAL ROLE, dan set_config(..., true) di kasus
--     itu dibatalkan sebelum kasus berikutnya.
--   * xid transaksi dicatat di laporan; file postcheck membuktikan
--     pg_xact_status(xid) = 'aborted' dan tidak ada data uji tersisa.
--
-- Efek samping di luar transaksi: tidak ada DDL, NOTIFY, pg_net/http/dblink.
-- Nilai sequence identity public.audit_log_id_seq yang terpakai TIDAK ikut
-- di-rollback (sifat sequence PostgreSQL); ini jejak non-transaksional selain
-- nomor xid dan statistik tabel.
--
-- Catatan: now() konstan sepanjang transaksi.
-- =============================================================================
do $m3test$
declare
  c_expected_version constant text := '170012';
  A  constant uuid := '00000000-0000-4000-8000-00000000c001';  -- owner F1
  B  constant uuid := '00000000-0000-4000-8000-00000000c002';  -- member F1
  C  constant uuid := '00000000-0000-4000-8000-00000000c003';  -- owner F2
  D  constant uuid := '00000000-0000-4000-8000-00000000c004';  -- tanpa keluarga
  F1 constant uuid := '00000000-0000-4000-8000-00000000f001';
  F2 constant uuid := '00000000-0000-4000-8000-00000000f002';
  NX constant uuid := '00000000-0000-4000-8000-00000000ffff';  -- tidak ada di mana pun
  DV constant uuid := '00000000-0000-4000-8000-00000000d001';  -- device_id (tanpa FK)
  H32 constant bytea := decode(repeat('ab', 32), 'hex');
  -- INSERT records: $1 family, $2 entity, $3 id, $4 data, $5 version, $6 seq,
  -- $7 created_by/updated_by, $8 deleted_at
  q_rec constant text :=
    'insert into public.records (family_id, entity, id, data, version, seq, created_at, created_by, '
    || 'updated_at, updated_by, deleted_at) values ($1, $2, $3, $4, $5, $6, now(), $7, now(), $7, $8)';
  -- INSERT applied_mutations: $1 family, $2 mutation_id, $3 client_seq, $4 status,
  -- $5 version, $6 seq, $7 result_code, $8 result_field
  q_am constant text :=
    'insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash, '
    || 'payload_hash_version, entity, record_id, status, version, seq, result_code, result_field) '
    || 'values ($1, $2, ''00000000-0000-4000-8000-00000000d001'', $3, '
    || 'decode(repeat(''ab'', 32), ''hex''), 1, ''growth'', ''g1'', $4, $5, $6, $7, $8)';
  r      text[] := '{}';
  v      text;
  v_txt  text;
  v_xid  text;
  v_id   bigint;
  v_n    int;
  v_m    int;
  v_pad  int;
  v_i    int;
  rec    record;
  n_pass int;
  n_fail int;
begin
  -- ---------------------------------------------------------------------------
  -- P. Prakondisi (gagal = seluruh uji dibatalkan, tidak ada yang dijalankan)
  -- ---------------------------------------------------------------------------
  if current_setting('server_version_num') <> c_expected_version then
    raise exception 'M3T_ABORT P01 server_version_num % <> %',
      current_setting('server_version_num'), c_expected_version;
  end if;
  if current_user <> 'postgres' or current_setting('transaction_read_only') <> 'off' then
    raise exception 'M3T_ABORT P02 current_user=% read_only=%',
      current_user, current_setting('transaction_read_only');
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) then
    raise exception 'M3T_ABORT P03 auth.users punya trigger; uji dibatalkan (efek samping)';
  end if;
  if to_regclass('public.records') is null or to_regclass('public.audit_log') is null
     or to_regclass('internal.applied_mutations') is null
     or to_regprocedure('internal.write_audit(uuid,text,text,text,text,bigint,jsonb,jsonb,text,uuid,uuid)') is null
     or to_regprocedure('internal.mutation_hash_v1(text,text,text,bigint,jsonb)') is null
     or to_regprocedure('internal.hash_v1_verified_server_versions()') is null then
    raise exception 'M3T_ABORT P04 objek M3 belum lengkap';
  end if;
  if exists (select 1 from public.records) or exists (select 1 from public.audit_log)
     or exists (select 1 from internal.applied_mutations)
     or exists (select 1 from public.families) or exists (select 1 from public.family_members)
     or exists (select 1 from auth.users where id in (A, B, C, D)) then
    raise exception 'M3T_ABORT P05 tabel tidak kosong atau user uji sudah ada';
  end if;
  if coalesce(current_setting('app.audit_purge', true), '') <> '' then
    raise exception 'M3T_ABORT P06 app.audit_purge sudah terpasang di sesi ini';
  end if;

  v_xid := pg_current_xact_id()::text;

  -- ---------------------------------------------------------------------------
  -- Fixture (dibatalkan bersama seluruh statement):
  --   F1 active: A owner, B member;  F2 active: C owner;  D tanpa keluarga
  -- ---------------------------------------------------------------------------
  set constraints all deferred;
  insert into auth.users (id) values (A), (B), (C), (D);
  insert into public.families (id, name, created_by) values (F1, 'Uji M3 Satu', A), (F2, 'Uji M3 Dua', C);
  insert into public.family_members (family_id, user_id, role, display_name, seq) values
    (F1, A, 'owner',  'Ayah',  1),
    (F1, B, 'member', 'Ibu',   2),
    (F2, C, 'owner',  'Kakek', 1);
  set constraints all immediate;
  set constraints all deferred;

  -- ===========================================================================
  -- J. Simulasi JWT (sama dengan M1/M2)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := coalesce(auth.uid()::text, 'NULL') || '|' || current_user;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ' || A || '|authenticated' then 'PASS ' else 'FAIL ' end) || 'J01 klaim sub=A -> auth.uid()=A, role authenticated :: ' || v);

  -- ===========================================================================
  -- A. Akses dan isolasi keluarga (M3 §10, §12.2 "Akses")
  -- ===========================================================================
  -- A01–A03: RLS records_select_member. F1 punya 2 baris, F2 punya 1 baris.
  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g2', '{"id": "g2"}'::jsonb, 1::bigint, 2::bigint, A, null::timestamptz;
    execute q_rec using F2, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, C, null::timestamptz;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.records)::text || '|'
             || (select count(*) from public.records where family_id = F2)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 2|0' then 'PASS ' else 'FAIL ' end) || 'A01 anggota F1 (B) hanya melihat 2 baris F1, 0 baris F2 :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F2, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, C, null::timestamptz;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', D, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.records)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 0' then 'PASS ' else 'FAIL ' end) || 'A02 non-anggota (D) melihat 0 baris records :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F2, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, C, null::timestamptz;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', C, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select string_agg(family_id::text, ',') from public.records);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ' || F2 then 'PASS ' else 'FAIL ' end) || 'A03 anggota F2 (C) hanya melihat baris F2 :: ' || v);

  -- A04–A07: tulis records oleh authenticated ditolak privilege
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A04 authenticated (owner) INSERT records ditolak :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.records set version = 2 where family_id = F1;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A05 authenticated UPDATE records ditolak :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.records where family_id = F1;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A06 authenticated DELETE records ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    truncate public.records;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A07 authenticated TRUNCATE records ditolak :: ' || v);

  -- A08–A12: audit_log sama sekali tidak terjangkau role API (K5)
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform count(*) from public.audit_log;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'A08 authenticated SELECT audit_log ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'user', 'create', 'growth', 'g1');
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'A09 authenticated INSERT audit_log ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'system', 'family_create', 'family', F1::text);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.audit_log set note = 'x';
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'A10 authenticated UPDATE audit_log ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'system', 'family_create', 'family', F1::text);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.audit_log;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'A11 authenticated DELETE audit_log ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform nextval('public.audit_log_id_seq');
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for sequence audit_log_id_seq%' then 'PASS ' else 'FAIL ' end) || 'A12 authenticated nextval audit_log_id_seq ditolak :: ' || v);

  -- A13–A15: applied_mutations dan fungsi internal tidak terjangkau (D1)
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform count(*) from internal.applied_mutations;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'A13 authenticated SELECT applied_mutations ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform internal.write_audit(F1, 'user', 'create', 'growth', 'g1', 1, null, '{"id": "g1"}'::jsonb,
                                 null, DV, gen_random_uuid());
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'A14 authenticated memanggil internal.write_audit ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{}'::jsonb);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'A15 anon memanggil internal.mutation_hash_v1 ditolak :: ' || v);

  -- A16–A18: anon dan service_role tanpa grant tabel
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform count(*) from public.records;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A16 anon SELECT records ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform count(*) from public.records;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table records%' then 'PASS ' else 'FAIL ' end) || 'A17 service_role SELECT records ditolak (BYPASSRLS tidak menolong) :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform count(*) from public.audit_log;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'A18 service_role SELECT audit_log ditolak :: ' || v);

  -- ===========================================================================
  -- R. CHECK records (M3 §5.1; satu kasus gagal per constraint; R-T5)
  --    Setiap kasus gagal dirancang melanggar HANYA constraint yang diuji.
  -- ===========================================================================
  for rec in
    select * from (values
      ('R01', 'records_entity_valid',     'unknown',  'x1',               '{"id": "x1"}',                       1, null::timestamptz),
      ('R02', 'records_id_format',        'growth',   'a b',              '{"id": "a b"}',                      1, null),
      ('R03', 'records_id_format',        'growth',   repeat('a', 65),    '{"id": "' || repeat('a', 65) || '"}', 1, null),
      ('R04', 'records_profile_id',       'profile',  'p1',               '{"id": "p1"}',                       1, null),
      ('R05', 'records_setting_id',       'setting',  'theme',            '{"key": "theme", "value": 1}',       1, null),
      ('R06', 'records_version_positive', 'growth',   'g6',               '{"id": "g6"}',                       0, null),
      ('R07', 'records_tombstone_shape',  'growth',   'g7',               '{"id": "g7"}',                       2, now()),
      ('R08', 'records_tombstone_shape',  'growth',   'g8',               null,                                 1, null),
      ('R09', 'records_data_identity',    'growth',   'g9',               '{"cm": 50}',                         1, null),
      ('R10', 'records_data_identity',    'growth',   'g10',              '{"id": null}',                       1, null),
      ('R11', 'records_data_identity',    'growth',   '5',                '{"id": 5}',                          1, null),
      ('R12', 'records_data_identity',    'growth',   'id',               '["id"]',                             1, null),
      ('R13', 'records_data_identity',    'growth',   'g13',              '"g13"',                              1, null),
      ('R14', 'records_data_identity',    'setting',  'sleepTargetHours', '{"value": 8}',                       1, null),
      ('R15', 'records_data_identity',    'setting',  'sleepTargetHours', '{"key": 1, "value": 8}',             1, null),
      ('R16', 'records_data_identity',    'setting',  'sleepTargetHours', '{"id": "sleepTargetHours"}',         1, null),
      ('R17', 'records_data_identity',    'growth',   'g17',              '{"id": "g18"}',                      1, null),
      ('R18', 'records_data_identity',    'growth',   'g19',              '{"key": "g19"}',                     1, null)
    ) as t(code, con, entity, id, data, version, deleted_at)
  loop
    begin
      execute q_rec using F1, rec.entity, rec.id, rec.data::jsonb, rec.version::bigint, 1::bigint, A, rec.deleted_at;
      raise exception 'M3T_NO_ERROR';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    r := r || ((case when v like '23514 %"' || rec.con || '"%' then 'PASS ' else 'FAIL ' end)
               || rec.code || ' ' || rec.con || ' menolak entity=' || rec.entity || ' id=' || left(rec.id, 20)
               || ' data=' || coalesce(left(rec.data, 40), 'NULL') || ' :: ' || v);
  end loop;

  -- R19–R21: batas ukuran octet_length(data::text) <= 65536 (AMD-8)
  v_pad := 65536 - octet_length('{"p": "", "id": "s1"}'::jsonb::text);
  begin
    execute q_rec using F1, 'growth', 's1', jsonb_build_object('id', 's1', 'p', repeat('x', v_pad)),
                        1::bigint, 1::bigint, A, null::timestamptz;
    v_txt := (select octet_length(data::text)::text from public.records where family_id = F1 and id = 's1');
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 65536' then 'PASS ' else 'FAIL ' end) || 'R19 data tepat 65536 byte teks jsonb diterima :: ' || v);

  begin
    execute q_rec using F1, 'growth', 's1', jsonb_build_object('id', 's1', 'p', repeat('x', v_pad + 1)),
                        1::bigint, 1::bigint, A, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"records_data_size"%' then 'PASS ' else 'FAIL ' end) || 'R20 data 65537 byte ditolak records_data_size :: ' || v);

  -- 'é' = 2 byte UTF-8: jumlah karakter < 65536 tetapi byte > 65536 → ditolak
  begin
    execute q_rec using F1, 'growth', 's1', jsonb_build_object('id', 's1', 'p', repeat('é', v_pad / 2 + 1)),
                        1::bigint, 1::bigint, A, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"records_data_size"%' then 'PASS ' else 'FAIL ' end) || 'R21 batas dihitung byte UTF-8, bukan karakter :: ' || v);

  -- R22: satu baris sah untuk setiap entity (12) diterima
  begin
    v_n := 0;
    for rec in
      select * from (values
        ('profile', 'main', '{"id": "main", "name": "Kaiara"}'),
        ('growth', 'g1', '{"id": "g1"}'), ('meals', 'm1', '{"id": "m1"}'),
        ('recipes', 'rc1', '{"id": "rc1"}'), ('health', 'h1', '{"id": "h1"}'),
        ('vaccines', 'v1', '{"id": "v1"}'), ('milestones', 'ms1', '{"id": "ms1"}'),
        ('documents', 'd1', '{"id": "d1"}'), ('sleep', 'sl1', '{"id": "sl1", "endAt": "2026-12-06T01:00:00Z"}'),
        ('stools', 'st1', '{"id": "st1"}'), ('diapers', 'dp1', '{"id": "dp1"}'),
        ('setting', 'sleepUseAgeRecommendation', '{"key": "sleepUseAgeRecommendation", "value": true}')
      ) as t(entity, id, data)
    loop
      v_n := v_n + 1;
      execute q_rec using F1, rec.entity, rec.id, rec.data::jsonb, 1::bigint, v_n::bigint, A, null::timestamptz;
    end loop;
    v_txt := (select count(*) from public.records where family_id = F1)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 12' then 'PASS ' else 'FAIL ' end) || 'R22 satu baris sah untuk masing-masing 12 entity diterima :: ' || v);

  -- R23: tombstone sah (data NULL, deleted_* terisi) diterima
  begin
    insert into public.records (family_id, entity, id, data, version, seq, created_at, created_by,
                                updated_at, updated_by, deleted_at, deleted_by, deleted_device)
      values (F1, 'growth', 'g1', null, 2, 1, now(), A, now(), A, now(), A, DV);
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'R23 tombstone sah diterima :: ' || v);

  -- R24: FK family_id
  begin
    execute q_rec using NX, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %"records_family_id_fkey"%' then 'PASS ' else 'FAIL ' end) || 'R24 family_id tidak ada ditolak FK :: ' || v);

  -- R25: timestamp tanpa default (M3-Q3)
  begin
    insert into public.records (family_id, entity, id, data, version, seq, created_by, updated_at, updated_by)
      values (F1, 'growth', 'g1', '{"id": "g1"}', 1, 1, A, now(), A);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23502 %"created_at"%' then 'PASS ' else 'FAIL ' end) || 'R25 created_at tanpa default: NULL ditolak :: ' || v);

  -- R26: *_by tanpa FK ke auth.users, *_device nullable (M3-Q2)
  begin
    insert into public.records (family_id, entity, id, data, version, seq, created_at, created_by,
                                created_device, updated_at, updated_by, updated_device)
      values (F1, 'growth', 'g1', '{"id": "g1"}', 1, 1, now(), NX, null, now(), NX, null);
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'R26 created_by acak (tanpa FK) dan device NULL diterima :: ' || v);

  -- ===========================================================================
  -- X. UNIQUE seq, one_active_sleep, PK (M3 §5.1; AMD-6)
  -- ===========================================================================
  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 10::bigint, A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g2', '{"id": "g2"}'::jsonb, 1::bigint, 10::bigint, A, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %"records_family_seq_key"%' then 'PASS ' else 'FAIL ' end) || 'X01 seq ganda dalam satu keluarga ditolak :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 10::bigint, A, null::timestamptz;
    execute q_rec using F2, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 10::bigint, C, null::timestamptz;
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'X02 seq sama di keluarga lain diterima :: ' || v);

  begin
    execute q_rec using F1, 'sleep', 'sl1', '{"id": "sl1", "startAt": "2026-12-06T00:00:00Z"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F1, 'sleep', 'sl2', '{"id": "sl2", "startAt": "2026-12-06T00:05:00Z"}'::jsonb, 1::bigint, 2::bigint, B, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %"one_active_sleep"%' then 'PASS ' else 'FAIL ' end) || 'X03 dua sesi tidur aktif (dua perangkat) ditolak one_active_sleep :: ' || v);

  begin
    execute q_rec using F1, 'sleep', 'sl1', '{"id": "sl1", "startAt": "2026-12-06T00:00:00Z"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F1, 'sleep', 'sl2', '{"id": "sl2", "endAt": "2026-12-06T01:00:00Z"}'::jsonb, 1::bigint, 2::bigint, A, null::timestamptz;
    execute q_rec using F1, 'sleep', 'sl3', null::jsonb, 2::bigint, 3::bigint, A, now();
    execute q_rec using F2, 'sleep', 'sl1', '{"id": "sl1", "startAt": "2026-12-06T00:00:00Z"}'::jsonb, 1::bigint, 1::bigint, C, null::timestamptz;
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'X04 sleep aktif + sleep selesai + tombstone sleep + sleep aktif keluarga lain diterima :: ' || v);

  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 1::bigint, A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, 2::bigint, B, null::timestamptz;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %"records_pkey"%' then 'PASS ' else 'FAIL ' end) || 'X05 (family, entity, id) ganda ditolak records_pkey :: ' || v);

  -- ===========================================================================
  -- L. audit_log: pasangan (op, entity), id, note, actor_kind, FK (M3 §5.2)
  -- ===========================================================================
  for rec in
    select * from (values
      ('create', 'growth', 'media'), ('update', 'setting', 'settings'), ('delete', 'sleep', 'media'),
      ('restore', 'profile', 'family'),
      ('media_register', 'media', 'profile'), ('media_upload', 'media', 'profile'),
      ('media_not_uploadable', 'media', 'profile'), ('media_reupload', 'media', 'profile'),
      ('media_cloud_delete', 'media', 'profile'), ('media_cloud_delete_failed', 'media', 'profile'),
      ('family_create', 'family', 'member'), ('family_archive', 'family', 'member'),
      ('member_join', 'member', 'family'), ('member_remove', 'member', 'family'),
      ('member_leave', 'member', 'family'),
      ('invite_create', 'invitation', 'member'), ('invite_revoke', 'invitation', 'member'),
      ('invite_accept', 'invitation', 'member'), ('invite_accept_failed', 'invitation', 'member'),
      ('device_register', 'device', 'member'), ('device_retire', 'device', 'member'),
      ('settings_update', 'settings', 'setting'),
      ('owner_transfer_request', 'owner_transfer', 'family'), ('owner_transfer_cancel', 'owner_transfer', 'family'),
      ('owner_transfer_decline', 'owner_transfer', 'family'), ('owner_transfer_expire', 'owner_transfer', 'family'),
      ('owner_transfer_accept', 'owner_transfer', 'family'), ('owner_recovery', 'owner_transfer', 'family')
    ) as t(op, good_entity, bad_entity)
  loop
    begin
      insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
        values (F1, 'system', rec.op, rec.good_entity, 'x1');
      raise exception 'M3T_VAL ok';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end)
               || 'L01 pasangan sah (' || rec.op || ', ' || rec.good_entity || ') diterima :: ' || v);
    begin
      insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
        values (F1, 'system', rec.op, rec.bad_entity, 'x1');
      raise exception 'M3T_NO_ERROR';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    r := r || ((case when v like '23514 %"audit_log_op_entity_valid"%' then 'PASS ' else 'FAIL ' end)
               || 'L02 pasangan salah (' || rec.op || ', ' || rec.bad_entity || ') ditolak :: ' || v);
  end loop;

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'system', 'noop_identical', 'growth', 'g1');
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"audit_log_op_entity_valid"%' then 'PASS ' else 'FAIL ' end) || 'L03 op tidak dikenal ditolak :: ' || v);

  begin
    insert into public.audit_log (id, family_id, actor_kind, op, entity, record_id)
      values (1, F1, 'system', 'family_create', 'family', F1::text);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '428C9 %' then 'PASS ' else 'FAIL ' end) || 'L04 id eksplisit ditolak (GENERATED ALWAYS) :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id, note)
      values (F1, 'system', 'family_create', 'family', F1::text, repeat('n', 201));
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"audit_log_note_length"%' then 'PASS ' else 'FAIL ' end) || 'L05 note 201 karakter ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id, note)
      values (F1, 'system', 'family_create', 'family', F1::text, repeat('n', 200));
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'L06 note 200 karakter diterima :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'owner', 'family_create', 'family', F1::text);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"audit_log_actor_kind_valid"%' then 'PASS ' else 'FAIL ' end) || 'L07 actor_kind tidak sah ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (NX, 'system', 'family_create', 'family', NX::text);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %"audit_log_family_id_fkey"%' then 'PASS ' else 'FAIL ' end) || 'L08 family_id tidak ada ditolak FK :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'system', 'family_create', 'family', F1::text)
      returning id into v_id;
    v_txt := (select (at = now())::text || '|' || (id = v_id)::text from public.audit_log where id = v_id);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true|true' then 'PASS ' else 'FAIL ' end) || 'L09 default at = now(), id dari identity :: ' || v);

  -- ===========================================================================
  -- T. Trigger append-only audit_log (A4.1 §4.8 syarat 1–8; M3 §6.4–§6.5, R-T6)
  --    Baris "lama" dibuat dengan at eksplisit oleh postgres (M3 §12.2).
  -- ===========================================================================
  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id, version, before, after)
      values (F1, 'system', 'delete', 'growth', 'g1', 2, '{"id": "g1"}', null) returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    delete from public.audit_log where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 audit_log append-only: DELETE ditolak%' then 'PASS ' else 'FAIL ' end) || 'T01 DELETE oleh postgres ditolak, walau flag purge aktif :: ' || v);

  begin
    insert into public.audit_log (family_id, actor_kind, op, entity, record_id)
      values (F1, 'system', 'family_create', 'family', F1::text);
    truncate public.audit_log;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 audit_log append-only: TRUNCATE ditolak%' then 'PASS ' else 'FAIL ' end) || 'T02 TRUNCATE oleh postgres ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}')
      returning id into v_id;
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 1: flag purge)%' then 'PASS ' else 'FAIL ' end) || 'T03 UPDATE tanpa flag purge ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.audit_log set before = null, after = null, snapshot_purged_at = now();
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for table audit_log%' then 'PASS ' else 'FAIL ' end) || 'T04 flag purge oleh authenticated tidak berguna (lapisan 1 privilege) :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '11 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 3: umur)%' then 'PASS ' else 'FAIL ' end) || 'T05 baris < 12 bulan ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, note)
      values (F1, now() - interval '13 months', 'user', 'invite_accept_failed', 'invitation', NX::text, 'email_mismatch')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 5: tanpa snapshot)%' then 'PASS ' else 'FAIL ' end) || 'T06 baris lama tanpa snapshot ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, snapshot_purged_at = now() where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 6: snapshot tidak dikosongkan)%' then 'PASS ' else 'FAIL ' end) || 'T07 hanya before dikosongkan ditolak :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 7: snapshot_purged_at kosong)%' then 'PASS ' else 'FAIL ' end) || 'T08 snapshot_purged_at tetap NULL ditolak :: ' || v);

  -- T09: setiap kolom metadata yang berubah ditolak (syarat 8), termasuk NULL→nilai
  for rec in
    select * from (values
      ('id', 'id = default'),
      ('family_id', 'family_id = ''00000000-0000-4000-8000-00000000f002'''),
      ('at', 'at = at - interval ''1 day'''),
      ('actor', 'actor = ''00000000-0000-4000-8000-00000000c001'''),
      ('actor_kind', 'actor_kind = ''admin'''),
      ('device_id', 'device_id = ''00000000-0000-4000-8000-00000000d001'''),
      ('mutation_id', 'mutation_id = ''00000000-0000-4000-8000-00000000d002'''),
      ('op', 'op = ''update'''),
      ('entity', 'entity = ''meals'''),
      ('record_id', 'record_id = ''g2'''),
      ('version', 'version = 99'),
      ('note', 'note = ''x''')
    ) as t(col, setexpr)
  loop
    begin
      insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, before)
        values (F1, now() - interval '13 months', 'system', 'delete', 'growth', 'g1', '{"id": "g1"}')
        returning id into v_id;
      perform set_config('app.audit_purge', 'on', true);
      execute format('update public.audit_log set before = null, after = null, snapshot_purged_at = now(), %s '
                     || 'where id = $1', rec.setexpr) using v_id;
      raise exception 'M3T_NO_ERROR';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    r := r || ((case when v like '23001 %(syarat 8: metadata berubah)%' then 'PASS ' else 'FAIL ' end)
               || 'T09 purge yang juga mengubah ' || rec.col || ' ditolak :: ' || v);
  end loop;

  begin
    insert into public.audit_log (family_id, at, actor, actor_kind, device_id, mutation_id, op, entity,
                                  record_id, version, before, after, note)
      values (F1, now() - interval '13 months', A, 'user', DV, NX, 'update', 'growth', 'g1', 3,
              '{"id": "g1", "cm": 50}', '{"id": "g1", "cm": 51}', null)
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() where id = v_id;
    v_txt := (select (before is null and after is null and snapshot_purged_at = now()
                      and actor = A and device_id = DV and mutation_id = NX and version = 3)::text
              from public.audit_log where id = v_id);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true' then 'PASS ' else 'FAIL ' end) || 'T10 purge sah diterima, metadata tetap :: ' || v);

  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before)
      values (F1, now() - interval '13 months', 'system', 'delete', 'growth', 'g1', 2, '{"id": "g1"}')
      returning id into v_id;
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() where id = v_id;
    update public.audit_log set before = null, after = null, snapshot_purged_at = now() + interval '1 second'
     where id = v_id;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 4: sudah dipurge)%' then 'PASS ' else 'FAIL ' end) || 'T11 purge kedua pada baris yang sama ditolak :: ' || v);

  -- T12: kontrak predikat purge M11 (M3 §9.5, AMD-10) pada campuran baris:
  --   2 baris lama bersnapshot, 1 baris lama tanpa snapshot, 1 baris muda bersnapshot.
  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after) values
      (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}'),
      (F1, now() - interval '14 months', 'system', 'delete', 'growth', 'g2', 3, '{"id": "g2"}', null),
      (F1, now() - interval '1 month',   'system', 'create', 'growth', 'g3', 1, null, '{"id": "g3"}');
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, note)
      values (F1, now() - interval '15 months', 'user', 'invite_accept_failed', 'invitation', NX::text, 'expired');
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now()
     where id in (select id from public.audit_log
                   where (before is not null or after is not null)
                     and snapshot_purged_at is null
                     and at < now() - interval '12 months'
                   order by id limit 5000 for update skip locked);
    get diagnostics v_n = row_count;
    v_txt := v_n::text || '|'
             || (select count(*) from public.audit_log where snapshot_purged_at is not null)::text || '|'
             || (select count(*) from public.audit_log where before is not null or after is not null)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 2|2|1' then 'PASS ' else 'FAIL ' end) || 'T12 predikat purge §9.5: hanya 2 baris lama bersnapshot dipurge, batch tidak gagal :: ' || v);

  -- T13: predikat lama sketsa P0V C.3 (usang) membuat seluruh batch gagal
  begin
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, version, before, after)
      values (F1, now() - interval '13 months', 'system', 'update', 'growth', 'g1', 2, '{"id": "g1"}', '{"id": "g1"}');
    insert into public.audit_log (family_id, at, actor_kind, op, entity, record_id, note)
      values (F1, now() - interval '15 months', 'user', 'invite_accept_failed', 'invitation', NX::text, 'expired');
    perform set_config('app.audit_purge', 'on', true);
    update public.audit_log set before = null, after = null, snapshot_purged_at = now()
     where id in (select id from public.audit_log
                   where at < now() - interval '12 months' and snapshot_purged_at is null
                   order by id limit 5000 for update skip locked);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 %(syarat 5: tanpa snapshot)%' then 'PASS ' else 'FAIL ' end) || 'T13 predikat usang P0V C.3 menggagalkan batch (alasan AMD-10) :: ' || v);

  -- ===========================================================================
  -- M. applied_mutations (A4.1 §4.9; M3 §5.3; AMD-4, AMD-13)
  --    M01: setiap bentuk sah diterima; M02: setiap bentuk tidak sah ditolak 23514,
  --    termasuk kombinasi NULL (R-T5) dan noop_identical.
  -- ===========================================================================
  v_i := 0;
  for rec in
    select * from (values
      ('applied, berubah v1 seq1',                 1, 1::bigint,  1::bigint,  null,                   null,                 true),
      ('applied noop_already_deleted v3',          1, 3,          null,       'noop_already_deleted', null,                 true),
      ('applied noop_already_deleted v0',          1, 0,          null,       'noop_already_deleted', null,                 true),
      ('conflict version_mismatch',                2, 4,          null,       'version_mismatch',     null,                 true),
      ('conflict deleted',                         2, 4,          null,       'deleted',              null,                 true),
      ('conflict not_deleted',                     2, 4,          null,       'not_deleted',          null,                 true),
      ('conflict not_found v0',                    2, 0,          null,       'not_found',            null,                 true),
      ('rejected kode validator + field',          3, null,       null,       'invalid_type',         'data.cm',            true),
      ('rejected record_constraint + constraint',  3, null,       null,       'record_constraint',    'records_data_size',  true),
      ('rejected tanpa field',                     3, null,       null,       'missing_data',         null,                 true),
      ('invariant sleep_active_exists',            4, null,       null,       'sleep_active_exists',  null,                 true),
      ('noop_identical (dihapus, Q7)',             1, 3,          null,       'noop_identical',       null,                 false),
      ('status 1 version NULL, seq terisi',        1, null,       1,          null,                   null,                 false),
      ('status 1 noop version NULL',               1, null,       null,       'noop_already_deleted', null,                 false),
      ('status 1 berubah version 0',               1, 0,          1,          null,                   null,                 false),
      ('status 1 berubah seq 0',                   1, 1,          0,          null,                   null,                 false),
      ('status 1 berubah dengan result_code',      1, 2,          2,          'version_mismatch',     null,                 false),
      ('status 1 noop dengan seq',                 1, 3,          3,          'noop_already_deleted', null,                 false),
      ('status 1 dengan result_field',             1, 1,          1,          null,                   'x',                  false),
      ('status 1 tanpa seq dan tanpa kode',        1, 3,          null,       null,                   null,                 false),
      ('status 2 result_code NULL',                2, 4,          null,       null,                   null,                 false),
      ('status 2 version NULL',                    2, null,       null,       'version_mismatch',     null,                 false),
      ('status 2 version -1',                      2, -1,         null,       'not_found',            null,                 false),
      ('status 2 dengan seq',                      2, 4,          4,          'version_mismatch',     null,                 false),
      ('status 2 kode tidak dikenal',              2, 4,          null,       'mutation_id_reused',   null,                 false),
      ('status 2 kode noop_already_deleted',       2, 3,          null,       'noop_already_deleted', null,                 false),
      ('status 2 dengan result_field',             2, 4,          null,       'deleted',              'x',                  false),
      ('status 3 result_code NULL',                3, null,       null,       null,                   null,                 false),
      ('status 3 dengan version',                  3, 1,          null,       'invalid_type',         null,                 false),
      ('status 3 dengan seq',                      3, null,       1,          'invalid_type',         null,                 false),
      ('status 3 result_code huruf besar',         3, null,       null,       'Invalid',              null,                 false),
      ('status 3 result_field karakter tidak sah', 3, null,       null,       'invalid_type',         'data cm',            false),
      ('status 4 result_code NULL',                4, null,       null,       null,                   null,                 false),
      ('status 4 kode lain',                       4, null,       null,       'invalid_type',         null,                 false),
      ('status 4 dengan version',                  4, 1,          null,       'sleep_active_exists',  null,                 false),
      ('status 0',                                 0, null,       null,       'invalid_type',         null,                 false),
      ('status 5',                                 5, null,       null,       'invalid_type',         null,                 false)
    ) as t(label, status, version, seq, code, field, ok)
  loop
    v_i := v_i + 1;
    begin
      execute q_am using F1, gen_random_uuid(), v_i::bigint, rec.status::smallint, rec.version,
                         rec.seq, rec.code, rec.field;
      raise exception 'M3T_VAL ok';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    if rec.ok then
      r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end)
                 || 'M01 bentuk sah diterima: ' || rec.label || ' :: ' || v);
    elsif rec.code = 'noop_identical' then
      r := r || ((case when v like '23514 %"applied_mutations_result_shape"%' then 'PASS ' else 'FAIL ' end)
                 || 'M02 bentuk tidak sah ditolak: ' || rec.label || ' :: ' || v);
    else
      r := r || ((case when v like '23514 %' then 'PASS ' else 'FAIL ' end)
                 || 'M02 bentuk tidak sah ditolak: ' || rec.label || ' :: ' || v);
    end if;
  end loop;

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 0, H32, 1, 'growth', 'g1', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"applied_mutations_client_seq_positive"%' then 'PASS ' else 'FAIL ' end) || 'M03 client_seq 0 ditolak :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 1, decode(repeat('ab', 31), 'hex'), 1, 'growth', 'g1', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"applied_mutations_payload_hash_length"%' then 'PASS ' else 'FAIL ' end) || 'M04 payload_hash 31 byte ditolak :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 1, H32, 2, 'growth', 'g1', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"applied_mutations_payload_hash_version_valid"%' then 'PASS ' else 'FAIL ' end) || 'M05 payload_hash_version 2 ditolak :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 1, H32, 1, 'unknown', 'g1', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"applied_mutations_entity_valid"%' then 'PASS ' else 'FAIL ' end) || 'M06 entity tidak sah ditolak (alasan invalid_batch di M8) :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 1, H32, 1, 'growth', 'a b', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"applied_mutations_record_id_format"%' then 'PASS ' else 'FAIL ' end) || 'M07 record_id tidak sah ditolak :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (NX, gen_random_uuid(), DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %"applied_mutations_family_id_fkey"%' then 'PASS ' else 'FAIL ' end) || 'M08 family_id tidak ada ditolak FK (AMD-1) :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), NX, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    v_txt := (select (applied_at = now())::text from internal.applied_mutations where device_id = NX);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true' then 'PASS ' else 'FAIL ' end) || 'M09 device_id acak diterima (tanpa FK), applied_at default now() :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, NX, DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    update internal.applied_mutations set result_field = null where mutation_id = NX;
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23001 applied_mutations: UPDATE ditolak%' then 'PASS ' else 'FAIL ' end) || 'M10 UPDATE applied_mutations ditolak trigger (juga postgres) :: ' || v);

  -- M11–M13: idempotensi di tingkat skema (retry tidak bisa membuat baris kedua)
  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, NX, DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, NX, '00000000-0000-4000-8000-00000000d002', 7, H32, 1, 'growth', 'g1', 1, 2, 2);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %"applied_mutations_pkey"%' then 'PASS ' else 'FAIL ' end) || 'M11 mutation_id sama dari perangkat lain ditolak PK (idempotensi lintas perangkat) :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 5, H32, 1, 'growth', 'g1', 1, 1, 1);
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, gen_random_uuid(), DV, 5, H32, 1, 'growth', 'g2', 1, 1, 2);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %"applied_mutations_device_seq"%' then 'PASS ' else 'FAIL ' end) || 'M12 client_seq sama dari perangkat sama ditolak :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, NX, DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1),
             (F2, NX, DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    raise exception 'M3T_VAL ok';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ok' then 'PASS ' else 'FAIL ' end) || 'M13 mutation_id sama di keluarga lain diterima (kunci per keluarga) :: ' || v);

  begin
    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
      payload_hash_version, entity, record_id, status, version, seq)
      values (F1, NX, DV, 1, H32, 1, 'growth', 'g1', 1, 1, 1);
    delete from internal.applied_mutations where mutation_id = NX;
    get diagnostics v_n = row_count;
    raise exception 'M3T_VAL %', v_n;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 1' then 'PASS ' else 'FAIL ' end) || 'M14 DELETE oleh pemilik tidak diblokir trigger (sesuai M3 §6.6; tanpa grant DELETE) :: ' || v);

  -- ===========================================================================
  -- W. internal.write_audit (A4.1 §9; M3 §6.3; AMD-3)
  --    Dipanggil sebagai postgres (seperti dari RPC definer) dengan klaim JWT.
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    v_id := internal.write_audit(F1, 'user', 'update', 'growth', 'g1', 2, '{"id": "g1"}'::jsonb,
                                 '{"id": "g1", "cm": 51}'::jsonb, null, DV, NX);
    v_txt := (select actor::text || '|' || actor_kind || '|' || device_id::text || '|' || mutation_id::text
                     || '|' || version::text || '|' || (at = now())::text
              from public.audit_log where id = v_id);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL ' || B || '|user|' || DV || '|' || NX || '|2|true' then 'PASS ' else 'FAIL ' end)
             || 'W01 op record: actor = auth.uid() dari JWT, device/mutation/version tersimpan, id dikembalikan :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    perform internal.write_audit(F1, 'user', 'update', 'growth', 'g1', 2, null, null, null, DV, NX);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = '42501 write_audit: no auth.uid() for user actor' then 'PASS ' else 'FAIL ' end) || 'W02 actor_kind user tanpa JWT ditolak :: ' || v);

  for rec in
    select * from (values
      ('device_id', null::uuid, NX, 2::bigint),
      ('mutation_id', DV, null::uuid, 2::bigint),
      ('version', DV, NX, null::bigint)
    ) as t(missing, dev, mut, ver)
  loop
    begin
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
      perform internal.write_audit(F1, 'user', 'delete', 'growth', 'g1', rec.ver, '{"id": "g1"}'::jsonb, null,
                                   null, rec.dev, rec.mut);
      raise exception 'M3T_NO_ERROR';
    exception when others then v := sqlstate || ' ' || sqlerrm; end;
    r := r || ((case when v like '22023 write_audit: op record wajib%' then 'PASS ' else 'FAIL ' end)
               || 'W03 op record tanpa ' || rec.missing || ' ditolak :: ' || v);
  end loop;

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    v_id := internal.write_audit(F1, 'admin', 'owner_recovery', 'owner_transfer', NX::text, null, null,
                                 '{"to": "c002"}'::jsonb, 'pemulihan admin', null, null);
    v_txt := (select coalesce(actor::text, 'NULL') || '|' || coalesce(device_id::text, 'NULL') || '|'
                     || coalesce(mutation_id::text, 'NULL') from public.audit_log where id = v_id);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL NULL|NULL|NULL' then 'PASS ' else 'FAIL ' end) || 'W04 op administratif admin dengan NULL diterima, actor NULL walau ada JWT :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    v_id := internal.write_audit(F1, 'system', 'owner_transfer_expire', 'owner_transfer', NX::text, null,
                                 null, null, null, null, null);
    v_txt := (select coalesce(actor::text, 'NULL') from public.audit_log where id = v_id);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL NULL' then 'PASS ' else 'FAIL ' end) || 'W05 system tanpa JWT diterima, actor NULL :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    perform internal.write_audit(F1, 'user', 'update', 'settings', 'x', 2, null, null, null, DV, NX);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"audit_log_op_entity_valid"%' then 'PASS ' else 'FAIL ' end) || 'W06 pasangan (update, settings) lewat write_audit ditolak CHECK :: ' || v);

  begin
    perform internal.write_audit(F1, 'system', 'family_create', 'family', F1::text, null, null, null,
                                 repeat('n', 201), null, null);
    raise exception 'M3T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %"audit_log_note_length"%' then 'PASS ' else 'FAIL ' end) || 'W07 note > 200 lewat write_audit ditolak :: ' || v);

  -- ===========================================================================
  -- H. Kontrak hash v1 (A4.1 §7.2.3; M3 §6.1–§6.2). BUKAN vektor emas.
  -- ===========================================================================
  begin
    v_txt := (octet_length(internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1"}'::jsonb)))::text
             || '|' || (internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1"}'::jsonb)
                        = internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1"}'::jsonb))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 32|true' then 'PASS ' else 'FAIL ' end) || 'H01 hash 32 byte dan deterministik :: ' || v);

  begin
    v_txt := (internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{ "cm":50.5,"id":"g1" , "date":"2026-12-06"}'::jsonb)
              = internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1", "date": "2026-12-06", "cm": 50.5}'::jsonb))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true' then 'PASS ' else 'FAIL ' end) || 'H02 urutan key dan spasi tidak berpengaruh :: ' || v);

  begin
    v_txt := (internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1", "v": 1}'::jsonb)
              <> internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1", "v": 1.0}'::jsonb))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true' then 'PASS ' else 'FAIL ' end) || 'H03 angka 1 dan 1.0 berbeda (tanpa normalisasi angka) :: ' || v);

  begin
    v_txt := (internal.mutation_hash_v1('growth', 'g1', 'delete', 3, null)
              = sha256(convert_to('{"id": "g1", "op": "delete", "data": null, "entity": "growth", "base_version": 3}', 'UTF8')))::text
             || '|' || (internal.mutation_hash_v1('growth', 'g1', 'delete', 3, null)
                        = internal.mutation_hash_v1('growth', 'g1', 'delete', 3, 'null'::jsonb))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true|true' then 'PASS ' else 'FAIL ' end) || 'H04 data SQL NULL = JSON null; cocok dengan teks literal oracle (tidak STRICT) :: ' || v);

  begin
    v_txt := (internal.mutation_hash_v1('meals', 'm1', 'upsert', 4, '{"id": "m1", "menu": "bubur \"ayam\" \\ 😀 é"}'::jsonb)
              = sha256(convert_to(('{"entity": "meals", "id": "m1", "op": "upsert", "base_version": 4, "data": '
                                   || '{"id": "m1", "menu": "bubur \"ayam\" \\ 😀 é"}}')::jsonb::text, 'UTF8')))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true' then 'PASS ' else 'FAIL ' end) || 'H05 escape dan Unicode cocok dengan oracle kontrak :: ' || v);

  begin
    v_txt := (internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1"}'::jsonb)
              <> internal.mutation_hash_v1('growth', 'g1', 'upsert', 1, '{"id": "g1"}'::jsonb))::text
             || '|' || (internal.mutation_hash_v1('growth', 'g1', 'upsert', 0, '{"id": "g1"}'::jsonb)
                        <> internal.mutation_hash_v1('growth', 'g1', 'restore', 0, '{"id": "g1"}'::jsonb))::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL true|true' then 'PASS ' else 'FAIL ' end) || 'H06 base_version dan op ikut di-hash :: ' || v);

  begin
    v_txt := internal.hash_v1_verified_server_versions()::text || '|'
             || pg_typeof(internal.hash_v1_verified_server_versions())::text || '|'
             || (select provolatile::text from pg_proc
                  where oid = 'internal.mutation_hash_v1(text,text,text,bigint,jsonb)'::regprocedure);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL {170012}|integer[]|s' then 'PASS ' else 'FAIL ' end) || 'H07 daftar versi {170012} integer[]; mutation_hash_v1 STABLE :: ' || v);

  -- ===========================================================================
  -- Q. Seq dan pull di tingkat skema (I2, I4, I5; M3 §7). Bukan uji pull_changes.
  -- ===========================================================================
  begin
    perform internal.lock_family(F1);
    v_txt := (select last_seq::text from public.families where id = F1);
    begin
      execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, internal.next_seq(F1, 1), A, null::timestamptz;
      raise exception 'M3T_SAVEPOINT_ROLLBACK';
    exception when others then
      if sqlerrm <> 'M3T_SAVEPOINT_ROLLBACK' then raise; end if;
    end;
    v_txt := v_txt || '|' || (select last_seq::text from public.families where id = F1)
             || '|' || (select count(*) from public.records)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 0|0|0' then 'PASS ' else 'FAIL ' end) || 'Q01 rollback savepoint mengembalikan last_seq dan baris records (I4) :: ' || v);

  begin
    perform internal.lock_family(F1);
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 1::bigint, internal.next_seq(F1, 1), A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g2', '{"id": "g2"}'::jsonb, 1::bigint, internal.next_seq(F1, 1), B, null::timestamptz;
    v_txt := (select string_agg(seq::text, ',' order by seq) from public.records where family_id = F1)
             || '|' || (select last_seq::text from public.families where id = F1);
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 1,2|2' then 'PASS ' else 'FAIL ' end) || 'Q02 dua perangkat di bawah lock_family mendapat seq berurutan unik :: ' || v);

  -- Q03: kueri bentuk pull di atas records dengan lubang seq (I5) dan hw
  begin
    execute q_rec using F1, 'growth', 'g1', '{"id": "g1"}'::jsonb, 3::bigint, 7::bigint, A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g2', '{"id": "g2"}'::jsonb, 1::bigint, 2::bigint, A, null::timestamptz;
    execute q_rec using F1, 'growth', 'g3', null::jsonb, 2::bigint, 5::bigint, A, now();
    update public.families set last_seq = 9 where id = F1;
    v_txt := (select string_agg(seq::text, ',' order by seq) from public.records
               where family_id = F1 and seq > 0 and seq <= (select last_seq from public.families where id = F1))
             || '|' || coalesce((select string_agg(seq::text, ',' order by seq) from public.records
               where family_id = F1 and seq > 5 and seq <= 9), '-')
             || '|' || coalesce((select string_agg(seq::text, ',' order by seq) from public.records
               where family_id = F1 and seq > 7 and seq <= 9), '-');
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 2,5,7|7|-' then 'PASS ' else 'FAIL ' end) || 'Q03 rentang (since, hw] tahan lubang; tombstone ikut; rentang kosong mungkin :: ' || v);

  -- E01: keadaan kosong
  begin
    v_txt := (select count(*) from public.records where family_id = F1)::text || '|'
             || coalesce((select max(seq)::text from public.records where family_id = F1), 'NULL') || '|'
             || (select last_seq::text from public.families where id = F1) || '|'
             || (select count(*) from public.audit_log)::text || '|'
             || (select count(*) from internal.applied_mutations)::text;
    raise exception 'M3T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M3T_VAL 0|NULL|0|0|0' then 'PASS ' else 'FAIL ' end) || 'E01 keadaan kosong: tanpa baris, hw = 0, tidak ada sisa dari kasus sebelumnya :: ' || v);

  -- ---------------------------------------------------------------------------
  -- Akhir: role tidak bocor, flag purge tidak bocor, lalu SELALU batalkan.
  -- ---------------------------------------------------------------------------
  v_txt := current_user || '|' || coalesce(nullif(current_setting('request.jwt.claims', true), ''), 'EMPTY')
           || '|' || coalesce(nullif(current_setting('app.audit_purge', true), ''), 'EMPTY');
  r := r || ((case when v_txt = 'postgres|EMPTY|EMPTY' then 'PASS ' else 'FAIL ' end) || 'Z01 akhir uji: role postgres, klaim dan flag purge kosong :: ' || v_txt);

  select count(*) filter (where x like 'PASS %'), count(*) filter (where x like 'FAIL %')
    into n_pass, n_fail
    from unnest(r) as x;

  raise exception using
    errcode = 'P0001',
    message = format(E'M3T_ROLLED_BACK xid=%s server_version_num=%s pass=%s fail=%s\n%s',
                     v_xid, current_setting('server_version_num'), n_pass, n_fail,
                     array_to_string(r, E'\n'));
end
$m3test$;
