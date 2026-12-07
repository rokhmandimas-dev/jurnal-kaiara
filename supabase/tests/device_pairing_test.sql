-- Tes perilaku migration device_pairing. Aman dijalankan di staging: seluruh blok
-- SELALU dibatalkan (RAISE di akhir), hasil dibaca dari pesan galat "RESULTS".
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ud uuid := gen_random_uuid(); ue uuid := gen_random_uuid();
  fa uuid; fb uuid; fc uuid;
  r jsonb; code text; code2 text; out text := ''; pass int := 0; fail int := 0; i int;
begin
  insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at, is_anonymous)
  select '00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', null, now(), now(), true
    from unnest(array[ua, ub, uc, ud, ue]) u;

  -- helper: as user
  perform set_config('request.jwt.claims', '{}', true);
  r := public.create_pair_code(gen_random_uuid());
  if r->>'code' = 'not_authenticated' then pass := pass + 1; else fail := fail + 1; out := out || ' P01:' || r; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  fa := (public.create_family('Keluarga A', 'Ayah', gen_random_uuid(), 'HP Ayah', 'android')->>'family_id')::uuid;
  r := public.create_pair_code(fa);
  code := r->>'code';
  if (r->>'ok')::boolean and length(code) = 8 and code ~ '^[2-9A-HJ-NP-Z]{8}$' then pass := pass + 1; else fail := fail + 1; out := out || ' P02:' || r; end if;
  r := public.create_pair_code(fa, 3);
  if r->>'code' = 'invalid_argument' then pass := pass + 1; else fail := fail + 1; out := out || ' P02b:' || r; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  r := public.create_pair_code(fa);
  if r->>'code' = 'not_member' then pass := pass + 1; else fail := fail + 1; out := out || ' P03:' || r; end if;

  -- B punya keluarga sendiri (satu-satunya anggota)
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  fb := (public.create_family('Keluarga B', 'Ibu', gen_random_uuid(), 'HP Ibu', 'android')->>'family_id')::uuid;
  r := public.join_with_pair_code('ZZZZZZZZ', 'Ibu', gen_random_uuid(), 'HP Ibu', 'android');
  if r->>'code' = 'code_invalid' then pass := pass + 1; else fail := fail + 1; out := out || ' P04:' || r; end if;
  r := public.join_with_pair_code(lower(substr(code,1,4) || '-' || substr(code,5)), 'Ibu', gen_random_uuid(), 'HP Ibu', 'android');
  if (r->>'ok')::boolean and (r->>'family_id')::uuid = fa and r->>'role' = 'member' and (r->>'archived_family_id')::uuid = fb then
    pass := pass + 1; else fail := fail + 1; out := out || ' P05:' || r; end if;
  if (select status from public.families where id = fb) = 'archived'
     and (select family_archived from public.family_members where family_id = fb and user_id = ub)
     and (select role from public.family_members where family_id = fb and user_id = ub) = 'owner' then
    pass := pass + 1; else fail := fail + 1; out := out || ' P06'; end if;
  if (select count(*) from public.family_members where family_id = fa and removed_at is null) = 2 then
    pass := pass + 1; else fail := fail + 1; out := out || ' P07'; end if;
  if exists (select 1 from public.audit_log where family_id = fb and op = 'family_archive') then
    pass := pass + 1; else fail := fail + 1; out := out || ' P08'; end if;
  -- B (anggota biasa) boleh membuat kode
  r := public.create_pair_code(fa);
  code2 := r->>'code';
  if (r->>'ok')::boolean then pass := pass + 1; else fail := fail + 1; out := out || ' P09:' || r; end if;
  -- B gabung lagi ke keluarga yang sama
  r := public.join_with_pair_code(code2, 'Ibu', gen_random_uuid(), 'Tablet Ibu', 'android');
  if (r->>'ok')::boolean and (r->>'already_member')::boolean then pass := pass + 1; else fail := fail + 1; out := out || ' P10:' || r; end if;

  -- C pakai kode yang sudah terpakai
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  r := public.join_with_pair_code(code, 'C', gen_random_uuid(), 'HP C');
  if r->>'code' = 'code_invalid' then pass := pass + 1; else fail := fail + 1; out := out || ' P11:' || r; end if;
  -- C owner keluarga FC dengan anggota D
  fc := (public.create_family('Keluarga C', 'C', gen_random_uuid(), 'HP C')->>'family_id')::uuid;
  code2 := public.create_pair_code(fc)->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  r := public.join_with_pair_code(code2, 'D', gen_random_uuid(), 'HP D');
  if (r->>'ok')::boolean and r->'archived_family_id' = 'null'::jsonb then pass := pass + 1; else fail := fail + 1; out := out || ' P12:' || r; end if;
  -- C (owner dengan anggota) tidak boleh pindah
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  code2 := public.create_pair_code(fa)->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  r := public.join_with_pair_code(code2, 'C', gen_random_uuid(), 'HP C');
  if r->>'code' = 'owner_has_members' and (select status from public.families where id = fc) = 'active'
     and exists (select 1 from public.family_members where family_id = fc and user_id = uc and removed_at is null and role = 'owner') then
    pass := pass + 1; else fail := fail + 1; out := out || ' P13:' || r; end if;
  -- D (anggota FC) pindah ke FA -> keluar dari FC, FC tetap aktif
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  r := public.join_with_pair_code(code2, 'D', gen_random_uuid(), 'HP D2');
  if (r->>'ok')::boolean and (r->>'left_family_id')::uuid = fc and (select status from public.families where id = fc) = 'active'
     and (select removed_at is not null from public.family_members where family_id = fc and user_id = ud)
     and not exists (select 1 from public.devices where family_id = fc and user_id = ud and retired_at is null) then
    pass := pass + 1; else fail := fail + 1; out := out || ' P14:' || r; end if;
  -- K3
  if (select count(*) from public.family_members where user_id = ud and removed_at is null and not family_archived) = 1
     and (select count(*) from public.family_members where user_id = ub and removed_at is null and not family_archived) = 1 then
    pass := pass + 1; else fail := fail + 1; out := out || ' P15'; end if;
  -- kode kedaluwarsa
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  code2 := public.create_pair_code(fa)->>'code';
  update internal.pair_codes set created_at = now() - interval '2 hours', expires_at = now() - interval '1 minute'
   where code_hash = internal.invite_code_hash(code2);
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  r := public.join_with_pair_code(code2, 'E', gen_random_uuid(), 'HP E');
  if r->>'code' = 'code_invalid' then pass := pass + 1; else fail := fail + 1; out := out || ' P16:' || r; end if;
  -- cooldown setelah 5 gagal (1 sudah tercatat di atas)
  for i in 1..4 loop r := public.join_with_pair_code('AAAAAAAA', 'E', gen_random_uuid(), 'HP E'); end loop;
  r := public.join_with_pair_code('AAAAAAAA', 'E', gen_random_uuid(), 'HP E');
  if r->>'code' = 'cooldown' and (r->>'retry_after')::int > 0 then pass := pass + 1; else fail := fail + 1; out := out || ' P17:' || r; end if;
  -- kode lama pembuat yang sama dibatalkan saat membuat kode baru
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  code := public.create_pair_code(fa)->>'code';
  code2 := public.create_pair_code(fa)->>'code';
  if (select revoked_at is not null from internal.pair_codes where code_hash = internal.invite_code_hash(code)) then
    pass := pass + 1; else fail := fail + 1; out := out || ' P18'; end if;
  -- keluarga terarsip: kode tidak bisa dibuat
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  r := public.create_pair_code(fb);
  if r->>'code' in ('family_archived', 'not_member') then pass := pass + 1; else fail := fail + 1; out := out || ' P19:' || r; end if;
  -- grant: anon tidak bisa eksekusi
  if not has_function_privilege('anon', 'public.join_with_pair_code(text,text,uuid,text,text)', 'execute')
     and not has_function_privilege('anon', 'public.create_pair_code(uuid,integer)', 'execute')
     and has_function_privilege('authenticated', 'public.join_with_pair_code(text,text,uuid,text,text)', 'execute')
     and not has_table_privilege('authenticated', 'internal.pair_codes', 'select') then
    pass := pass + 1; else fail := fail + 1; out := out || ' P20'; end if;

  raise exception 'RESULTS pass=% fail=% %', pass, fail, out;
end;
$$;
