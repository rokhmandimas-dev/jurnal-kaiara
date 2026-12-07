-- =============================================================================
-- Migration: device_pairing  (setelah M8; keputusan pemilik proyek 7 Des 2026)
--
-- Penyederhanaan alur keluarga: dua HP saling terhubung dengan KODE PASANGAN 8 karakter,
-- tanpa email/kata sandi (klien memakai sesi anonim Supabase Auth; peran DB tetap
-- `authenticated`, identitas tetap auth.uid()).
--
--   create_pair_code(family_id, ttl_minutes)  -> anggota aktif mana pun membuat kode sekali pakai
--   join_with_pair_code(code, display_name, device…) -> bergabung ke keluarga kode tersebut
--
-- Perubahan aturan terhadap A4.1:
--   * Kode tidak terikat email (undangan email M6 tetap ada, tidak dipakai klien baru).
--   * Bila pemanggil masih aktif di keluarga lain:
--       - satu-satunya anggota aktif  -> keluarga lama DIARSIPKAN (status 'archived',
--         final, data tetap tersimpan & terbaca; tidak ada penghapusan);
--       - anggota biasa (bukan owner) -> keluar dari keluarga lama (seperti leave_family);
--       - owner dengan anggota lain   -> ditolak `owner_has_members`.
--   * K3 (satu keluarga aktif per user) TETAP ditegakkan index one_active_family_per_user.
--
-- Keamanan kode: alfabet 32 simbol x 8 = 40 bit, disimpan sebagai SHA-256, sekali pakai,
-- kedaluwarsa 5–1440 menit (default 30). Percobaan gagal per user: 5 dalam 30 menit ->
-- cooldown 15 menit. Pendaftaran user anonim dibatasi rate limit Auth per IP.
-- =============================================================================

create table internal.pair_codes (
  id          uuid        not null default gen_random_uuid(),
  family_id   uuid        not null,
  code_hash   text        not null,
  created_by  uuid        not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_by     uuid        null,
  used_at     timestamptz null,
  revoked_at  timestamptz null,

  constraint pair_codes_pkey primary key (id),
  constraint pair_codes_code_hash_key unique (code_hash),
  constraint pair_codes_code_hash_format check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint pair_codes_family_id_fkey foreign key (family_id) references public.families (id),
  constraint pair_codes_ttl_range
    check (expires_at > created_at and expires_at <= created_at + interval '24 hours'),
  constraint pair_codes_used_pair check ((used_by is null) = (used_at is null))
);
create index pair_codes_family_idx on internal.pair_codes (family_id);

create table internal.pair_user_state (
  user_id        uuid        not null,
  fail_count     smallint    not null default 0,
  window_start   timestamptz null,
  cooldown_until timestamptz null,
  updated_at     timestamptz not null default now(),

  constraint pair_user_state_pkey primary key (user_id),
  constraint pair_user_state_fail_count_range check (fail_count between 0 and 5)
);

alter table internal.pair_codes      enable row level security;
alter table internal.pair_user_state enable row level security;
revoke all on table internal.pair_codes      from public, anon, authenticated, service_role;
revoke all on table internal.pair_user_state from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- create_pair_code
-- -----------------------------------------------------------------------------
create function public.create_pair_code(p_family_id uuid, p_ttl_minutes integer default 30)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_fam  public.families%rowtype;
  v_code text;
  v_id   uuid;
  v_exp  timestamptz;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_ttl_minutes is null or p_ttl_minutes not between 5 and 1440 then
    return internal.rpc_fail('invalid_argument');
  end if;
  perform internal.lock_family(p_family_id);
  select * into v_fam from public.families f where f.id = p_family_id;
  if not found or not exists (select 1 from public.family_members m
                               where m.family_id = p_family_id and m.user_id = v_uid and m.removed_at is null) then
    return internal.rpc_fail('not_member');
  end if;
  if v_fam.status <> 'active' then return internal.rpc_fail('family_archived'); end if;

  -- Kode lama yang belum terpakai dari pembuat yang sama dibatalkan: hanya satu kode aktif per orang.
  update internal.pair_codes
     set revoked_at = pg_catalog.now()
   where family_id = p_family_id and created_by = v_uid
     and used_at is null and revoked_at is null and expires_at > pg_catalog.now();

  v_code := pg_catalog.substr(internal.new_invite_code(), 1, 8);
  v_exp  := pg_catalog.now() + pg_catalog.make_interval(mins => p_ttl_minutes);
  insert into internal.pair_codes (family_id, code_hash, created_by, expires_at)
  values (p_family_id, internal.invite_code_hash(v_code), v_uid, v_exp)
  returning id into v_id;
  perform internal.write_audit(p_family_id, 'user', 'invite_create', 'invitation', v_id::text,
                               null, null, pg_catalog.jsonb_build_object('kind', 'pair_code', 'expires_at', v_exp),
                               null, null, null);
  return pg_catalog.jsonb_build_object('ok', true, 'code', v_code, 'expires_at', v_exp);
end;
$$;

-- -----------------------------------------------------------------------------
-- join_with_pair_code
-- -----------------------------------------------------------------------------
create function public.join_with_pair_code(
  p_code         text,
  p_display_name text,
  p_device_id    uuid,
  p_device_label text,
  p_platform     text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_fail_n   constant integer  := 5;
  c_fail_win constant interval := interval '30 minutes';
  c_cooldown constant interval := interval '15 minutes';
  v_uid      uuid := auth.uid();
  v_state    internal.pair_user_state%rowtype;
  v_norm     text;
  v_pc       internal.pair_codes%rowtype;
  v_fid      uuid;
  v_old      public.family_members%rowtype;
  v_others   integer;
  v_member   public.family_members%rowtype;
  v_seq      bigint;
  v_err      text;
  v_archived uuid;
  v_left     uuid;
  v_already  boolean := false;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_display_name is null or pg_catalog.char_length(pg_catalog.btrim(p_display_name)) not between 1 and 40
     or p_device_id is null then
    return internal.rpc_fail('invalid_argument');
  end if;

  -- rate limit per user
  insert into internal.pair_user_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_state from internal.pair_user_state s where s.user_id = v_uid for update;
  if v_state.cooldown_until is not null and v_state.cooldown_until > pg_catalog.now() then
    return internal.rpc_fail('cooldown', pg_catalog.jsonb_build_object('retry_after',
             pg_catalog.ceil(extract(epoch from (v_state.cooldown_until - pg_catalog.now())))::integer));
  end if;

  v_norm := internal.norm_invite_code(p_code);
  if pg_catalog.char_length(v_norm) = 8 then
    select * into v_pc from internal.pair_codes pc
     where pc.code_hash = internal.invite_code_hash(v_norm) for update;
  end if;
  if v_pc.id is null or v_pc.used_at is not null or v_pc.revoked_at is not null
     or v_pc.expires_at <= pg_catalog.now()
     or not exists (select 1 from public.families f where f.id = v_pc.family_id and f.status = 'active') then
    if v_state.window_start is null or v_state.window_start < pg_catalog.now() - c_fail_win
       or (v_state.cooldown_until is not null and v_state.cooldown_until <= pg_catalog.now()) then
      update internal.pair_user_state
         set fail_count = 1, window_start = pg_catalog.now(), cooldown_until = null, updated_at = pg_catalog.now()
       where user_id = v_uid;
    else
      update internal.pair_user_state
         set fail_count = least(fail_count + 1, c_fail_n),
             cooldown_until = case when fail_count + 1 >= c_fail_n then pg_catalog.now() + c_cooldown end,
             updated_at = pg_catalog.now()
       where user_id = v_uid;
    end if;
    return internal.rpc_fail('code_invalid');
  end if;
  v_fid := v_pc.family_id;

  -- keanggotaan aktif lain (paling banyak satu, K3)
  select * into v_old from public.family_members m
   where m.user_id = v_uid and m.removed_at is null and not m.family_archived and m.family_id <> v_fid;

  -- kunci keluarga dalam urutan tetap agar tidak deadlock
  if v_old.family_id is not null and v_old.family_id::text < v_fid::text then
    perform internal.lock_family(v_old.family_id);
    perform internal.lock_family(v_fid);
  else
    perform internal.lock_family(v_fid);
    if v_old.family_id is not null then perform internal.lock_family(v_old.family_id); end if;
  end if;

  if v_old.family_id is not null then
    select * into v_old from public.family_members m
     where m.family_id = v_old.family_id and m.user_id = v_uid for update;
    select pg_catalog.count(*) into v_others from public.family_members m
     where m.family_id = v_old.family_id and m.user_id <> v_uid and m.removed_at is null;
    if v_others = 0 then
      -- satu-satunya anggota: arsipkan keluarga lama (final, data tetap tersimpan)
      update public.families set status = 'archived', archived_at = pg_catalog.now()
       where id = v_old.family_id;
      update public.family_members set family_archived = true, updated_at = pg_catalog.now()
       where family_id = v_old.family_id;
      perform internal.cancel_transfers_for(v_old.family_id, v_uid, 'family_archived');
      update internal.pair_codes set revoked_at = pg_catalog.now()
       where family_id = v_old.family_id and used_at is null and revoked_at is null;
      perform internal.write_audit(v_old.family_id, 'user', 'family_archive', 'family', v_old.family_id::text,
                                   null, null, pg_catalog.jsonb_build_object('reason', 'joined_other_family',
                                   'joined_family_id', v_fid), null, null, null);
      v_archived := v_old.family_id;
    elsif v_old.role = 'owner' then
      return internal.rpc_fail('owner_has_members');
    else
      update public.family_members
         set removed_at = pg_catalog.now(), removed_by = v_uid, updated_at = pg_catalog.now(),
             seq = internal.next_seq(v_old.family_id, 1)
       where family_id = v_old.family_id and user_id = v_uid;
      perform internal.retire_user_devices(v_old.family_id, v_uid);
      perform internal.cancel_transfers_for(v_old.family_id, v_uid, 'member_removed');
      perform internal.write_audit(v_old.family_id, 'user', 'member_leave', 'member', v_uid::text,
                                   null, pg_catalog.jsonb_build_object('role', v_old.role, 'display_name', v_old.display_name),
                                   null, 'joined_other_family', null, null);
      v_left := v_old.family_id;
    end if;
  end if;

  -- gabung ke keluarga tujuan
  select * into v_member from public.family_members m where m.family_id = v_fid and m.user_id = v_uid for update;
  if v_member.user_id is not null and v_member.removed_at is null then
    v_already := true;
  else
    v_seq := internal.next_seq(v_fid, 1);
    if v_member.user_id is not null then
      update public.family_members
         set role = 'member', display_name = pg_catalog.btrim(p_display_name), removed_at = null,
             removed_by = null, joined_at = pg_catalog.now(), updated_at = pg_catalog.now(), seq = v_seq
       where family_id = v_fid and user_id = v_uid;
    else
      insert into public.family_members (family_id, user_id, role, display_name, seq)
      values (v_fid, v_uid, 'member', pg_catalog.btrim(p_display_name), v_seq);
    end if;
    perform internal.write_audit(v_fid, 'user', 'member_join', 'member', v_uid::text, null, null,
                                 pg_catalog.jsonb_build_object('role', 'member', 'display_name',
                                   pg_catalog.btrim(p_display_name), 'via', 'pair_code'), null, null, null);
  end if;

  v_err := internal.add_device(v_fid, p_device_id, coalesce(p_device_label, 'HP'), p_platform);
  if v_err is not null then
    raise exception using errcode = 'P0001', message = 'kaiara:' || v_err;
  end if;

  update internal.pair_codes set used_by = v_uid, used_at = pg_catalog.now() where id = v_pc.id;
  update internal.pair_user_state
     set fail_count = 0, window_start = null, cooldown_until = null, updated_at = pg_catalog.now()
   where user_id = v_uid;

  select * into v_member from public.family_members m where m.family_id = v_fid and m.user_id = v_uid;
  return pg_catalog.jsonb_build_object('ok', true, 'family_id', v_fid, 'role', v_member.role, 'cursor', 0,
                                       'already_member', v_already,
                                       'archived_family_id', v_archived, 'left_family_id', v_left);
exception
  when raise_exception then
    if sqlerrm like 'kaiara:%' then
      return internal.rpc_fail(pg_catalog.substr(sqlerrm, 8));
    end if;
    raise;
  when unique_violation then
    declare v_c text;
    begin
      get stacked diagnostics v_c = constraint_name;
      if v_c = 'one_active_family_per_user' then return internal.rpc_fail('already_in_family'); end if;
      raise;
    end;
end;
$$;

alter function public.create_pair_code(uuid, integer)                         owner to postgres;
alter function public.join_with_pair_code(text, text, uuid, text, text)        owner to postgres;

revoke all on function public.create_pair_code(uuid, integer)                  from public, anon, service_role;
revoke all on function public.join_with_pair_code(text, text, uuid, text, text) from public, anon, service_role;
grant execute on function public.create_pair_code(uuid, integer)                  to authenticated;
grant execute on function public.join_with_pair_code(text, text, uuid, text, text) to authenticated;
