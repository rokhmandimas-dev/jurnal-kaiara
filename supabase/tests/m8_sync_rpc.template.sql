-- =============================================================================
-- Migration: sync_rpc (M8)
-- Target: jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) ONLY
-- Basis: A4.1 revision 9 §7.1–§7.3, §7.2.1–§7.2.3 (rules 7–8, stage 5), §8, §9, §11 M8.
-- Scope: public.push_changes, public.pull_changes, public.get_deleted_snapshot,
--        public.list_audit; internal helpers; golden-vector DO block.
-- Golden vectors: copied mechanically from
--   supabase/verification/20261206154842_mutation_hash_v1_golden.sql
--   (SHA-256 98f83c0abf237da2dac02d9d8a549f6c8b321041425ba7f6addcc1bc8ca0b257),
--   N = 32, digest 0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f.
-- Order: functions → DO block (V1–V10, digest, canaries, _v1 over all vectors)
--        → grants. GRANT EXECUTE push_changes TO authenticated is the LAST statement.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Protocol constants (K13)
-- -----------------------------------------------------------------------------
create function internal.sync_protocol_version()
returns integer language sql immutable set search_path = '' as $$ select 1 $$;

create function internal.sync_min_protocol_version()
returns integer language sql immutable set search_path = '' as $$ select 1 $$;

-- -----------------------------------------------------------------------------
-- 2. Canary vectors (subset of the golden set; checked against it in the DO block)
-- -----------------------------------------------------------------------------
create function internal.hash_v1_canaries()
returns table (vector_id text, input_literal text, expected_hex text)
language sql immutable set search_path = ''
as $c$
  select * from (values
@@CANARIES@@
  ) as v(vector_id, input_literal, expected_hex)
$c$;

-- Guard (§7.2.3 rule 7). Returns true only if the server version is verified and
-- every canary matches. Canaries are not computed when the version is unknown.
create function internal.hash_v1_guard_ok()
returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  r record;
begin
  if not (pg_catalog.current_setting('server_version_num')::integer
          = any (internal.hash_v1_verified_server_versions())) then
    return false;
  end if;
  for r in select * from internal.hash_v1_canaries() loop
    if pg_catalog.encode(internal.mutation_hash_v1(
         r.input_literal::jsonb ->> 'entity', r.input_literal::jsonb ->> 'id', r.input_literal::jsonb ->> 'op',
         (r.input_literal::jsonb ->> 'base_version')::bigint, r.input_literal::jsonb -> 'data'), 'hex')
       is distinct from r.expected_hex then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Core result from a stored applied_mutations row (§7.2.2).
create function internal.mutation_core(p_status smallint, p_version bigint, p_seq bigint, p_code text, p_field text)
returns jsonb language sql immutable set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'status', case p_status when 1 then 'applied' when 2 then 'conflict' when 3 then 'rejected' when 4 then 'invariant' end,
    'version', p_version, 'seq', p_seq, 'code', p_code, 'field', p_field);
$$;

-- Live server state of a record for conflict responses (§7.2.2).
create function internal.record_server_state(p_family_id uuid, p_entity text, p_id text)
returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(
    (select case when r.deleted_at is null
                 then pg_catalog.jsonb_build_object('version', r.version, 'exists', true, 'deleted', false, 'data', r.data)
                 else pg_catalog.jsonb_build_object('version', r.version, 'exists', true, 'deleted', true) end
       from public.records r
      where r.family_id = p_family_id and r.entity = p_entity and r.id = p_id),
    pg_catalog.jsonb_build_object('version', 0, 'exists', false, 'deleted', false));
$$;

-- Shape check of one mutation (§7.2 step 1, AMD-5). Returns true when valid.
create function internal.mutation_shape_ok(m jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  v_op text;
begin
  if pg_catalog.jsonb_typeof(m) <> 'object' then return false; end if;
  if pg_catalog.jsonb_typeof(m -> 'mutation_id') <> 'string'
     or (m ->> 'mutation_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(m -> 'client_seq') <> 'number'
     or (m -> 'client_seq')::text !~ '^[1-9][0-9]{0,18}$'
     or (m -> 'client_seq')::text::numeric > 9223372036854775807 then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(m -> 'base_version') <> 'number'
     or (m -> 'base_version')::text !~ '^(0|[1-9][0-9]{0,18})$'
     or (m -> 'base_version')::text::numeric > 9223372036854775807 then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(m -> 'entity') <> 'string'
     or (m ->> 'entity') not in ('profile','growth','meals','recipes','health','vaccines','milestones',
                                 'documents','sleep','stools','diapers','setting') then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(m -> 'id') <> 'string'
     or (m ->> 'id') !~ '^[A-Za-z0-9_-]{1,64}$'
     or ((m ->> 'entity') = 'profile' and (m ->> 'id') <> 'main')
     or ((m ->> 'entity') = 'setting' and (m ->> 'id') not in ('sleepTargetHours', 'sleepUseAgeRecommendation')) then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(m -> 'op') <> 'string' then return false; end if;
  v_op := m ->> 'op';
  if v_op in ('upsert', 'restore') then
    return pg_catalog.jsonb_typeof(m -> 'data') = 'object';
  elsif v_op = 'delete' then
    return not (m ? 'data') or pg_catalog.jsonb_typeof(m -> 'data') = 'null';
  end if;
  return false;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. push_changes (§7.2)
-- -----------------------------------------------------------------------------
create function public.push_changes(
  p_family_id uuid,
  p_device_id uuid,
  p_protocol  integer,
  p_mutations jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_status    text;
  v_dev       public.devices%rowtype;
  v_n         integer;
  v_m         jsonb;
  v_prev_seq  bigint := 0;
  v_ids       uuid[] := '{}';
  v_out       jsonb := '[]'::jsonb;
  v_mid       uuid;
  v_cseq      bigint;
  v_entity    text;
  v_rid       text;
  v_op        text;
  v_base      bigint;
  v_data      jsonb;
  v_hash      bytea;
  v_am        internal.applied_mutations%rowtype;
  v_watermark bigint;
  v_row       public.records%rowtype;
  v_exists    boolean;
  r_status    smallint;
  r_version   bigint;
  r_seq       bigint;
  r_code      text;
  r_field     text;
  r_server    jsonb;
  v_vcode     text;
  v_vfield    text;
  v_c         text;
  v_s         text;
  v_t         text;
  v_res       jsonb;
  v_last      bigint;
begin
  -- 1. call validation (no writes before all checks pass)
  if v_uid is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_device_id is null or p_protocol is null
     or p_mutations is null or pg_catalog.jsonb_typeof(p_mutations) <> 'array' then
    return internal.rpc_fail('invalid_batch');
  end if;
  v_n := pg_catalog.jsonb_array_length(p_mutations);
  if v_n > 200 or pg_catalog.octet_length(p_mutations::text) > 1048576 then
    return internal.rpc_fail('too_large');
  end if;
  if p_protocol < internal.sync_min_protocol_version() then
    return internal.rpc_fail('client_outdated', pg_catalog.jsonb_build_object(
      'min_protocol_version', internal.sync_min_protocol_version()));
  end if;
  for v_m in select e from pg_catalog.jsonb_array_elements(p_mutations) as a(e) loop
    if not internal.mutation_shape_ok(v_m) then return internal.rpc_fail('invalid_batch'); end if;
    v_cseq := (v_m ->> 'client_seq')::bigint;
    v_mid  := (v_m ->> 'mutation_id')::uuid;
    if v_cseq <= v_prev_seq or v_mid = any (v_ids) then return internal.rpc_fail('invalid_batch'); end if;
    v_prev_seq := v_cseq;
    v_ids := v_ids || v_mid;
  end loop;
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;
  select f.status into v_status from public.families f where f.id = p_family_id;
  if v_status is distinct from 'active' then return internal.rpc_fail('family_archived'); end if;
  select * into v_dev from public.devices d where d.id = p_device_id;
  if not found or v_dev.family_id <> p_family_id or v_dev.user_id <> v_uid then
    return internal.rpc_fail('unknown_device');
  end if;
  if v_dev.retired_at is not null then return internal.rpc_fail('device_retired'); end if;
  -- hash compatibility guard (version, then canaries) BEFORE any mutation hash
  if not internal.hash_v1_guard_ok() then return internal.rpc_fail('sync_paused'); end if;

  -- 2. lock
  perform internal.lock_family(p_family_id);
  select d.applied_client_seq into v_watermark from public.devices d where d.id = p_device_id for update;

  -- 3. per mutation
  for v_m in select e from pg_catalog.jsonb_array_elements(p_mutations) as a(e) loop
    v_mid    := (v_m ->> 'mutation_id')::uuid;
    v_cseq   := (v_m ->> 'client_seq')::bigint;
    v_entity := v_m ->> 'entity';
    v_rid    := v_m ->> 'id';
    v_op     := v_m ->> 'op';
    v_base   := (v_m ->> 'base_version')::bigint;
    v_data   := case when v_op = 'delete' then 'null'::jsonb else v_m -> 'data' end;

    -- 3.1 hash
    v_hash := internal.mutation_hash_v1(v_entity, v_rid, v_op, v_base, v_data);

    -- 3.2 idempotency
    select * into v_am from internal.applied_mutations a
     where a.family_id = p_family_id and a.mutation_id = v_mid;
    if found then
      -- payload_hash_version is always 1 (CHECK); compare with _v1
      if v_am.payload_hash = v_hash then
        v_res := internal.mutation_core(v_am.status, v_am.version, v_am.seq, v_am.result_code, v_am.result_field)
                 || pg_catalog.jsonb_build_object('mutation_id', v_mid, 'replayed', true);
        if v_am.status = 2 then
          v_res := v_res || pg_catalog.jsonb_build_object('server',
                     internal.record_server_state(p_family_id, v_am.entity, v_am.record_id));
        end if;
      else
        v_res := pg_catalog.jsonb_build_object('mutation_id', v_mid, 'status', 'mutation_id_reused', 'replayed', false,
                   'stored', internal.mutation_core(v_am.status, v_am.version, v_am.seq, v_am.result_code, v_am.result_field));
      end if;
      v_out := v_out || pg_catalog.jsonb_build_array(v_res);
      continue;
    end if;

    -- 3.3 watermark
    if v_cseq <= v_watermark then
      v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
                 'mutation_id', v_mid, 'status', 'seq_reused', 'replayed', false));
      continue;
    end if;

    -- 3.4 subtransaction
    r_status := null; r_version := null; r_seq := null; r_code := null; r_field := null; r_server := null;
    begin
      if v_op in ('upsert', 'restore') then
        select vr.code, vr.field into v_vcode, v_vfield from internal.validate_record(v_entity, v_rid, v_data) vr;
      else
        v_vcode := null;
      end if;

      if v_vcode is not null then
        r_status := 3; r_code := v_vcode; r_field := v_vfield;
      else
        select * into v_row from public.records r
         where r.family_id = p_family_id and r.entity = v_entity and r.id = v_rid
         for update;
        v_exists := found;

        if v_op = 'upsert' then
          if not v_exists then
            if v_base = 0 then
              r_seq := internal.next_seq(p_family_id, 1);
              insert into public.records (family_id, entity, id, data, version, seq,
                                          created_at, created_by, created_device,
                                          updated_at, updated_by, updated_device)
              values (p_family_id, v_entity, v_rid, v_data, 1, r_seq,
                      pg_catalog.now(), v_uid, p_device_id, pg_catalog.now(), v_uid, p_device_id);
              r_status := 1; r_version := 1;
              perform internal.write_audit(p_family_id, 'user', 'create', v_entity, v_rid, 1, null, v_data,
                                           null, p_device_id, v_mid);
            else
              r_status := 2; r_version := 0; r_code := 'not_found';
            end if;
          elsif v_row.deleted_at is not null then
            r_status := 2; r_version := v_row.version; r_code := 'deleted';
          elsif v_base = v_row.version then
            r_seq := internal.next_seq(p_family_id, 1);
            r_version := v_row.version + 1;
            update public.records
               set data = v_data, version = r_version, seq = r_seq,
                   updated_at = pg_catalog.now(), updated_by = v_uid, updated_device = p_device_id
             where family_id = p_family_id and entity = v_entity and id = v_rid;
            r_status := 1;
            perform internal.write_audit(p_family_id, 'user', 'update', v_entity, v_rid, r_version, v_row.data, v_data,
                                         null, p_device_id, v_mid);
          else
            r_status := 2; r_version := v_row.version; r_code := 'version_mismatch';
          end if;

        elsif v_op = 'delete' then
          if not v_exists then
            r_status := 1; r_version := 0; r_code := 'noop_already_deleted';
          elsif v_row.deleted_at is not null then
            r_status := 1; r_version := v_row.version; r_code := 'noop_already_deleted';
          elsif v_base = v_row.version then
            r_seq := internal.next_seq(p_family_id, 1);
            r_version := v_row.version + 1;
            update public.records
               set data = null, version = r_version, seq = r_seq,
                   updated_at = pg_catalog.now(), updated_by = v_uid, updated_device = p_device_id,
                   deleted_at = pg_catalog.now(), deleted_by = v_uid, deleted_device = p_device_id
             where family_id = p_family_id and entity = v_entity and id = v_rid;
            r_status := 1;
            perform internal.write_audit(p_family_id, 'user', 'delete', v_entity, v_rid, r_version, v_row.data, null,
                                         null, p_device_id, v_mid);
          else
            r_status := 2; r_version := v_row.version; r_code := 'version_mismatch';
          end if;

        else -- restore
          if not v_exists then
            r_status := 2; r_version := 0; r_code := 'not_found';
          elsif v_row.deleted_at is null then
            r_status := 2; r_version := v_row.version; r_code := 'not_deleted';
          elsif v_base = v_row.version then
            r_seq := internal.next_seq(p_family_id, 1);
            r_version := v_row.version + 1;
            update public.records
               set data = v_data, version = r_version, seq = r_seq,
                   updated_at = pg_catalog.now(), updated_by = v_uid, updated_device = p_device_id,
                   deleted_at = null, deleted_by = null, deleted_device = null
             where family_id = p_family_id and entity = v_entity and id = v_rid;
            r_status := 1;
            perform internal.write_audit(p_family_id, 'user', 'restore', v_entity, v_rid, r_version, null, v_data,
                                         null, p_device_id, v_mid);
          else
            r_status := 2; r_version := v_row.version; r_code := 'version_mismatch';
          end if;
        end if;

        if r_status = 2 then
          r_server := internal.record_server_state(p_family_id, v_entity, v_rid);
        end if;
      end if;
    exception
      when unique_violation then
        get stacked diagnostics v_c = constraint_name, v_s = schema_name, v_t = table_name;
        if v_s = 'public' and v_t = 'records' and v_c = 'one_active_sleep' then
          r_status := 4; r_version := null; r_seq := null; r_code := 'sleep_active_exists'; r_field := null; r_server := null;
        else
          raise;
        end if;
      when check_violation then
        get stacked diagnostics v_c = constraint_name, v_s = schema_name, v_t = table_name;
        if v_s = 'public' and v_t = 'records' and v_c in ('records_entity_valid', 'records_id_format',
             'records_profile_id', 'records_setting_id', 'records_data_identity', 'records_data_size',
             'records_tombstone_shape', 'records_version_positive') then
          r_status := 3; r_version := null; r_seq := null; r_code := 'record_constraint'; r_field := v_c; r_server := null;
        else
          raise;
        end if;
    end;

    insert into internal.applied_mutations (family_id, mutation_id, device_id, client_seq, payload_hash,
                                            payload_hash_version, entity, record_id, status, version, seq,
                                            result_code, result_field)
    values (p_family_id, v_mid, p_device_id, v_cseq, v_hash, 1, v_entity, v_rid, r_status, r_version, r_seq,
            r_code, r_field);

    -- 3.5 watermark (terminal result only)
    v_watermark := v_cseq;

    v_res := internal.mutation_core(r_status, r_version, r_seq, r_code, r_field)
             || pg_catalog.jsonb_build_object('mutation_id', v_mid, 'replayed', false);
    if r_status = 2 then v_res := v_res || pg_catalog.jsonb_build_object('server', r_server); end if;
    v_out := v_out || pg_catalog.jsonb_build_array(v_res);
  end loop;

  update public.devices set applied_client_seq = v_watermark, last_seen_at = pg_catalog.now()
   where id = p_device_id;
  select f.last_seq into v_last from public.families f where f.id = p_family_id;
  return pg_catalog.jsonb_build_object('ok', true, 'results', v_out, 'last_seq', v_last);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. pull_changes (§7.3)
-- -----------------------------------------------------------------------------
create function public.pull_changes(p_family_id uuid, p_since_seq bigint, p_limit integer default 500)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fam   public.families%rowtype;
  v_hw    bigint;
  v_rows  jsonb;
  v_cnt   integer;
  v_s     bigint;
  v_next  bigint;
  v_more  boolean;
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_since_seq is null or p_since_seq < 0
     or p_limit is null or p_limit < 1 or p_limit > 500 then
    return internal.rpc_fail('invalid_argument');
  end if;
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;

  select * into v_fam from public.families f where f.id = p_family_id;
  v_hw := v_fam.last_seq;
  if p_since_seq > v_hw then
    return internal.rpc_fail('cursor_ahead', pg_catalog.jsonb_build_object('last_seq', v_hw));
  end if;

  -- One statement = one snapshot; bounded by hw.
  with u as (
    select r.seq, pg_catalog.jsonb_build_object(
             't', 'record', 'seq', r.seq, 'entity', r.entity, 'id', r.id, 'version', r.version,
             'deleted', r.deleted_at is not null, 'data', r.data,
             'updated_at', r.updated_at, 'updated_by', r.updated_by) as row
      from public.records r
     where r.family_id = p_family_id and r.seq > p_since_seq and r.seq <= v_hw
    union all
    select m.seq, (pg_catalog.to_jsonb(m) - 'family_id' - 'cleanup_lock' - 'cleanup_batch_id')
                  || pg_catalog.jsonb_build_object('t', 'media')
      from public.media_objects m
     where m.family_id = p_family_id and m.seq > p_since_seq and m.seq <= v_hw
    union all
    select s.seq, pg_catalog.jsonb_build_object(
             't', 'settings', 'seq', s.seq, 'version', s.version, 'retention_months', s.retention_months,
             'cloud_quota_bytes', s.cloud_quota_bytes, 'warn_ratio', s.warn_ratio,
             'cloud_max_file_bytes', s.cloud_max_file_bytes, 'updated_at', s.updated_at)
      from public.family_settings s
     where s.family_id = p_family_id and s.seq > p_since_seq and s.seq <= v_hw
    union all
    select fm.seq, pg_catalog.jsonb_build_object(
             't', 'member', 'seq', fm.seq, 'user_id', fm.user_id, 'display_name', fm.display_name,
             'role', fm.role, 'joined_at', fm.joined_at, 'removed_at', fm.removed_at)
      from public.family_members fm
     where fm.family_id = p_family_id and fm.seq > p_since_seq and fm.seq <= v_hw
    union all
    select d.seq, pg_catalog.jsonb_build_object(
             't', 'device', 'seq', d.seq, 'id', d.id, 'user_id', d.user_id, 'label', d.label,
             'platform', d.platform, 'created_at', d.created_at, 'retired_at', d.retired_at)
      from public.devices d
     where d.family_id = p_family_id and d.seq > p_since_seq and d.seq <= v_hw
    union all
    select o.seq, pg_catalog.jsonb_build_object(
             't', 'owner_transfer', 'seq', o.seq, 'id', o.id, 'from_user', o.from_user, 'to_user', o.to_user,
             'status', o.status, 'expires_at', o.expires_at, 'decided_at', o.decided_at)
      from public.owner_transfers o
     where o.family_id = p_family_id and o.seq > p_since_seq and o.seq <= v_hw
  ),
  lim as (
    select u.seq from u order by u.seq limit p_limit + 1
  ),
  cut as (
    select case when count(*) > p_limit
                then (select l.seq from lim l order by l.seq offset p_limit - 1 limit 1) end as s,
           count(*)::integer as n
      from lim
  )
  select c.s, c.n,
         coalesce((select pg_catalog.jsonb_agg(u.row order by u.seq) from u
                    where c.s is null or u.seq <= c.s), '[]'::jsonb)
    from cut c
    into v_s, v_cnt, v_rows;

  if v_s is null then
    v_next := v_hw; v_more := false;
  else
    v_next := v_s; v_more := true;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'family_id', p_family_id,
    'since_seq', p_since_seq,
    'next_seq', v_next,
    'has_more', v_more,
    'last_seq', v_hw,
    'protocol_version', internal.sync_protocol_version(),
    'min_protocol_version', internal.sync_min_protocol_version(),
    'family_status', v_fam.status,
    'replaced_by', v_fam.replaced_by,
    'changes', v_rows);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. get_deleted_snapshot / list_audit (K5)
-- -----------------------------------------------------------------------------
create function public.get_deleted_snapshot(p_family_id uuid, p_entity text, p_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.audit_log%rowtype;
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_entity is null or p_id is null then return internal.rpc_fail('invalid_argument'); end if;
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;
  select * into v_a from public.audit_log a
   where a.family_id = p_family_id and a.entity = p_entity and a.record_id = p_id and a.op = 'delete'
   order by a.id desc limit 1;
  if not found then return internal.rpc_fail('not_found'); end if;
  if v_a.snapshot_purged_at is not null or v_a.before is null then
    return internal.rpc_fail('snapshot_purged');
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'version', v_a.version, 'deleted_at', v_a.at, 'data', v_a.before);
end;
$$;

create function public.list_audit(p_family_id uuid, p_before_id bigint default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return internal.rpc_fail('not_authenticated'); end if;
  if p_family_id is null or p_limit is null or p_limit < 1 or p_limit > 200 then
    return internal.rpc_fail('invalid_argument');
  end if;
  if not public.is_member(p_family_id) then return internal.rpc_fail('not_member'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'entries', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', x.id, 'at', x.at, 'actor', x.actor, 'actor_kind', x.actor_kind, 'device_id', x.device_id,
             'op', x.op, 'entity', x.entity, 'record_id', x.record_id, 'version', x.version, 'note', x.note)
           order by x.id desc)
      from (select a.* from public.audit_log a
             where a.family_id = p_family_id and (p_before_id is null or a.id < p_before_id)
             order by a.id desc limit p_limit) x), '[]'::jsonb));
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Ownership and revokes (grants for push_changes come last, after the DO block)
-- -----------------------------------------------------------------------------
alter function internal.sync_protocol_version()                      owner to postgres;
alter function internal.sync_min_protocol_version()                  owner to postgres;
alter function internal.hash_v1_canaries()                           owner to postgres;
alter function internal.hash_v1_guard_ok()                           owner to postgres;
alter function internal.mutation_core(smallint, bigint, bigint, text, text) owner to postgres;
alter function internal.record_server_state(uuid, text, text)        owner to postgres;
alter function internal.mutation_shape_ok(jsonb)                     owner to postgres;
alter function public.push_changes(uuid, uuid, integer, jsonb)       owner to postgres;
alter function public.pull_changes(uuid, bigint, integer)            owner to postgres;
alter function public.get_deleted_snapshot(uuid, text, text)         owner to postgres;
alter function public.list_audit(uuid, bigint, integer)              owner to postgres;

revoke all on function internal.sync_protocol_version()               from public, anon, authenticated, service_role;
revoke all on function internal.sync_min_protocol_version()           from public, anon, authenticated, service_role;
revoke all on function internal.hash_v1_canaries()                    from public, anon, authenticated, service_role;
revoke all on function internal.hash_v1_guard_ok()                    from public, anon, authenticated, service_role;
revoke all on function internal.mutation_core(smallint, bigint, bigint, text, text) from public, anon, authenticated, service_role;
revoke all on function internal.record_server_state(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function internal.mutation_shape_ok(jsonb)              from public, anon, authenticated, service_role;
revoke all on function public.push_changes(uuid, uuid, integer, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.pull_changes(uuid, bigint, integer)      from public, anon, service_role;
revoke all on function public.get_deleted_snapshot(uuid, text, text)  from public, anon, service_role;
revoke all on function public.list_audit(uuid, bigint, integer)       from public, anon, service_role;

grant execute on function public.pull_changes(uuid, bigint, integer)     to authenticated;
grant execute on function public.get_deleted_snapshot(uuid, text, text) to authenticated;
grant execute on function public.list_audit(uuid, bigint, integer)      to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Golden-vector verification (§7.2.3 rule 8, stage 5). Any failure aborts M8.
-- -----------------------------------------------------------------------------
do $golden$
declare
  c_expected_n      constant bigint := 32;
  c_expected_digest constant text   := '0a99f0c4c4da54a566b394877b8d5487fec7a861597b24b288e63b92cbb8425f';
  v_n bigint; v_ok boolean; v_digest text; v_bad text;
begin
  create temp table _golden (vector_id text, input_literal text, expected_hex text) on commit drop;
  insert into _golden (vector_id, input_literal, expected_hex) values
@@VECTORS@@
  ;

  -- V1 NULL
  select count(*) = count(vector_id) and count(*) = count(input_literal) and count(*) = count(expected_hex), count(*)
    into v_ok, v_n from _golden;
  if not v_ok then raise exception 'M8 golden: V1 NULL'; end if;
  -- V2 pattern
  if exists (select 1 from _golden where vector_id !~ '^[A-Za-z0-9_-]{1,32}$'
                                      or octet_length(vector_id) <> char_length(vector_id)) then
    raise exception 'M8 golden: V2 vector_id pattern'; end if;
  -- V3 unique
  if (select count(distinct vector_id) from _golden) <> v_n then raise exception 'M8 golden: V3 duplicate vector_id'; end if;
  -- V4 JSON valid (cast errors abort)
  perform input_literal::json, input_literal::jsonb from _golden;
  -- V5 exactly five keys, checked on json (not jsonb)
  if exists (select 1 from _golden g
              where json_typeof(g.input_literal::json) <> 'object'
                 or (select count(*) from json_object_keys(g.input_literal::json)) <> 5
                 or (select count(distinct k) from json_object_keys(g.input_literal::json) k) <> 5
                 or (select array_agg(k order by k) from json_object_keys(g.input_literal::json) k)
                    <> array['base_version','data','entity','id','op']) then
    raise exception 'M8 golden: V5 keys'; end if;
  -- V6 field types
  if exists (select 1 from _golden g, lateral (select g.input_literal::jsonb as i) j
              where jsonb_typeof(j.i -> 'entity') <> 'string' or jsonb_typeof(j.i -> 'id') <> 'string'
                 or jsonb_typeof(j.i -> 'op') <> 'string' or jsonb_typeof(j.i -> 'base_version') <> 'number'
                 or (j.i -> 'base_version')::text !~ '^-?(0|[1-9][0-9]*)$'
                 or (j.i -> 'base_version')::text::numeric not between -9223372036854775808 and 9223372036854775807
                 or jsonb_typeof(j.i -> 'data') not in ('object', 'null')) then
    raise exception 'M8 golden: V6 field types'; end if;
  -- V7 byte format
  if exists (select 1 from _golden
              where input_literal ~ E'[\\t\\n\\r]' or input_literal ~ '^\s' or input_literal ~ '\s$'
                 or left(input_literal, 1) = U&'\FEFF') then
    raise exception 'M8 golden: V7 byte format'; end if;
  -- V8 hex
  if exists (select 1 from _golden where expected_hex !~ '^[0-9a-f]{64}$') then
    raise exception 'M8 golden: V8 expected_hex'; end if;
  -- V9 count
  if v_n <> c_expected_n then raise exception 'M8 golden: V9 count % <> %', v_n, c_expected_n; end if;

  -- digest (canonical expression, A4.1 §7.2.3 rule 8)
  select
    encode(sha256(convert_to(
      string_agg(vector_id || E'\t' || input_literal || E'\t' || expected_hex,
                 E'\n' ORDER BY vector_id COLLATE "C"),
      'UTF8')), 'hex')
    into v_digest from _golden;
  if v_digest is distinct from c_expected_digest then
    raise exception 'M8 golden: digest % <> %', v_digest, c_expected_digest; end if;

  -- canaries ⊂ golden set, identical triples
  if (select count(*) from internal.hash_v1_canaries()) < 5 then raise exception 'M8 golden: fewer than 5 canaries'; end if;
  select string_agg(c.vector_id, ',') into v_bad
    from internal.hash_v1_canaries() c
    left join _golden g on g.vector_id = c.vector_id
   where g.vector_id is null or g.input_literal is distinct from c.input_literal or g.expected_hex is distinct from c.expected_hex;
  if v_bad is not null then raise exception 'M8 golden: canary mismatch %', v_bad; end if;

  -- _v1 over every vector
  select string_agg(vector_id, ',') into v_bad from _golden g
   where encode(internal.mutation_hash_v1(g.input_literal::jsonb ->> 'entity', g.input_literal::jsonb ->> 'id',
                  g.input_literal::jsonb ->> 'op', (g.input_literal::jsonb ->> 'base_version')::bigint,
                  g.input_literal::jsonb -> 'data'), 'hex') is distinct from g.expected_hex;
  if v_bad is not null then raise exception 'M8 golden: _v1 mismatch %', v_bad; end if;

  -- guard itself must pass on this server
  if not internal.hash_v1_guard_ok() then raise exception 'M8 golden: guard not ok on this server'; end if;
end
$golden$;

-- LAST STATEMENT (§7.2.3 rule 8 stage 5)
grant execute on function public.push_changes(uuid, uuid, integer, jsonb) to authenticated;
