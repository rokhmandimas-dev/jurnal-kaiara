-- =============================================================================
-- Migration: media_sync (M9 ringkas; keputusan pemilik proyek 7 Des 2026)
--
-- Foto/video jurnal ikut tersinkron antar-HP:
--   * bucket privat `family-media`, path = media_objects.storage_path
--     ("<family_id>/<media_id>/<upload_gen>"), batas file 50 MB (sama dengan
--     family_settings.cloud_max_file_bytes default), hanya image/* dan video/*.
--   * Baca: hanya anggota aktif keluarga pada folder pertama path.
--   * Tulis: hanya ke path yang sudah didaftarkan lewat register_media dan masih
--     'pending'. Tidak ada UPDATE/DELETE untuk klien (pembersihan = M10, nanti).
--   * RPC: register_media, confirm_media_upload, mark_media_not_uploadable.
--     Semua mengalokasikan seq di bawah lock_family sehingga pull_changes (M8)
--     mengirim baris 't':'media' ke HP lain.
-- Tidak mengubah tabel media_objects (M4) maupun RPC M6/M8.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-media', 'family-media', false, 52428800, array['image/*', 'video/*'])
on conflict (id) do nothing;

-- Helper untuk policy Storage: aman terhadap path yang bukan UUID.
create function public.media_path_is_member(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_first text := pg_catalog.split_part(coalesce(p_name, ''), '/', 1);
begin
  if v_first !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.is_member(v_first::uuid);
end;
$$;

create function public.media_path_upload_allowed(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.media_objects mo
     where mo.storage_path = p_name
       and mo.upload_state = 'pending'
       and mo.cloud_deleted_at is null
       and public.is_member(mo.family_id)
  );
$$;

create policy family_media_select_member
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'family-media' and public.media_path_is_member(name));

create policy family_media_insert_registered
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'family-media' and public.media_path_upload_allowed(name));

-- -----------------------------------------------------------------------------
-- internal: syarat umum penulisan media
-- -----------------------------------------------------------------------------
create function internal.media_write_check(p_family_id uuid, p_device_id uuid)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return 'not_authenticated'; end if;
  if not exists (select 1 from public.family_members m
                  where m.family_id = p_family_id and m.user_id = v_uid and m.removed_at is null) then
    return 'not_member';
  end if;
  if not exists (select 1 from public.families f where f.id = p_family_id and f.status = 'active') then
    return 'family_archived';
  end if;
  if p_device_id is not null and not exists (
       select 1 from public.devices d
        where d.id = p_device_id and d.family_id = p_family_id and d.user_id = v_uid and d.retired_at is null) then
    return 'unknown_device';
  end if;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- register_media
-- -----------------------------------------------------------------------------
create function public.register_media(
  p_family_id  uuid,
  p_device_id  uuid,
  p_media_id   text,
  p_kind       text,
  p_mime       text,
  p_name       text,
  p_size       bigint,
  p_sha256     text,
  p_created_at timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_err  text;
  v_mo   public.media_objects%rowtype;
  v_max  bigint;
  v_seq  bigint;
begin
  if p_family_id is null or p_device_id is null or p_media_id is null or p_kind is null or p_mime is null
     or p_size is null or p_sha256 is null or p_created_at is null then
    return internal.rpc_fail('invalid_argument');
  end if;
  perform internal.lock_family(p_family_id);
  v_err := internal.media_write_check(p_family_id, p_device_id);
  if v_err is not null then return internal.rpc_fail(v_err); end if;

  select * into v_mo from public.media_objects m where m.family_id = p_family_id and m.media_id = p_media_id;
  if found then
    if v_mo.sha256 <> pg_catalog.lower(p_sha256) then
      return internal.rpc_fail('media_conflict');
    end if;
    return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'storage_path', v_mo.storage_path,
                                         'upload_state', v_mo.upload_state, 'seq', v_mo.seq);
  end if;

  select s.cloud_max_file_bytes into v_max from public.family_settings s where s.family_id = p_family_id;
  v_seq := internal.next_seq(p_family_id, 1);
  begin
    insert into public.media_objects
      (family_id, media_id, kind, mime, name, size, sha256, created_at, registered_by, registered_device,
       upload_state, not_uploadable_reason, upload_gen, storage_path, seq)
    values
      (p_family_id, p_media_id, p_kind, pg_catalog.lower(p_mime), pg_catalog.left(coalesce(p_name, ''), 255), p_size,
       pg_catalog.lower(p_sha256), p_created_at, v_uid, p_device_id,
       case when p_size = 0 then 'not_uploadable' when p_size > coalesce(v_max, 52428800) then 'not_uploadable' else 'pending' end,
       case when p_size = 0 then 'empty' when p_size > coalesce(v_max, 52428800) then 'too_large' end,
       1, p_family_id::text || '/' || p_media_id || '/1', v_seq)
    returning * into v_mo;
  exception
    when check_violation then
      return internal.rpc_fail('invalid_argument');
  end;
  perform internal.write_audit(p_family_id, 'user', 'media_register', 'media', p_media_id, 1, null,
                               pg_catalog.jsonb_build_object('kind', p_kind, 'mime', v_mo.mime, 'size', p_size,
                                 'upload_state', v_mo.upload_state),
                               null, p_device_id, null);
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'storage_path', v_mo.storage_path,
                                       'upload_state', v_mo.upload_state, 'seq', v_seq);
end;
$$;

-- -----------------------------------------------------------------------------
-- confirm_media_upload: objek harus benar-benar ada di Storage dengan ukuran yang sama
-- -----------------------------------------------------------------------------
create function public.confirm_media_upload(p_family_id uuid, p_device_id uuid, p_media_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_err  text;
  v_mo   public.media_objects%rowtype;
  v_size bigint;
  v_seq  bigint;
begin
  if p_family_id is null or p_media_id is null then return internal.rpc_fail('invalid_argument'); end if;
  perform internal.lock_family(p_family_id);
  v_err := internal.media_write_check(p_family_id, p_device_id);
  if v_err is not null then return internal.rpc_fail(v_err); end if;

  select * into v_mo from public.media_objects m
   where m.family_id = p_family_id and m.media_id = p_media_id for update;
  if not found then return internal.rpc_fail('not_found'); end if;
  if v_mo.upload_state = 'uploaded' then
    return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'upload_state', 'uploaded', 'seq', v_mo.seq);
  end if;
  if v_mo.upload_state <> 'pending' then return internal.rpc_fail('not_uploadable'); end if;

  select (o.metadata->>'size')::bigint into v_size
    from storage.objects o where o.bucket_id = 'family-media' and o.name = v_mo.storage_path;
  if not found then return internal.rpc_fail('object_missing'); end if;
  if v_size is distinct from v_mo.size then return internal.rpc_fail('size_mismatch'); end if;

  v_seq := internal.next_seq(p_family_id, 1);
  update public.media_objects
     set upload_state = 'uploaded', uploaded_at = pg_catalog.now(), uploaded_by = v_uid,
         uploaded_device = p_device_id, version = version + 1, seq = v_seq
   where family_id = p_family_id and media_id = p_media_id;
  perform internal.write_audit(p_family_id, 'user', 'media_upload', 'media', p_media_id, v_mo.version + 1,
                               null, pg_catalog.jsonb_build_object('size', v_size), null, p_device_id, null);
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'upload_state', 'uploaded', 'seq', v_seq);
end;
$$;

-- -----------------------------------------------------------------------------
-- mark_media_not_uploadable (mis. format tak didukung bucket)
-- -----------------------------------------------------------------------------
create function public.mark_media_not_uploadable(p_family_id uuid, p_device_id uuid, p_media_id text, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_err text;
  v_mo  public.media_objects%rowtype;
  v_seq bigint;
begin
  if p_family_id is null or p_media_id is null or p_reason not in ('too_large', 'empty', 'unsupported') then
    return internal.rpc_fail('invalid_argument');
  end if;
  perform internal.lock_family(p_family_id);
  v_err := internal.media_write_check(p_family_id, p_device_id);
  if v_err is not null then return internal.rpc_fail(v_err); end if;
  select * into v_mo from public.media_objects m
   where m.family_id = p_family_id and m.media_id = p_media_id for update;
  if not found then return internal.rpc_fail('not_found'); end if;
  if v_mo.upload_state <> 'pending' then
    return pg_catalog.jsonb_build_object('ok', true, 'replayed', true, 'upload_state', v_mo.upload_state);
  end if;
  v_seq := internal.next_seq(p_family_id, 1);
  update public.media_objects
     set upload_state = 'not_uploadable', not_uploadable_reason = p_reason, version = version + 1, seq = v_seq
   where family_id = p_family_id and media_id = p_media_id;
  perform internal.write_audit(p_family_id, 'user', 'media_not_uploadable', 'media', p_media_id, v_mo.version + 1,
                               null, null, p_reason, p_device_id, null);
  return pg_catalog.jsonb_build_object('ok', true, 'replayed', false, 'upload_state', 'not_uploadable', 'seq', v_seq);
end;
$$;

alter function public.media_path_is_member(text)                    owner to postgres;
alter function public.media_path_upload_allowed(text)               owner to postgres;
alter function internal.media_write_check(uuid, uuid)               owner to postgres;
alter function public.register_media(uuid, uuid, text, text, text, text, bigint, text, timestamptz) owner to postgres;
alter function public.confirm_media_upload(uuid, uuid, text)        owner to postgres;
alter function public.mark_media_not_uploadable(uuid, uuid, text, text) owner to postgres;

revoke all on function internal.media_write_check(uuid, uuid)       from public, anon, authenticated, service_role;
revoke all on function public.media_path_is_member(text)            from public, anon, service_role;
revoke all on function public.media_path_upload_allowed(text)       from public, anon, service_role;
revoke all on function public.register_media(uuid, uuid, text, text, text, text, bigint, text, timestamptz) from public, anon, service_role;
revoke all on function public.confirm_media_upload(uuid, uuid, text)        from public, anon, service_role;
revoke all on function public.mark_media_not_uploadable(uuid, uuid, text, text) from public, anon, service_role;

grant execute on function public.media_path_is_member(text)        to authenticated;
grant execute on function public.media_path_upload_allowed(text)   to authenticated;
grant execute on function public.register_media(uuid, uuid, text, text, text, text, bigint, text, timestamptz) to authenticated;
grant execute on function public.confirm_media_upload(uuid, uuid, text)        to authenticated;
grant execute on function public.mark_media_not_uploadable(uuid, uuid, text, text) to authenticated;
