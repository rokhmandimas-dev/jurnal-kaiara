-- =============================================================================
-- Migration: family_rpc (M6)
-- Target: jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) ONLY
-- Basis: A4.1 revision 9 §3.3–§3.5, §4.1–§4.6, §4.3.1–§4.3.3, §6, §7.1, §9, §11 M6.
-- Scope: public RPCs create_family, create_invitation, list_invitations,
--        revoke_invitation, accept_invitation, remove_member, leave_family,
--        register_device, retire_device, update_family_settings; internal helpers.
-- Not in scope: owner transfer (M7), update_member_display_name (no audit op in
--        the M3 CHECK list; deferred), archive_family (family replacement migration).
--
-- Conventions:
--   * SECURITY DEFINER, owner postgres, search_path = '' (all objects qualified).
--   * Identity only from auth.uid(); parameters are targets, never authority.
--   * Every RPC that writes seq takes internal.lock_family(fid) first (I1).
--   * One new seq per changed pull-able row (I2), via internal.next_seq.
--   * Expected failures RETURN jsonb {ok:false, code, ...}; they do not RAISE,
--     so attempt logs and cooldown state commit (§4.3.2). Unexpected errors raise.
--   * Audit snapshots never contain email or invitation codes (§4.3.3, §9).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Helpers (internal, no grants)
-- -----------------------------------------------------------------------------
create function internal.rpc_fail(p_code text, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('ok', false, 'code', p_code) || coalesce(p_extra, '{}'::jsonb);
$$;

-- Invitation code: 26 chars of a 32-letter alphabet (no 0/1/I/O) = 130 bits,
-- derived from sha256 of two gen_random_uuid() values (244 random bits in).
create function internal.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  c_alpha constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea := pg_catalog.sha256(pg_catalog.uuid_send(pg_catalog.gen_random_uuid())
                                     || pg_catalog.uuid_send(pg_catalog.gen_random_uuid()));
  v_out   text := '';
  v_bit   integer;
  v_val   integer;
  i       integer;
  j       integer;
begin
  for i in 0 .. 25 loop
    v_val := 0;
    for j in 0 .. 4 loop
      v_bit := pg_catalog.get_bit(v_bytes, i * 5 + j);
      v_val := v_val * 2 + v_bit;
    end loop;
    v_out := v_out || pg_catalog.substr(c_alpha, v_val + 1, 1);
  end loop;
  return v_out;
end;
$$;

create function internal.norm_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create function internal.invite_code_hash(p_norm_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_norm_code, 'UTF8')), 'hex');
$$;

-- Register a device row for (family, caller). Caller must hold lock_family.
-- Returns NULL on success or an error code.
create function internal.add_device(p_family_id uuid, p_device_id uuid, p_label text, p_platform text)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_dev public.devices%rowtype;
  v_seq bigint;
begin
  if p_device_id is null or p_label is null
     or pg_catalog.char_length(pg_catalog.btrim(p_label)) not between 1 and 40
     or (p_platform is not null and pg_catalog.char_length(p_platform) > 40) then
    return 'invalid_argument';
  end if;
  select * into v_dev from public.devices d where d.id = p_device_id for update;
  if found then
    if v_dev.user_id <> v_uid or v_dev.family_id <> p_family_id then
      return 'device_id_taken';
    end if;
    if v_dev.retired_at is not null then
      return 'device_retired';
    end if;
    return null;  -- already registered to this user and family: idempotent
  end if;
  v_seq := internal.next_seq(p_family_id, 1);
  insert into public.devices (id, family_id, user_id, label, platform, seq)
  values (p_device_id, p_family_id, v_uid, pg_catalog.btrim(p_label), p_platform, v_seq);
  perform internal.write_audit(p_family_id, 'user', 'device_register', 'device', p_device_id::text,
                               null, null,
                               pg_catalog.jsonb_build_object('label', pg_catalog.btrim(p_label), 'platform', p_platform),
                               null, p_device_id, null);
  return null;
end;
$$;

-- Retire all active devices of a user in a family (caller holds lock_family).
create function internal.retire_user_devices(p_family_id uuid, p_user_id uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select d.id from public.devices d
     where d.family_id = p_family_id and d.user_id = p_user_id and d.retired_at is null
     order by d.id
     for update
  loop
    update public.devices
       set retired_at = pg_catalog.now(), retired_by = auth.uid(),
           seq = internal.next_seq(p_family_id, 1)
     where id = v_id;
    perform internal.write_audit(p_family_id, 'user', 'device_retire', 'device', v_id::text,
                                 null, null, null, null, null, null);
  end loop;
end;
$$;

-- Cancel a pending owner transfer to/from a user (caller holds lock_family).
create function internal.cancel_transfers_for(p_family_id uuid, p_user_id uuid, p_reason text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select t.id from public.owner_transfers t
     where t.family_id = p_family_id and t.status = 'pending'
       and (t.to_user = p_user_id or t.from_user = p_user_id)
     for update
  loop
    update public.owner_transfers
       set status = 'cancelled', cancel_reason = p_reason, decided_at = pg_catalog.now(),
           decided_by = auth.uid(), seq = internal.next_seq(p_family_id, 1)
     where id = v_id;
    perform internal.write_audit(p_family_id, 'user', 'owner_transfer_cancel', 'owner_transfer', v_id::text,
                                 null, null, null, p_reason, null, null);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. create_family
-- -----------------------------------------------------------------------------
create function public.create_family(
  p_name         text,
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
  v_uid  uuid := auth.uid();
  v_fid  uuid := pg_catalog.gen_random_uuid();
  v_seq  bigint;
  v_err  text;
begin
  if v_uid is null then
    return internal.rpc_fail('not_authenticated');
  end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 80
     or p_display_name is null or pg_catalog.char_length(pg_catalog.btrim(p_display_name)) not between 1 and 40 then
    return internal.rpc_fail('invalid_argument');
  end if;
  if exists (select 1 from public.family_members m
              where m.user_id = v_uid and m.removed_at is null and not m.family_archived) then
    return internal.rpc_fail('already_in_family');
  end if;

  begin
    insert into public.families (id, name, created_by) values (v_fid, pg_catalog.btrim(p_name), v_uid);
    perform internal.lock_family(v_fid);
    v_seq := internal.next_seq(v_fid, 2);
    insert into public.family_members (family_id, user_id, role, display_name, seq)
    values (v_fid, v_uid, 'owner', pg_catalog.btrim(p_display_name), v_seq - 1);
    insert into public.family_settings (family_id, seq, updated_by) values (v_fid, v_seq, v_uid);
    perform internal.write_audit(v_fid, 'user', 'family_create', 'family', v_fid::text, null, null,
                                 pg_catalog.jsonb_build_object('name', pg_catalog.btrim(p_name)), null, null, null);
    perform internal.write_audit(v_fid, 'user', 'member_join', 'member', v_uid::text, null, null,
                                 pg_catalog.jsonb_build_object('role', 'owner', 'display_name', pg_catalog.btrim(p_display_name)),
                                 null, null, null);
    v_err := internal.add_device(v_fid, p_device_id, p_device_label, p_platform);
    if v_err is not null then
      raise exception using errcode = 'P0001', message = 'kaiara:' || v_err;
    end if;
  exception
    when unique_violation then
      declare v_c text;
      begin
        get stacked diagnostics v_c = constraint_name;
        if v_c = 'one_active_family_per_user' then
          return internal.rpc_fail('already_in_family');
        end if;
        raise;
      end;
    when raise_exception then
      if sqlerrm like 'kaiara:%' then
        return internal.rpc_fail(pg_catalog.substr(sqlerrm, 8));
      end if;
      raise;
  end;

  return pg_catalog.jsonb_build_object('ok', true, 'family_id', v_fid, 'role', 'owner', 'cursor', 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. create_invitation / list_invitations / revoke_invitation
-- -----------------------------------------------------------------------------
create function public.create_invitation(
  p_family_id     uuid,
  p_invited_email text,
  p_ttl_hours     integer default 72
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_email  text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_invited_email, '')));
  v_code   text;
  v_id     uuid;
  v_exp    timestamptz;
  v_status text;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_ttl_hours is null or p_ttl_hours not between 1 and 168 then
    return internal.rpc_fail('invalid_argument');
  end if;
  if not public.is_owner(p_family_id) then return internal.rpc_fail('not_owner'); end if;
  if pg_catalog.char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    return internal.rpc_fail('invalid_email');
  end if;

  perform internal.lock_family(p_family_id);
  select f.status into v_status from public.families f where f.id = p_family_id;
  if v_status <> 'active' then return internal.rpc_fail('family_archived'); end if;
  if exists (select 1 from internal.family_invitations i
              where i.family_id = p_family_id and i.invited_email = v_email
                and i.accepted_at is null and i.revoked_at is null and i.expires_at > pg_catalog.now()) then
    return internal.rpc_fail('invite_exists');
  end if;

  v_code := internal.new_invite_code();
  v_exp  := pg_catalog.now() + pg_catalog.make_interval(hours => p_ttl_hours);
  insert into internal.family_invitations (family_id, code_hash, invited_email, created_by, expires_at)
  values (p_family_id, internal.invite_code_hash(v_code), v_email, v_uid, v_exp)
  returning id into v_id;
  perform internal.write_audit(p_family_id, 'user', 'invite_create', 'invitation', v_id::text, null, null,
                               pg_catalog.jsonb_build_object('expires_at', v_exp), null, null, null);
  return pg_catalog.jsonb_build_object('ok', true, 'invitation_id', v_id, 'code', v_code, 'expires_at', v_exp);
end;
$$;

create function public.list_invitations(p_family_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or not public.is_owner(p_family_id) then return internal.rpc_fail('not_owner'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'invitations', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'invitation_id', i.id,
             'invited_email', i.invited_email,
             'created_at', i.created_at,
             'expires_at', i.expires_at,
             'status', case when i.accepted_at is not null then 'accepted'
                            when i.revoked_at is not null then 'revoked'
                            when i.expires_at <= pg_catalog.now() then 'expired'
                            else 'active' end,
             'accepted_by', (select m.display_name from public.family_members m
                              where m.family_id = i.family_id and m.user_id = i.accepted_by),
             'mismatch_count', i.mismatch_count,
             'last_mismatch_at', (select max(a.attempted_at) from internal.invitation_attempts a
                                   where a.invitation_id = i.id and a.result = 'email_mismatch'),
             'cooldown_until', i.cooldown_until)
           order by i.created_at desc)
      from internal.family_invitations i
     where i.family_id = p_family_id), '[]'::jsonb));
end;
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_fid uuid;
  v_inv internal.family_invitations%rowtype;
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  select i.family_id into v_fid from internal.family_invitations i where i.id = p_invitation_id;
  if v_fid is null or not public.is_owner(v_fid) then return internal.rpc_fail('not_found'); end if;
  perform internal.lock_family(v_fid);
  select * into v_inv from internal.family_invitations i where i.id = p_invitation_id for update;
  if v_inv.accepted_at is not null then return internal.rpc_fail('already_accepted'); end if;
  if v_inv.revoked_at is not null then return pg_catalog.jsonb_build_object('ok', true); end if;
  update internal.family_invitations set revoked_at = pg_catalog.now(), revoked_by = auth.uid()
   where id = p_invitation_id;
  perform internal.write_audit(v_fid, 'user', 'invite_revoke', 'invitation', p_invitation_id::text,
                               null, null, null, null, null, null);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. accept_invitation (A4.1 §4.3.1–§4.3.3, steps 0–12)
-- -----------------------------------------------------------------------------
create function public.accept_invitation(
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
  c_rate_n      constant integer  := 10;
  c_rate_win    constant interval := interval '60 minutes';
  c_fail_n      constant integer  := 5;
  c_fail_win    constant interval := interval '30 minutes';
  c_cooldown    constant interval := interval '15 minutes';
  v_uid         uuid := auth.uid();
  v_state       internal.invitation_user_state%rowtype;
  v_cnt         bigint;
  v_oldest      timestamptz;
  v_norm        text;
  v_inv_id      uuid;
  v_fid         uuid;
  v_inv         internal.family_invitations%rowtype;
  v_fstatus     text;
  v_email       text;
  v_confirmed   timestamptz;
  v_member      public.family_members%rowtype;
  v_seq         bigint;
  v_err         text;
  v_result      text;
  v_extra       jsonb := '{}'::jsonb;
begin
  -- 0
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_display_name is null or pg_catalog.char_length(pg_catalog.btrim(p_display_name)) not between 1 and 40 then
    return internal.rpc_fail('invalid_argument');
  end if;

  -- 1: serialize per user
  insert into internal.invitation_user_state (user_id, updated_at) values (v_uid, pg_catalog.now())
  on conflict (user_id) do nothing;
  select * into v_state from internal.invitation_user_state s where s.user_id = v_uid for update;

  -- 2: per-user cooldown (B)
  if v_state.cooldown_until is not null and v_state.cooldown_until > pg_catalog.now() then
    if exists (select 1 from internal.invitation_attempts a
                where a.user_id = v_uid and a.result = 'cooldown' and a.invitation_id is null
                  and a.attempted_at >= v_state.cooldown_until - c_cooldown) then
      update internal.invitation_user_state set suppressed_count = suppressed_count + 1, updated_at = pg_catalog.now()
       where user_id = v_uid;
    else
      insert into internal.invitation_attempts (user_id, result, counted) values (v_uid, 'cooldown', false);
    end if;
    return internal.rpc_fail('cooldown', pg_catalog.jsonb_build_object(
      'cooldown_until', v_state.cooldown_until,
      'retry_after', pg_catalog.ceil(extract(epoch from (v_state.cooldown_until - pg_catalog.now())))::integer));
  end if;

  -- 3: per-user rate limit (A)
  select count(*), min(a.attempted_at) into v_cnt, v_oldest
    from internal.invitation_attempts a
   where a.user_id = v_uid and a.counted and a.attempted_at > pg_catalog.now() - c_rate_win;
  if v_cnt >= c_rate_n then
    if exists (select 1 from internal.invitation_attempts a
                where a.user_id = v_uid and a.result = 'rate_limited' and a.attempted_at >= v_oldest) then
      update internal.invitation_user_state set suppressed_count = suppressed_count + 1, updated_at = pg_catalog.now()
       where user_id = v_uid;
    else
      insert into internal.invitation_attempts (user_id, result, counted) values (v_uid, 'rate_limited', false);
    end if;
    return internal.rpc_fail('rate_limited', pg_catalog.jsonb_build_object(
      'retry_after', greatest(1, pg_catalog.ceil(extract(epoch from (v_oldest + c_rate_win - pg_catalog.now())))::integer)));
  end if;

  -- 4: find code (no lock)
  v_norm := internal.norm_invite_code(p_code);
  select i.id, i.family_id into v_inv_id, v_fid
    from internal.family_invitations i
   where v_norm <> '' and i.code_hash = internal.invite_code_hash(v_norm);
  if v_inv_id is null then
    v_result := 'invalid_code';
  else
    -- 5: lock family, then invitation row
    perform internal.lock_family(v_fid);
    select * into v_inv from internal.family_invitations i where i.id = v_inv_id for update;

    -- 6: per-invitation cooldown (C)
    if v_inv.cooldown_until is not null and v_inv.cooldown_until > pg_catalog.now() then
      insert into internal.invitation_attempts (user_id, invitation_id, result, counted)
      values (v_uid, v_inv_id, 'cooldown', false);
      perform internal.write_audit(v_fid, 'user', 'invite_accept_failed', 'invitation', v_inv_id::text,
                                   null, null, null, 'cooldown', null, null);
      return internal.rpc_fail('cooldown', pg_catalog.jsonb_build_object(
        'cooldown_until', v_inv.cooldown_until,
        'retry_after', pg_catalog.ceil(extract(epoch from (v_inv.cooldown_until - pg_catalog.now())))::integer));
    end if;

    -- 7: invitation status
    if v_inv.accepted_at is not null then v_result := 'used';
    elsif v_inv.revoked_at is not null then v_result := 'revoked';
    elsif v_inv.expires_at <= pg_catalog.now() then v_result := 'expired';
    end if;

    -- 8: family archived
    if v_result is null then
      select f.status into v_fstatus from public.families f where f.id = v_fid;
      if v_fstatus <> 'active' then v_result := 'family_archived'; end if;
    end if;

    -- 9: email binding (K2)
    if v_result is null then
      select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_uid;
      if v_confirmed is null then
        v_result := 'email_unverified';
      elsif pg_catalog.lower(pg_catalog.btrim(coalesce(v_email, ''))) <> v_inv.invited_email then
        v_result := 'email_mismatch';
        -- C+1
        if v_inv.mismatch_window_start is null
           or v_inv.mismatch_window_start < pg_catalog.now() - c_fail_win
           or (v_inv.cooldown_until is not null and v_inv.cooldown_until <= pg_catalog.now()) then
          update internal.family_invitations
             set mismatch_count = 1, mismatch_window_start = pg_catalog.now(), cooldown_until = null
           where id = v_inv_id;
        else
          update internal.family_invitations
             set mismatch_count = least(mismatch_count + 1, c_fail_n),
                 cooldown_until = case when mismatch_count + 1 >= c_fail_n then pg_catalog.now() + c_cooldown end
           where id = v_inv_id;
        end if;
      end if;
    end if;

    -- 10: already an active member of this family
    if v_result is null then
      select * into v_member from public.family_members m where m.family_id = v_fid and m.user_id = v_uid;
      if found and v_member.removed_at is null then v_result := 'already_member'; end if;
    end if;

    -- 11: write (subtransaction)
    if v_result is null then
      begin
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
        v_err := internal.add_device(v_fid, p_device_id, p_device_label, p_platform);
        if v_err is not null then
          raise exception using errcode = 'P0001', message = 'kaiara:' || v_err;
        end if;
        update internal.family_invitations set accepted_at = pg_catalog.now(), accepted_by = v_uid
         where id = v_inv_id;
        perform internal.write_audit(v_fid, 'user', 'invite_accept', 'invitation', v_inv_id::text,
                                     null, null, null, null, null, null);
        perform internal.write_audit(v_fid, 'user', 'member_join', 'member', v_uid::text, null, null,
                                     pg_catalog.jsonb_build_object('role', 'member',
                                       'display_name', pg_catalog.btrim(p_display_name)), null, null, null);
      exception
        when unique_violation then
          declare v_c text;
          begin
            get stacked diagnostics v_c = constraint_name;
            if v_c <> 'one_active_family_per_user' then raise; end if;
            v_result := 'already_in_family';
          end;
        when raise_exception then
          if sqlerrm not like 'kaiara:%' then raise; end if;
          -- device problems are not attempts on the code; report without logging
          return internal.rpc_fail(pg_catalog.substr(sqlerrm, 8));
      end;
    end if;
  end if;

  -- 12 / logging
  if v_result is null then
    insert into internal.invitation_attempts (user_id, invitation_id, result, counted)
    values (v_uid, v_inv_id, 'accepted', true);
    update internal.invitation_user_state
       set fail_count = 0, fail_window_start = null, updated_at = pg_catalog.now()
     where user_id = v_uid;
    return pg_catalog.jsonb_build_object('ok', true, 'family_id', v_fid, 'role', 'member', 'cursor', 0);
  end if;

  insert into internal.invitation_attempts (user_id, invitation_id, result, counted)
  values (v_uid, v_inv_id, v_result, true);

  if v_inv_id is not null then
    perform internal.write_audit(v_fid, 'user', 'invite_accept_failed', 'invitation', v_inv_id::text,
                                 null, null, null, v_result, null, null);
  end if;

  -- B+1 for "guessing" failures
  if v_result in ('invalid_code', 'email_mismatch', 'expired', 'revoked', 'used') then
    if v_state.fail_window_start is null
       or v_state.fail_window_start < pg_catalog.now() - c_fail_win
       or (v_state.cooldown_until is not null and v_state.cooldown_until <= pg_catalog.now()) then
      update internal.invitation_user_state
         set fail_count = 1, fail_window_start = pg_catalog.now(), cooldown_until = null, updated_at = pg_catalog.now()
       where user_id = v_uid;
    else
      update internal.invitation_user_state
         set fail_count = least(fail_count + 1, c_fail_n),
             cooldown_until = case when fail_count + 1 >= c_fail_n then pg_catalog.now() + c_cooldown end,
             updated_at = pg_catalog.now()
       where user_id = v_uid
      returning cooldown_until into v_state.cooldown_until;
      if v_state.cooldown_until is not null then
        v_extra := pg_catalog.jsonb_build_object('cooldown_until', v_state.cooldown_until,
                     'retry_after', pg_catalog.ceil(extract(epoch from (v_state.cooldown_until - pg_catalog.now())))::integer);
      end if;
    end if;
  end if;

  if v_result in ('email_unverified', 'already_member', 'already_in_family') then
    return internal.rpc_fail(v_result, v_extra);
  end if;
  return internal.rpc_fail('invite_invalid', v_extra);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. remove_member / leave_family
-- -----------------------------------------------------------------------------
create function public.remove_member(p_family_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_m   public.family_members%rowtype;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_user_id is null then return internal.rpc_fail('invalid_argument'); end if;
  perform internal.lock_family(p_family_id);
  if not public.is_owner(p_family_id) then return internal.rpc_fail('not_owner'); end if;
  select * into v_m from public.family_members m
   where m.family_id = p_family_id and m.user_id = p_user_id for update;
  if not found or v_m.removed_at is not null then return internal.rpc_fail('not_member'); end if;
  if v_m.role = 'owner' then return internal.rpc_fail('cannot_remove_owner'); end if;
  update public.family_members
     set removed_at = pg_catalog.now(), removed_by = v_uid, updated_at = pg_catalog.now(),
         seq = internal.next_seq(p_family_id, 1)
   where family_id = p_family_id and user_id = p_user_id;
  perform internal.retire_user_devices(p_family_id, p_user_id);
  perform internal.cancel_transfers_for(p_family_id, p_user_id, 'member_removed');
  perform internal.write_audit(p_family_id, 'user', 'member_remove', 'member', p_user_id::text,
                               null, pg_catalog.jsonb_build_object('role', v_m.role, 'display_name', v_m.display_name),
                               null, null, null, null);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;

create function public.leave_family(p_family_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_m   public.family_members%rowtype;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null then return internal.rpc_fail('invalid_argument'); end if;
  perform internal.lock_family(p_family_id);
  select * into v_m from public.family_members m
   where m.family_id = p_family_id and m.user_id = v_uid for update;
  if not found or v_m.removed_at is not null then return internal.rpc_fail('not_member'); end if;
  if v_m.role = 'owner' then return internal.rpc_fail('owner_cannot_leave'); end if;
  update public.family_members
     set removed_at = pg_catalog.now(), removed_by = v_uid, updated_at = pg_catalog.now(),
         seq = internal.next_seq(p_family_id, 1)
   where family_id = p_family_id and user_id = v_uid;
  perform internal.retire_user_devices(p_family_id, v_uid);
  perform internal.cancel_transfers_for(p_family_id, v_uid, 'member_removed');
  perform internal.write_audit(p_family_id, 'user', 'member_leave', 'member', v_uid::text,
                               null, pg_catalog.jsonb_build_object('role', v_m.role, 'display_name', v_m.display_name),
                               null, null, null, null);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. register_device / retire_device
-- -----------------------------------------------------------------------------
create function public.register_device(
  p_family_id uuid,
  p_device_id uuid,
  p_label     text,
  p_platform  text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_err text;
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null then return internal.rpc_fail('invalid_argument'); end if;
  perform internal.lock_family(p_family_id);
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;
  v_err := internal.add_device(p_family_id, p_device_id, p_label, p_platform);
  if v_err is not null then return internal.rpc_fail(v_err); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'device_id', p_device_id);
end;
$$;

create function public.retire_device(p_family_id uuid, p_device_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_dev public.devices%rowtype;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_device_id is null then return internal.rpc_fail('invalid_argument'); end if;
  perform internal.lock_family(p_family_id);
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;
  select * into v_dev from public.devices d where d.id = p_device_id and d.family_id = p_family_id for update;
  if not found then return internal.rpc_fail('not_found'); end if;
  if v_dev.user_id <> v_uid and not public.is_owner(p_family_id) then
    return internal.rpc_fail('not_allowed');   -- K16: only owner may retire others' devices
  end if;
  if v_dev.retired_at is not null then return pg_catalog.jsonb_build_object('ok', true); end if;
  update public.devices
     set retired_at = pg_catalog.now(), retired_by = v_uid, seq = internal.next_seq(p_family_id, 1)
   where id = p_device_id;
  perform internal.write_audit(p_family_id, 'user', 'device_retire', 'device', p_device_id::text,
                               null, null, null, null, null, null);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. update_family_settings (owner only, optimistic version)
-- -----------------------------------------------------------------------------
create function public.update_family_settings(p_family_id uuid, p_base_version bigint, p_patch jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_old  public.family_settings%rowtype;
  v_new  public.family_settings%rowtype;
  v_key  text;
begin
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_base_version is null or p_patch is null
     or pg_catalog.jsonb_typeof(p_patch) <> 'object' then
    return internal.rpc_fail('invalid_argument');
  end if;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_patch) as o(k) loop
    if v_key not in ('retention_months', 'cloud_quota_bytes', 'warn_ratio', 'cloud_max_file_bytes') then
      return internal.rpc_fail('invalid_argument', pg_catalog.jsonb_build_object('field', v_key));
    end if;
    if pg_catalog.jsonb_typeof(p_patch -> v_key) <> 'number' then
      return internal.rpc_fail('invalid_argument', pg_catalog.jsonb_build_object('field', v_key));
    end if;
  end loop;
  perform internal.lock_family(p_family_id);
  if not public.is_owner(p_family_id) then return internal.rpc_fail('not_owner'); end if;
  select * into v_old from public.family_settings s where s.family_id = p_family_id for update;
  if not found then return internal.rpc_fail('not_found'); end if;
  if v_old.version <> p_base_version then
    return internal.rpc_fail('conflict', pg_catalog.jsonb_build_object('version', v_old.version));
  end if;
  begin
    update public.family_settings
       set retention_months     = coalesce((p_patch ->> 'retention_months')::integer, retention_months),
           cloud_quota_bytes    = coalesce((p_patch ->> 'cloud_quota_bytes')::bigint, cloud_quota_bytes),
           warn_ratio           = coalesce((p_patch ->> 'warn_ratio')::numeric, warn_ratio),
           cloud_max_file_bytes = coalesce((p_patch ->> 'cloud_max_file_bytes')::bigint, cloud_max_file_bytes),
           version = version + 1, seq = internal.next_seq(p_family_id, 1),
           updated_by = v_uid, updated_at = pg_catalog.now()
     where family_id = p_family_id
    returning * into v_new;
  exception
    when check_violation or numeric_value_out_of_range or invalid_text_representation then
      return internal.rpc_fail('out_of_range');
  end;
  perform internal.write_audit(p_family_id, 'user', 'settings_update', 'settings', p_family_id::text,
    v_new.version,
    pg_catalog.jsonb_build_object('retention_months', v_old.retention_months, 'cloud_quota_bytes', v_old.cloud_quota_bytes,
                                  'warn_ratio', v_old.warn_ratio, 'cloud_max_file_bytes', v_old.cloud_max_file_bytes),
    pg_catalog.jsonb_build_object('retention_months', v_new.retention_months, 'cloud_quota_bytes', v_new.cloud_quota_bytes,
                                  'warn_ratio', v_new.warn_ratio, 'cloud_max_file_bytes', v_new.cloud_max_file_bytes),
    null, null, null);
  return pg_catalog.jsonb_build_object('ok', true, 'version', v_new.version);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Ownership and privileges (G2/G3)
-- -----------------------------------------------------------------------------
alter function internal.rpc_fail(text, jsonb)                          owner to postgres;
alter function internal.new_invite_code()                              owner to postgres;
alter function internal.norm_invite_code(text)                         owner to postgres;
alter function internal.invite_code_hash(text)                         owner to postgres;
alter function internal.add_device(uuid, uuid, text, text)             owner to postgres;
alter function internal.retire_user_devices(uuid, uuid)                owner to postgres;
alter function internal.cancel_transfers_for(uuid, uuid, text)         owner to postgres;
alter function public.create_family(text, text, uuid, text, text)      owner to postgres;
alter function public.create_invitation(uuid, text, integer)           owner to postgres;
alter function public.list_invitations(uuid)                           owner to postgres;
alter function public.revoke_invitation(uuid)                          owner to postgres;
alter function public.accept_invitation(text, text, uuid, text, text)  owner to postgres;
alter function public.remove_member(uuid, uuid)                        owner to postgres;
alter function public.leave_family(uuid)                               owner to postgres;
alter function public.register_device(uuid, uuid, text, text)          owner to postgres;
alter function public.retire_device(uuid, uuid)                        owner to postgres;
alter function public.update_family_settings(uuid, bigint, jsonb)      owner to postgres;

revoke all on function internal.rpc_fail(text, jsonb)                  from public, anon, authenticated, service_role;
revoke all on function internal.new_invite_code()                      from public, anon, authenticated, service_role;
revoke all on function internal.norm_invite_code(text)                 from public, anon, authenticated, service_role;
revoke all on function internal.invite_code_hash(text)                 from public, anon, authenticated, service_role;
revoke all on function internal.add_device(uuid, uuid, text, text)     from public, anon, authenticated, service_role;
revoke all on function internal.retire_user_devices(uuid, uuid)        from public, anon, authenticated, service_role;
revoke all on function internal.cancel_transfers_for(uuid, uuid, text) from public, anon, authenticated, service_role;

revoke all on function public.create_family(text, text, uuid, text, text)     from public, anon, service_role;
revoke all on function public.create_invitation(uuid, text, integer)          from public, anon, service_role;
revoke all on function public.list_invitations(uuid)                          from public, anon, service_role;
revoke all on function public.revoke_invitation(uuid)                         from public, anon, service_role;
revoke all on function public.accept_invitation(text, text, uuid, text, text) from public, anon, service_role;
revoke all on function public.remove_member(uuid, uuid)                       from public, anon, service_role;
revoke all on function public.leave_family(uuid)                              from public, anon, service_role;
revoke all on function public.register_device(uuid, uuid, text, text)         from public, anon, service_role;
revoke all on function public.retire_device(uuid, uuid)                       from public, anon, service_role;
revoke all on function public.update_family_settings(uuid, bigint, jsonb)     from public, anon, service_role;

grant execute on function public.create_family(text, text, uuid, text, text)     to authenticated;
grant execute on function public.create_invitation(uuid, text, integer)          to authenticated;
grant execute on function public.list_invitations(uuid)                          to authenticated;
grant execute on function public.revoke_invitation(uuid)                         to authenticated;
grant execute on function public.accept_invitation(text, text, uuid, text, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid)                       to authenticated;
grant execute on function public.leave_family(uuid)                              to authenticated;
grant execute on function public.register_device(uuid, uuid, text, text)         to authenticated;
grant execute on function public.retire_device(uuid, uuid)                       to authenticated;
grant execute on function public.update_family_settings(uuid, bigint, jsonb)     to authenticated;
