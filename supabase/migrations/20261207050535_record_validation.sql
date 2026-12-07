-- =============================================================================
-- Migration: record_validation (M5)
-- Target: jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) ONLY
-- Basis: A4.1 revision 9 §4.7, §7.2 step 3.4, §11 M5.
-- Scope: internal.validate_record (server-side record validator, parity with
--        src/lib/validation.ts and with the records_* CHECK constraints) and its
--        field-spec helper. No table, grant, or client-callable object.
--
-- Result contract: validate_record(entity, id, data) returns (code, field).
--   code IS NULL  -> valid.
--   code NOT NULL -> push_changes stores `rejected {code, field}`.
-- Codes (final list for M5): missing_data, invalid_type, too_large,
--   invalid_entity, invalid_id, id_mismatch, unknown_field, missing_field,
--   invalid_format, invalid_enum, out_of_range, too_long, too_many.
-- `field` is a field NAME only (never a value), matching
--   applied_mutations_result_field_format.
--
-- Deliberately NOT checked on the server (clock-dependent, see validation.ts):
--   "not in the future" rules. Client keeps enforcing them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. internal.vr_check(value, spec) -> error code or NULL
--    spec keys: t (type), max, min, enum (array), req (bool, handled by caller)
-- -----------------------------------------------------------------------------
create function internal.vr_check(p_value jsonb, p_spec jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_t    text := p_spec ->> 't';
  v_type text := pg_catalog.jsonb_typeof(p_value);
  v_s    text;
  v_n    numeric;
  v_el   jsonb;
  v_k    text;
begin
  -- JSON null is treated as "absent" by the client validators (v.str/num/... return
  -- undefined); the caller handles required-ness, so null is acceptable here.
  if v_type = 'null' then
    return null;
  end if;

  case v_t
    when 'str' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      if pg_catalog.char_length(p_value #>> '{}') > coalesce((p_spec ->> 'max')::int, 200) then
        return 'too_long';
      end if;
    when 'stamp' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      if pg_catalog.char_length(p_value #>> '{}') not between 1 and 64 then return 'invalid_format'; end if;
    when 'ts' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      v_s := p_value #>> '{}';
      if pg_catalog.char_length(v_s) > 64
         or v_s !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
         or not pg_catalog.pg_input_is_valid(v_s, 'timestamptz') then
        return 'invalid_format';
      end if;
    when 'date' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      v_s := p_value #>> '{}';
      if v_s !~ '^\d{4}-\d{2}-\d{2}$' or not pg_catalog.pg_input_is_valid(v_s, 'date') then
        return 'invalid_format';
      end if;
    when 'time' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      if (p_value #>> '{}') !~ '^([01]\d|2[0-3]):[0-5]\d$' then return 'invalid_format'; end if;
    when 'num' then
      if v_type <> 'number' then return 'invalid_type'; end if;
      v_n := (p_value #>> '{}')::numeric;
      if v_n < (p_spec ->> 'min')::numeric or v_n > (p_spec ->> 'max')::numeric then
        return 'out_of_range';
      end if;
    when 'bool' then
      if v_type <> 'boolean' then return 'invalid_type'; end if;
    when 'enum' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      if not ((p_spec -> 'enum') ? (p_value #>> '{}')) then return 'invalid_enum'; end if;
    when 'id' then
      if v_type <> 'string' then return 'invalid_type'; end if;
      if (p_value #>> '{}') !~ '^[A-Za-z0-9_-]{1,64}$' then return 'invalid_format'; end if;
    when 'idlist' then
      if v_type <> 'array' then return 'invalid_type'; end if;
      if pg_catalog.jsonb_array_length(p_value) > 500 then return 'too_many'; end if;
      for v_el in select e from pg_catalog.jsonb_array_elements(p_value) as a(e) loop
        if pg_catalog.jsonb_typeof(v_el) <> 'string' or (v_el #>> '{}') !~ '^[A-Za-z0-9_-]{1,64}$' then
          return 'invalid_format';
        end if;
      end loop;
    when 'ingredients' then
      if v_type <> 'array' then return 'invalid_type'; end if;
      if pg_catalog.jsonb_array_length(p_value) > 50 then return 'too_many'; end if;
      for v_el in select e from pg_catalog.jsonb_array_elements(p_value) as a(e) loop
        if pg_catalog.jsonb_typeof(v_el) <> 'object' then return 'invalid_type'; end if;
        for v_k in select k from pg_catalog.jsonb_object_keys(v_el) as o(k) loop
          if v_k not in ('name', 'category', 'amount') then return 'unknown_field'; end if;
        end loop;
        if pg_catalog.jsonb_typeof(v_el -> 'name') is distinct from 'string'
           or pg_catalog.btrim(v_el ->> 'name') = '' then return 'missing_field'; end if;
        if pg_catalog.char_length(v_el ->> 'name') > 200 then return 'too_long'; end if;
        if v_el ? 'category' and not (
             pg_catalog.jsonb_typeof(v_el -> 'category') = 'string'
             and (v_el ->> 'category') in ('karbohidrat', 'protein_hewani', 'protein_nabati',
                                            'sayuran', 'buah', 'lemak_tambahan', 'lainnya')) then
          return 'invalid_enum';
        end if;
        if v_el ? 'amount' and pg_catalog.jsonb_typeof(v_el -> 'amount') <> 'null' and (
             pg_catalog.jsonb_typeof(v_el -> 'amount') <> 'string'
             or pg_catalog.char_length(v_el ->> 'amount') > 200) then
          return 'invalid_format';
        end if;
      end loop;
    when 'medications' then
      if v_type <> 'array' then return 'invalid_type'; end if;
      if pg_catalog.jsonb_array_length(p_value) > 30 then return 'too_many'; end if;
      for v_el in select e from pg_catalog.jsonb_array_elements(p_value) as a(e) loop
        if pg_catalog.jsonb_typeof(v_el) <> 'object' then return 'invalid_type'; end if;
        for v_k in select k from pg_catalog.jsonb_object_keys(v_el) as o(k) loop
          if v_k not in ('name', 'dose', 'time') then return 'unknown_field'; end if;
        end loop;
        if pg_catalog.jsonb_typeof(v_el -> 'name') is distinct from 'string'
           or pg_catalog.btrim(v_el ->> 'name') = '' then return 'missing_field'; end if;
        if pg_catalog.char_length(v_el ->> 'name') > 200 then return 'too_long'; end if;
        if v_el ? 'dose' and pg_catalog.jsonb_typeof(v_el -> 'dose') <> 'null' and (
             pg_catalog.jsonb_typeof(v_el -> 'dose') <> 'string'
             or pg_catalog.char_length(v_el ->> 'dose') > 200) then
          return 'invalid_format';
        end if;
        if v_el ? 'time' and pg_catalog.jsonb_typeof(v_el -> 'time') <> 'null' and (
             pg_catalog.jsonb_typeof(v_el -> 'time') <> 'string'
             or (v_el ->> 'time') !~ '^([01]\d|2[0-3]):[0-5]\d$') then
          return 'invalid_format';
        end if;
      end loop;
    when 'any' then
      null;
    else
      raise exception 'vr_check: unknown spec type %', v_t using errcode = 'invalid_parameter_value';
  end case;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. internal.validate_record(entity, id, data) -> (code, field)
-- -----------------------------------------------------------------------------
create function internal.validate_record(
  p_entity text,
  p_id     text,
  p_data   jsonb,
  out code  text,
  out field text
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_spec  jsonb;
  v_key   text;
  v_fspec jsonb;
  v_err   text;
  v_start timestamptz;
  v_end   timestamptz;
  -- Shared field specs
  c_stamp  constant jsonb := '{"t":"stamp","req":true}';
  c_notes  constant jsonb := '{"t":"str","max":2000}';
  c_media  constant jsonb := '{"t":"idlist"}';
  c_short  constant jsonb := '{"t":"str","max":200}';
begin
  code := null; field := null;

  -- records_* CHECK parity (same expressions as M3 constraints)
  if p_entity is null or p_entity not in ('profile', 'growth', 'meals', 'recipes', 'health', 'vaccines',
                                          'milestones', 'documents', 'sleep', 'stools', 'diapers', 'setting') then
    code := 'invalid_entity'; field := 'entity'; return;                          -- records_entity_valid
  end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,64}$'
     or (p_entity = 'profile' and p_id <> 'main')                                    -- records_profile_id
     or (p_entity = 'setting' and p_id not in ('sleepTargetHours', 'sleepUseAgeRecommendation')) then -- records_setting_id
    code := 'invalid_id'; field := 'id'; return;                                   -- records_id_format
  end if;
  if p_data is null then
    code := 'missing_data'; return;                                                -- records_tombstone_shape (active)
  end if;
  if pg_catalog.jsonb_typeof(p_data) <> 'object' then
    code := 'invalid_type'; return;                                                -- records_data_identity
  end if;
  if pg_catalog.octet_length(p_data::text) > 65536 then
    code := 'too_large'; return;                                                   -- records_data_size
  end if;
  if p_entity = 'setting' then
    if not (p_data ? 'key' and pg_catalog.jsonb_typeof(p_data -> 'key') = 'string' and (p_data ->> 'key') = p_id) then
      code := 'id_mismatch'; field := 'key'; return;                               -- records_data_identity
    end if;
  else
    if not (p_data ? 'id' and pg_catalog.jsonb_typeof(p_data -> 'id') = 'string' and (p_data ->> 'id') = p_id) then
      code := 'id_mismatch'; field := 'id'; return;                                -- records_data_identity
    end if;
  end if;

  -- Field whitelist per entity (mirrors src/lib/validation.ts and src/types)
  v_spec := case p_entity
    when 'profile' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'fullName', '{"t":"str","max":200,"req":true}'::jsonb,
      'nickname', c_short,
      'sex', '{"t":"enum","enum":["female","male"],"req":true}'::jsonb,
      'birthDate', '{"t":"date","req":true}'::jsonb,
      'birthTime', '{"t":"time"}'::jsonb,
      'birthWeightKg', '{"t":"num","min":0.3,"max":7}'::jsonb,
      'birthLengthCm', '{"t":"num","min":25,"max":65}'::jsonb,
      'birthHeadCm', '{"t":"num","min":20,"max":45}'::jsonb,
      'bloodType', '{"t":"str","max":10}'::jsonb,
      'photoMediaId', '{"t":"id"}'::jsonb,
      'notes', c_notes,
      'updatedAt', c_stamp)
    when 'growth' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'date', '{"t":"date","req":true}'::jsonb,
      'weightKg', '{"t":"num","min":0.3,"max":60}'::jsonb,
      'lengthCm', '{"t":"num","min":25,"max":150}'::jsonb,
      'lengthMethod', '{"t":"enum","enum":["recumbent","standing"]}'::jsonb,
      'headCm', '{"t":"num","min":20,"max":60}'::jsonb,
      'muacCm', '{"t":"num","min":5,"max":35}'::jsonb,
      'notes', c_notes,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'meals' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'date', '{"t":"date","req":true}'::jsonb,
      'time', '{"t":"time"}'::jsonb,
      'mealType', '{"t":"str","max":200,"req":true}'::jsonb,
      'menu', '{"t":"str","max":200,"req":true}'::jsonb,
      'ingredients', '{"t":"ingredients"}'::jsonb,
      'portion', c_short, 'texture', c_short, 'response', c_short, 'amountEaten', c_short,
      'reaction', c_notes,
      'recipeId', '{"t":"id"}'::jsonb,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'recipes' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'name', '{"t":"str","max":200,"req":true}'::jsonb,
      'ingredients', '{"t":"ingredients"}'::jsonb,
      'steps', '{"t":"str","max":4000}'::jsonb,
      'storage', c_notes,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'health' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'date', '{"t":"date","req":true}'::jsonb,
      'time', '{"t":"time"}'::jsonb,
      'symptoms', '{"t":"str","max":2000,"req":true}'::jsonb,
      'temperatureC', '{"t":"num","min":30,"max":45}'::jsonb,
      'medications', '{"t":"medications"}'::jsonb,
      'consultation', c_notes,
      'provider', c_short,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'vaccines' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'name', '{"t":"str","max":200,"req":true}'::jsonb,
      'dose', c_short,
      'status', '{"t":"enum","enum":["belum","terjadwal","sudah","terlewat"]}'::jsonb,
      'scheduledDate', '{"t":"date"}'::jsonb,
      'givenDate', '{"t":"date"}'::jsonb,
      'place', c_short, 'provider', c_short,
      'reaction', c_notes,
      'nextDoseDate', '{"t":"date"}'::jsonb,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'milestones' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'category', '{"t":"enum","enum":["motorik_kasar","motorik_halus","bahasa","kognitif","sosial_emosional","kemandirian"],"req":true}'::jsonb,
      'title', '{"t":"str","max":200,"req":true}'::jsonb,
      'achievedDate', '{"t":"date"}'::jsonb,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'documents' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'date', '{"t":"date","req":true}'::jsonb,
      'category', '{"t":"str","max":200,"req":true}'::jsonb,
      'description', c_notes,
      'mediaId', '{"t":"id","req":true}'::jsonb,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'sleep' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'startAt', '{"t":"ts","req":true}'::jsonb,
      'endAt', '{"t":"ts"}'::jsonb,
      'type', '{"t":"enum","enum":["siang","malam"],"req":true}'::jsonb,
      'notes', c_notes,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'stools' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'date', '{"t":"date","req":true}'::jsonb,
      'time', '{"t":"time"}'::jsonb,
      'color', '{"t":"enum","enum":["kuning","cokelat","hijau","oranye","merah","hitam","putih_pucat","lainnya"],"req":true}'::jsonb,
      'colorNote', c_short,
      'texture', '{"t":"enum","enum":["cair","lembek","pasta","lunak_berbentuk","padat","keras","lainnya"],"req":true}'::jsonb,
      'textureNote', c_short,
      'volume', '{"t":"enum","enum":["sedikit","sedang","banyak"]}'::jsonb,
      'hasMucus', '{"t":"bool"}'::jsonb, 'hasBlood', '{"t":"bool"}'::jsonb,
      'unusualOdor', '{"t":"bool"}'::jsonb, 'straining', '{"t":"bool"}'::jsonb,
      'difficulty', '{"t":"bool"}'::jsonb,
      'notes', c_notes,
      'mediaIds', c_media,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'diapers' then jsonb_build_object(
      'id', '{"t":"id","req":true}'::jsonb,
      'changedAt', '{"t":"ts","req":true}'::jsonb,
      'urine', '{"t":"enum","enum":["tidak_ada","sedikit","sedang","banyak"],"req":true}'::jsonb,
      'notes', c_notes,
      'createdAt', c_stamp, 'updatedAt', c_stamp)
    when 'setting' then jsonb_build_object(
      'key', '{"t":"str","max":64,"req":true}'::jsonb,
      'value', case p_id
                 when 'sleepTargetHours' then '{"t":"num","min":4,"max":20,"req":true}'::jsonb
                 else '{"t":"bool","req":true}'::jsonb
               end)
  end;

  -- unknown fields (sorted for a deterministic `field`)
  for v_key in select k from pg_catalog.jsonb_object_keys(p_data) as o(k) order by k collate "C" loop
    if not (v_spec ? v_key) then
      code := 'unknown_field'; field := pg_catalog.left(pg_catalog.regexp_replace(v_key, '[^A-Za-z0-9_.]', '_', 'g'), 64);
      if field = '' then field := null; end if;
      return;
    end if;
  end loop;

  -- per-field checks (sorted)
  for v_key, v_fspec in select k, s from pg_catalog.jsonb_each(v_spec) as e(k, s) order by k collate "C" loop
    if (v_fspec ->> 'req')::boolean is true and (
         not (p_data ? v_key)
         or pg_catalog.jsonb_typeof(p_data -> v_key) = 'null'
         or (pg_catalog.jsonb_typeof(p_data -> v_key) = 'string' and pg_catalog.btrim(p_data ->> v_key) = '')) then
      code := 'missing_field'; field := v_key; return;
    end if;
    if p_data ? v_key then
      v_err := internal.vr_check(p_data -> v_key, v_fspec);
      if v_err is not null then
        code := v_err; field := v_key; return;
      end if;
    end if;
  end loop;

  -- cross-field rules (mirrors validation.ts)
  if p_entity = 'growth'
     and pg_catalog.jsonb_typeof(p_data -> 'weightKg') is distinct from 'number'
     and pg_catalog.jsonb_typeof(p_data -> 'lengthCm') is distinct from 'number'
     and pg_catalog.jsonb_typeof(p_data -> 'headCm') is distinct from 'number'
     and pg_catalog.jsonb_typeof(p_data -> 'muacCm') is distinct from 'number' then
    code := 'missing_field'; field := 'weightKg'; return;
  end if;
  if p_entity = 'vaccines' then
    if (p_data ->> 'status') = 'sudah' and pg_catalog.jsonb_typeof(p_data -> 'givenDate') is distinct from 'string' then
      code := 'missing_field'; field := 'givenDate'; return;
    end if;
    if (p_data ->> 'status') = 'terjadwal' and pg_catalog.jsonb_typeof(p_data -> 'scheduledDate') is distinct from 'string' then
      code := 'missing_field'; field := 'scheduledDate'; return;
    end if;
  end if;
  if p_entity = 'sleep' and pg_catalog.jsonb_typeof(p_data -> 'endAt') = 'string' then
    v_start := (p_data ->> 'startAt')::timestamptz;
    v_end   := (p_data ->> 'endAt')::timestamptz;
    if v_end <= v_start or v_end - v_start > interval '24 hours' then
      code := 'out_of_range'; field := 'endAt'; return;
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Privileges (G3/D3): internal implementation functions, no client access.
-- -----------------------------------------------------------------------------
alter function internal.vr_check(jsonb, jsonb) owner to postgres;
alter function internal.validate_record(text, text, jsonb) owner to postgres;
revoke all on function internal.vr_check(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function internal.validate_record(text, text, jsonb) from public, anon, authenticated, service_role;
