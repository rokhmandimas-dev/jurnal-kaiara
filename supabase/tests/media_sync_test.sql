-- Tes perilaku migration media_sync. Aman di staging: blok SELALU dibatalkan (RAISE di akhir).
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  da uuid := gen_random_uuid(); db uuid := gen_random_uuid();
  fa uuid; r jsonb; code text; path text; s0 bigint; s1 bigint;
  out text := ''; pass int := 0; fail int := 0;
  sha text := repeat('ab', 32);
begin
  insert into auth.users (instance_id, id, aud, role, created_at, updated_at, is_anonymous)
  select '00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', now(), now(), true
    from unnest(array[ua, ub, ux]) u;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  fa := (public.create_family('F', 'Ayah', da, 'HP A')->>'family_id')::uuid;
  code := public.create_pair_code(fa)->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.join_with_pair_code(code, 'Ibu', db, 'HP B');

  -- A mendaftarkan foto
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  s0 := (select last_seq from public.families where id = fa);
  r := public.register_media(fa, da, 'm-123', 'image', 'image/jpeg', 'foto.jpg', 1000, sha, now());
  path := r->>'storage_path';
  if (r->>'ok')::boolean and r->>'upload_state' = 'pending' and path = fa::text || '/m-123/1'
     and (select last_seq from public.families where id = fa) = s0 + 1 then pass := pass + 1; else fail := fail + 1; out := out || ' M01:' || r; end if;
  r := public.register_media(fa, da, 'm-123', 'image', 'image/jpeg', 'foto.jpg', 1000, sha, now());
  if (r->>'replayed')::boolean then pass := pass + 1; else fail := fail + 1; out := out || ' M02:' || r; end if;
  r := public.register_media(fa, da, 'm-123', 'image', 'image/jpeg', 'foto.jpg', 1000, repeat('cd', 32), now());
  if r->>'code' = 'media_conflict' then pass := pass + 1; else fail := fail + 1; out := out || ' M03:' || r; end if;
  r := public.register_media(fa, db, 'm-x', 'image', 'image/jpeg', 'x', 10, sha, now());
  if r->>'code' = 'unknown_device' then pass := pass + 1; else fail := fail + 1; out := out || ' M04:' || r; end if;
  r := public.register_media(fa, da, 'bad id!', 'image', 'image/jpeg', 'x', 10, sha, now());
  if r->>'code' = 'invalid_argument' then pass := pass + 1; else fail := fail + 1; out := out || ' M05:' || r; end if;
  r := public.register_media(fa, da, 'm-big', 'video', 'video/mp4', 'v.mp4', 60000000, sha, now());
  if r->>'upload_state' = 'not_uploadable' and (select not_uploadable_reason from public.media_objects where media_id = 'm-big') = 'too_large'
    then pass := pass + 1; else fail := fail + 1; out := out || ' M06:' || r; end if;
  -- policy helper
  if public.media_path_upload_allowed(path) and public.media_path_is_member(path)
     and not public.media_path_is_member('bukan-uuid/x') and not public.media_path_upload_allowed(fa::text || '/m-big/1')
    then pass := pass + 1; else fail := fail + 1; out := out || ' M07'; end if;
  -- konfirmasi sebelum objek ada
  r := public.confirm_media_upload(fa, da, 'm-123');
  if r->>'code' = 'object_missing' then pass := pass + 1; else fail := fail + 1; out := out || ' M08:' || r; end if;
  insert into storage.objects (bucket_id, name, owner, metadata) values ('family-media', path, ua, '{"size": 999}');
  r := public.confirm_media_upload(fa, da, 'm-123');
  if r->>'code' = 'size_mismatch' then pass := pass + 1; else fail := fail + 1; out := out || ' M09:' || r; end if;
  update storage.objects set metadata = '{"size": 1000}' where bucket_id = 'family-media' and name = path;
  -- B (anggota lain) yang mengonfirmasi pun boleh, tapi pakai perangkatnya sendiri
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  s1 := (select last_seq from public.families where id = fa);
  r := public.confirm_media_upload(fa, db, 'm-123');
  if (r->>'ok')::boolean and (select upload_state from public.media_objects where media_id = 'm-123') = 'uploaded'
     and (select seq from public.media_objects where media_id = 'm-123') = s1 + 1 then pass := pass + 1; else fail := fail + 1; out := out || ' M10:' || r; end if;
  if not public.media_path_upload_allowed(path) and public.media_path_is_member(path) then pass := pass + 1; else fail := fail + 1; out := out || ' M11'; end if;
  -- B menerima baris media lewat pull
  r := public.pull_changes(fa, 0, 500);
  if exists (select 1 from jsonb_array_elements(r->'changes') c where c->>'t' = 'media' and c->>'media_id' = 'm-123' and c->>'upload_state' = 'uploaded')
    then pass := pass + 1; else fail := fail + 1; out := out || ' M12:' || left(r::text, 300); end if;
  -- bukan anggota
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  if not public.media_path_is_member(path) and public.register_media(fa, da, 'm-z', 'image', 'image/png', 'z', 5, sha, now())->>'code' = 'not_member'
     and public.confirm_media_upload(fa, da, 'm-123')->>'code' = 'not_member'
    then pass := pass + 1; else fail := fail + 1; out := out || ' M13'; end if;
  -- grant & bucket
  if (select not public from storage.buckets where id = 'family-media')
     and not has_function_privilege('anon', 'public.register_media(uuid,uuid,text,text,text,text,bigint,text,timestamptz)', 'execute')
     and not has_function_privilege('authenticated', 'internal.media_write_check(uuid,uuid)', 'execute')
     and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'family_media_%') = 2
    then pass := pass + 1; else fail := fail + 1; out := out || ' M14'; end if;

  raise exception 'RESULTS pass=% fail=% %', pass, fail, out;
end;
$$;
