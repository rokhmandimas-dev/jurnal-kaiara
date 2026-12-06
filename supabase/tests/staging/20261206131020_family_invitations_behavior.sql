-- =============================================================================
-- Uji perilaku M2 (family_invitations) — pola rollback yang sama dengan uji M1
-- Target   : staging qndvbiwooqaqbsfixrqi SAJA, SETELAH M2 diterapkan dan
--            pemeriksaan katalog (file verifikasi M2) lulus.
-- Jalankan : SATU panggilan execute_sql berisi SELURUH file ini (satu statement DO).
-- Status   : BELUM PERNAH DIJALANKAN. Menjalankannya membutuhkan persetujuan
--            owner (pengecualian README §1 untuk M1 bersifat satu kali).
--
-- PREFIX SEMENTARA: 20261206131020 (ikut diganti bila versi server berbeda).
--
-- Cakupan: M2 hanya berisi SKEMA (§11). File ini HANYA menguji perilaku yang
-- ditegakkan skema M2:
--   * role API tidak bisa merujuk tabel/sequence M2 (D1, G1, G3);
--   * CHECK, UNIQUE, FK, NOT NULL, default, identity, termasuk konsistensi
--     default expires_at dengan created_at;
--   * keadaan yang ditolak skema (diterima sekaligus dicabut) dan keadaan yang
--     sengaja TIDAK ditolak skema (dua undangan terbuka ke email yang sama);
--   * objek M1 tetap bekerja.
-- TIDAK DIUJI dan TIDAK DIKLAIM di sini (semuanya logika RPC M6): rate limit A,
-- cooldown B/C, urutan pemeriksaan dan lock §4.3.2, pencocokan email Auth (K2),
-- larangan undangan aktif ganda per email, siklus hidup undangan lewat RPC,
-- dan audit percobaan.
--
-- Jaminan rollback (sama dengan M1):
--   * Seluruh uji berada di dalam SATU statement DO, jadi di dalam satu transaksi.
--   * Statement DO SELALU diakhiri RAISE EXCEPTION (M2T_ROLLED_BACK ...), sehingga
--     semua perubahannya dibatalkan, baik dalam transaksi implisit maupun
--     eksplisit. Hasil uji dikirim lewat pesan exception itu.
--   * Setiap kasus berjalan dalam blok BEGIN ... EXCEPTION (subtransaction) yang
--     SELALU diakhiri exception, sehingga data, SET LOCAL ROLE,
--     set_config(..., true), dan SET CONSTRAINTS di kasus itu dibatalkan sebelum
--     kasus berikutnya. Transaksi luar tidak pernah tertinggal dalam keadaan
--     aborted.
--   * xid transaksi dicatat di laporan; file postcheck membuktikan
--     pg_xact_status(xid) = 'aborted' dan tidak ada data uji tersisa.
--
-- Efek samping di luar transaksi: tidak ada DDL (event trigger tidak terpicu),
-- tidak ada NOTIFY, pg_net/http/dblink, auth.users tanpa trigger (diperiksa P03),
-- publikasi realtime kosong. Nilai sequence identity invitation_attempts_id_seq
-- yang terpakai TIDAK ikut di-rollback (sifat sequence PostgreSQL); ini jejak
-- non-transaksional selain nomor xid dan statistik tabel.
--
-- Catatan: now() konstan sepanjang transaksi; semua perhitungan waktu di bawah
-- relatif terhadap now() itu.
-- =============================================================================
do $m2test$
declare
  c_expected_version constant text := '170012';
  A  constant uuid := '00000000-0000-4000-8000-00000000b001';
  B  constant uuid := '00000000-0000-4000-8000-00000000b002';
  C  constant uuid := '00000000-0000-4000-8000-00000000b003';
  F1 constant uuid := '00000000-0000-4000-8000-00000000e001';
  F2 constant uuid := '00000000-0000-4000-8000-00000000e002';
  NX constant uuid := '00000000-0000-4000-8000-00000000efff';  -- tidak ada di mana pun
  H1 text := encode(sha256(convert_to('M2T-kode-1', 'UTF8')), 'hex');
  H2 text := encode(sha256(convert_to('M2T-kode-2', 'UTF8')), 'hex');
  H3 text := encode(sha256(convert_to('M2T-kode-3', 'UTF8')), 'hex');
  H4 text := encode(sha256(convert_to('M2T-kode-4', 'UTF8')), 'hex');
  r      text[] := '{}';
  v      text;
  v_txt  text;
  v_xid  text;
  v_id   uuid;
  n_pass int;
  n_fail int;
begin
  -- ---------------------------------------------------------------------------
  -- P. Prakondisi (gagal = seluruh uji dibatalkan, tidak ada yang dijalankan)
  -- ---------------------------------------------------------------------------
  if current_setting('server_version_num') <> c_expected_version then
    raise exception 'M2T_ABORT P01 server_version_num % <> %',
      current_setting('server_version_num'), c_expected_version;
  end if;
  if current_user <> 'postgres' or current_setting('transaction_read_only') <> 'off' then
    raise exception 'M2T_ABORT P02 current_user=% read_only=%',
      current_user, current_setting('transaction_read_only');
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) then
    raise exception 'M2T_ABORT P03 auth.users punya trigger; uji dibatalkan (efek samping)';
  end if;
  if to_regclass('internal.family_invitations') is null
     or to_regclass('internal.invitation_attempts') is null
     or to_regclass('internal.invitation_user_state') is null
     or to_regclass('internal.invitation_attempts_id_seq') is null
     or to_regclass('public.families') is null then
    raise exception 'M2T_ABORT P04 objek M1/M2 belum lengkap';
  end if;
  if exists (select 1 from internal.family_invitations) or exists (select 1 from internal.invitation_attempts)
     or exists (select 1 from internal.invitation_user_state)
     or exists (select 1 from public.families) or exists (select 1 from public.family_members)
     or exists (select 1 from auth.users where id in (A, B, C)) then
    raise exception 'M2T_ABORT P05 tabel M1/M2 tidak kosong atau user uji sudah ada';
  end if;

  v_xid := pg_current_xact_id()::text;

  -- ---------------------------------------------------------------------------
  -- Fixture (dibatalkan bersama seluruh statement):
  --   F1 active: A owner, B member;  F2 active: C owner
  -- ---------------------------------------------------------------------------
  set constraints all deferred;
  insert into auth.users (id) values (A), (B), (C);
  insert into public.families (id, name, created_by) values (F1, 'Uji M2 Satu', A), (F2, 'Uji M2 Dua', C);
  insert into public.family_members (family_id, user_id, role, display_name, seq) values
    (F1, A, 'owner',  'Ayah',  1),
    (F1, B, 'member', 'Ibu',   2),
    (F2, C, 'owner',  'Kakek', 1);
  set constraints all immediate;   -- fixture harus memenuhi semua invariant M1
  set constraints all deferred;

  -- ===========================================================================
  -- J. Simulasi JWT (sama dengan M1)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := coalesce(auth.uid()::text, 'NULL') || '|' || current_user;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL ' || A || '|authenticated' then 'PASS ' else 'FAIL ' end) || 'J01 klaim sub=A -> auth.uid()=A, role authenticated :: ' || v);

  -- ===========================================================================
  -- I. Pengguna tidak berhak: role API tidak bisa merujuk objek M2 (D1, G1, G3)
  -- ===========================================================================
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform count(*) from internal.family_invitations;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I01 authenticated (owner A) SELECT family_invitations ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'x@contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I02 authenticated INSERT family_invitations ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform count(*) from internal.invitation_attempts;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I03 authenticated SELECT invitation_attempts ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into internal.invitation_user_state (user_id) values (B);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I04 authenticated INSERT invitation_user_state ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update internal.invitation_user_state set fail_count = 0, cooldown_until = null where user_id = B;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I05 authenticated UPDATE invitation_user_state ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    truncate internal.invitation_attempts;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I06 authenticated TRUNCATE invitation_attempts ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform nextval('internal.invitation_attempts_id_seq');
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I07 authenticated nextval sequence identity ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform count(*) from internal.family_invitations;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I08 anon SELECT family_invitations ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    insert into internal.invitation_attempts (user_id, result, counted) values (B, 'invalid_code', true);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I09 anon INSERT invitation_attempts ditolak :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    perform count(*) from internal.family_invitations;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I10 service_role SELECT family_invitations ditolak (BYPASSRLS tidak menolong) :: ' || v);

  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    set local role service_role;
    delete from internal.invitation_user_state;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '42501 permission denied for schema internal%' then 'PASS ' else 'FAIL ' end) || 'I11 service_role DELETE invitation_user_state ditolak :: ' || v);

  -- ===========================================================================
  -- D. internal.family_invitations: default, CHECK, UNIQUE, FK
  -- ===========================================================================
  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A)
      returning role || '|' || mismatch_count || '|' || ((expires_at - created_at) = interval '72 hours')::text
                || '|' || (accepted_at is null and revoked_at is null and cooldown_until is null
                           and mismatch_window_start is null)::text
      into v_txt;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL member|0|true|true' then 'PASS ' else 'FAIL ' end) || 'D01 undangan baru: role member, mismatch 0, TTL default 72 jam, belum ada hasil :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, upper(H1), 'ibu@contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_code_hash_format%' then 'PASS ' else 'FAIL ' end) || 'D02 code_hash huruf besar ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, left(H1, 63), 'ibu@contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_code_hash_format%' then 'PASS ' else 'FAIL ' end) || 'D03 code_hash 63 karakter ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A);
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F2, H1, 'lain@contoh.id', C);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %family_invitations_code_hash_key%' then 'PASS ' else 'FAIL ' end) || 'D04 code_hash yang sama di keluarga lain ditolak UNIQUE :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'Ibu@Contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_invited_email_normalized%' then 'PASS ' else 'FAIL ' end) || 'D05 email huruf besar (belum ternormalisasi) ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, ' ibu@contoh.id ', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  -- Spasi tepi melanggar DUA CHECK (normalized dan format, karena [:space:] dilarang);
  -- PostgreSQL melaporkan salah satunya, jadi keduanya diterima sebagai PASS.
  r := r || ((case when v like '23514 %family_invitations_invited_email_normalized%'
                     or v like '23514 %family_invitations_invited_email_format%' then 'PASS ' else 'FAIL ' end) || 'D06 email dengan spasi tepi ditolak CHECK email :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, null, A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23502 %"invited_email"%' then 'PASS ' else 'FAIL ' end) || 'D07 invited_email NULL ditolak (K2) :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, repeat('a', 250) || '@b.co', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_invited_email_length%' then 'PASS ' else 'FAIL ' end) || 'D08 email 255 karakter ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'a@b@c', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_invited_email_format%' then 'PASS ' else 'FAIL ' end) || 'D09 email dengan dua @ ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu rumah@contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_invited_email_format%' then 'PASS ' else 'FAIL ' end) || 'D10 email dengan spasi di tengah ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by) values
      (F1, H1, 'a@b', A),
      (F1, H2, repeat('a', 249) || '@b.co', A);
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'D11 batas email 3 dan 254 karakter diterima :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, role, created_by)
      values (F1, H1, 'ibu@contoh.id', 'owner', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_role_valid%' then 'PASS ' else 'FAIL ' end) || 'D12 undangan role owner ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, expires_at)
      values (F1, H1, 'ibu@contoh.id', A, now());
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'D13 expires_at = created_at ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, expires_at)
      values (F1, H1, 'ibu@contoh.id', A, now() + interval '168 hours 1 second');
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'D14 TTL lebih dari 7 hari ditolak (K15) :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, expires_at) values
      (F1, H1, 'satu@contoh.id', A, now() + interval '168 hours'),
      (F1, H2, 'dua@contoh.id',  A, now() + interval '1 second');
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'D15 batas TTL tepat 168 jam dan 1 detik diterima :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by,
                                             accepted_by, accepted_at, revoked_by, revoked_at)
      values (F1, H1, 'ibu@contoh.id', A, B, now(), A, now());
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_single_outcome%' then 'PASS ' else 'FAIL ' end) || 'D16 diterima sekaligus dicabut ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, mismatch_count)
      values (F1, H1, 'ibu@contoh.id', A, 6);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_mismatch_count_range%' then 'PASS ' else 'FAIL ' end) || 'D17 mismatch_count 6 ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, mismatch_count)
      values (F1, H1, 'ibu@contoh.id', A, -1);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_mismatch_count_range%' then 'PASS ' else 'FAIL ' end) || 'D18 mismatch_count -1 ditolak :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (NX, H1, 'ibu@contoh.id', A);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %family_invitations_family_id_fkey%' then 'PASS ' else 'FAIL ' end) || 'D19 family_id yang tidak ada ditolak FK :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F2, H3, 'cucu@contoh.id', C);
    delete from public.family_members where family_id = F2;   -- pemeriksaan owner deferred, tidak terpicu di kasus ini
    delete from public.families where id = F2;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23503 %family_invitations_family_id_fkey%' then 'PASS ' else 'FAIL ' end) || 'D20 hapus keluarga yang punya undangan ditolak (NO ACTION) :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, mismatch_count)
      values (F1, H1, 'ibu@contoh.id', A, 5);
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'D21 mismatch_count 5 (batas) diterima :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A)
      returning (created_at = now())::text || '|' || (expires_at = created_at + interval '72 hours')::text
      into v_txt;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL true|true' then 'PASS ' else 'FAIL ' end) || 'D22 default created_at = now() dan expires_at = created_at + 72 jam tepat :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, created_at)
      values (F1, H1, 'ibu@contoh.id', A, now() - interval '100 hours');
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'D23 created_at eksplisit lama + expires_at default (selisih 172 jam) ditolak ttl_range :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, created_at)
      values (F1, H1, 'ibu@contoh.id', A, now() + interval '73 hours');
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_ttl_range%' then 'PASS ' else 'FAIL ' end) || 'D24 created_at eksplisit setelah expires_at default ditolak ttl_range :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, expires_at)
      values (F1, H1, 'ibu@contoh.id', A, now() + interval '1 microsecond');
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'D25 tanpa batas minimum: expires_at = created_at + 1 mikrodetik diterima :: ' || v);

  -- ===========================================================================
  -- L. Siklus hidup undangan yang bisa direpresentasikan skema
  -- ===========================================================================
  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A) returning id into v_id;
    update internal.family_invitations set accepted_by = B, accepted_at = now() where id = v_id;
    update internal.family_invitations set revoked_by = A, revoked_at = now() where id = v_id;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_single_outcome%' then 'PASS ' else 'FAIL ' end) || 'L01 undangan yang sudah dipakai tidak bisa dicabut :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A) returning id into v_id;
    update internal.family_invitations set revoked_by = A, revoked_at = now() where id = v_id;
    update internal.family_invitations set accepted_by = B, accepted_at = now() where id = v_id;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_invitations_single_outcome%' then 'PASS ' else 'FAIL ' end) || 'L02 undangan yang sudah dicabut tidak bisa diterima :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, created_at, expires_at)
      values (F1, H1, 'lama@contoh.id', A, now() - interval '100 hours', now() - interval '28 hours');
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'L03 skema menerima baris dengan expires_at di masa lalu (TTL 72 jam) :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, created_at, expires_at,
                                             accepted_by, accepted_at, revoked_by, revoked_at) values
      (F1, H1, 'aktif@contoh.id',   A, now(),                       now() + interval '72 hours', null, null, null, null),
      (F1, H2, 'dipakai@contoh.id', A, now(),                       now() + interval '72 hours', B,    now(), null, null),
      (F1, H3, 'dicabut@contoh.id', A, now(),                       now() + interval '72 hours', null, null, A,    now()),
      (F1, H4, 'lewat@contoh.id',   A, now() - interval '100 hours', now() - interval '28 hours', null, null, null, null);
    select (select count(*) from internal.family_invitations
             where family_id = F1 and accepted_at is null and revoked_at is null)::text
           || '|' ||
           (select count(*) from internal.family_invitations
             where family_id = F1 and accepted_at is null and revoked_at is null and expires_at > now())::text
           || '|' ||
           (select string_agg(invited_email || '=' ||
                     case when accepted_at is not null then 'accepted'
                          when revoked_at  is not null then 'revoked'
                          when expires_at <= now()     then 'expired'
                          else 'active' end, ',' order by invited_email)
              from internal.family_invitations where family_id = F1)
      into v_txt;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL 2|1|aktif@contoh.id=active,dicabut@contoh.id=revoked,dipakai@contoh.id=accepted,lewat@contoh.id=expired'
                   then 'PASS ' else 'FAIL ' end)
             || 'L04 skema dapat menyimpan baris belum dipakai, diterima, dicabut, dan lewat expires_at :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by) values
      (F1, H1, 'ibu@contoh.id', A),
      (F1, H2, 'ibu@contoh.id', A);
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'L05 index (family_id, invited_email) TIDAK UNIQUE: dua baris terbuka ke email sama diterima skema :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', NX);
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'L07 created_by tanpa FK (bukan kolom K19) :: ' || v);

  -- ===========================================================================
  -- A. internal.invitation_attempts
  -- ===========================================================================
  begin
    insert into internal.invitation_attempts (user_id, result, counted)
      values (B, 'invalid_code', true)
      returning (id > 0)::text || '|' || (attempted_at = now())::text || '|' || (invitation_id is null)::text
      into v_txt;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL true|true|true' then 'PASS ' else 'FAIL ' end) || 'A01 percobaan baru: id identity, attempted_at = now(), invitation_id opsional :: ' || v);

  begin
    insert into internal.invitation_attempts (id, user_id, result, counted) values (1, B, 'invalid_code', true);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '428C9 %' then 'PASS ' else 'FAIL ' end) || 'A02 id eksplisit ditolak (GENERATED ALWAYS) :: ' || v);

  begin
    insert into internal.invitation_attempts (user_id, result, counted) values (B, 'bruteforce', true);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %invitation_attempts_result_valid%' then 'PASS ' else 'FAIL ' end) || 'A03 result di luar daftar ditolak :: ' || v);

  begin
    insert into internal.invitation_attempts (user_id, result) values (B, 'invalid_code');
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23502 %"counted"%' then 'PASS ' else 'FAIL ' end) || 'A04 counted wajib diisi (tanpa default) :: ' || v);

  begin
    insert into internal.invitation_attempts (user_id, result, counted) values (null, 'invalid_code', true);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23502 %"user_id"%' then 'PASS ' else 'FAIL ' end) || 'A05 user_id wajib diisi :: ' || v);

  begin
    insert into internal.invitation_attempts (user_id, result, counted)
    select B, x, x not in ('rate_limited', 'cooldown')
      from unnest(array['accepted','invalid_code','email_mismatch','email_unverified','expired','revoked',
                        'used','family_archived','already_member','already_in_family','rate_limited','cooldown']) as x;
    select count(*)::text || '|' || count(*) filter (where counted)::text
      into v_txt from internal.invitation_attempts where user_id = B;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL 12|10' then 'PASS ' else 'FAIL ' end) || 'A06 ke-12 nilai result §4.3.1 diterima :: ' || v);

  begin
    insert into internal.invitation_attempts (user_id, invitation_id, result, counted)
      values (B, NX, 'email_mismatch', true);
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'A07 invitation_id tanpa FK (log keamanan) :: ' || v);

  -- ===========================================================================
  -- U. internal.invitation_user_state
  -- ===========================================================================
  begin
    insert into internal.invitation_user_state (user_id, updated_at) values (B, now())
      returning fail_count || '|' || suppressed_count
                || '|' || (fail_window_start is null and cooldown_until is null)::text
      into v_txt;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL 0|0|true' then 'PASS ' else 'FAIL ' end) || 'U01 state baru: default fail_count 0, suppressed_count 0 :: ' || v);

  begin
    insert into internal.invitation_user_state (user_id, updated_at) values (B, now());
    insert into internal.invitation_user_state (user_id, updated_at) values (B, now());
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23505 %invitation_user_state_pkey%' then 'PASS ' else 'FAIL ' end) || 'U02 satu baris per user (PK) :: ' || v);

  begin
    insert into internal.invitation_user_state (user_id, fail_count, updated_at) values (B, 6, now());
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %invitation_user_state_fail_count_range%' then 'PASS ' else 'FAIL ' end) || 'U04 fail_count 6 ditolak :: ' || v);

  begin
    insert into internal.invitation_user_state (user_id, fail_count, updated_at) values (B, -1, now());
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %invitation_user_state_fail_count_range%' then 'PASS ' else 'FAIL ' end) || 'U05 fail_count -1 ditolak :: ' || v);

  begin
    insert into internal.invitation_user_state (user_id, updated_at) values (NX, now());
    raise exception 'M2T_OK';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_OK' then 'PASS ' else 'FAIL ' end) || 'U07 user_id tanpa FK (§2) :: ' || v);

  begin
    insert into internal.invitation_user_state (user_id) values (B);
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23502 %"updated_at"%' then 'PASS ' else 'FAIL ' end) || 'U08 updated_at wajib diisi (tanpa default) :: ' || v);

  -- ===========================================================================
  -- X. Objek M1 tetap bekerja
  -- ===========================================================================
  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', B, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_txt := (select count(*) from public.family_members)::text || '|' || public.is_member(F1)::text
             || '|' || public.is_owner(F1)::text;
    raise exception 'M2T_VAL %', v_txt;
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v = 'P0001 M2T_VAL 2|true|false' then 'PASS ' else 'FAIL ' end) || 'X01 RLS dan is_member/is_owner M1 tidak terpengaruh :: ' || v);

  begin
    insert into internal.family_invitations (family_id, code_hash, invited_email, created_by)
      values (F1, H1, 'ibu@contoh.id', A);
    update public.family_members set role = 'member' where family_id = F1 and user_id = A;
    set constraints all immediate;
    raise exception 'M2T_NO_ERROR';
  exception when others then v := sqlstate || ' ' || sqlerrm; end;
  r := r || ((case when v like '23514 %family_owner_invariant%' then 'PASS ' else 'FAIL ' end) || 'X02 invariant satu owner M1 tetap berlaku :: ' || v);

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
    message = format(E'M2T_ROLLED_BACK xid=%s server_version_num=%s pass=%s fail=%s\n%s',
                     v_xid, current_setting('server_version_num'), n_pass, n_fail,
                     array_to_string(r, E'\n'));
end
$m2test$;
