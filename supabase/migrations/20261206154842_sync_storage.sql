-- =============================================================================
-- Migration : sync_storage (M3)
-- Target    : staging jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) SAJA
-- Dasar     : docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md revisi 9 (final)
--             §2, §3.2 (G1–G6), §4.7, §4.8, §4.9, §7.2.3, §9, §11 (M3)
--             docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md revisi 3 (final)
--             §1.1, §4, §5, §6, §10, §12
-- Verifikasi: supabase/verification/<versi>_sync_storage.sql (SELECT saja),
--             <versi> = versi yang diberikan server saat apply_migration
--             (supabase/README.md langkah 5). Isi file ini sengaja tidak
--             menyebut versinya sendiri agar tetap identik dengan catatan server.
-- Prasyarat : 20261206091344_security_baseline (A3), 20261206122403_family_core (M1),
--             20261206131020_family_invitations (M2)
--
-- Transaksi: apply_migration menjalankan seluruh file ini dalam satu transaksi.
-- File ini sengaja TANPA BEGIN/COMMIT eksplisit (sama dengan A3, M1, M2).
-- Bila satu pernyataan gagal, seluruh migration batal.
--
-- Isi (skema saja, M3 §1.1):
--   1. public.records            + constraint kontrak, UNIQUE seq, one_active_sleep
--   2. public.audit_log          + CHECK (op, entity), 3 index
--   3. internal.applied_mutations + CHECK applied_mutations_result_shape
--   4. fungsi trigger internal.audit_log_guard, internal.audit_log_no_truncate,
--      internal.applied_mutations_no_update, beserta tiga trigger
--   5. internal.write_audit (11 parameter)
--   6. internal.mutation_hash_v1 (STABLE) dan
--      internal.hash_v1_verified_server_versions() = {170012}
--   7. privilege, RLS, dan policy records_select_member
--
-- Tidak ada di M3 (M3 §1.2): RPC apa pun (push_changes, pull_changes,
-- get_deleted_snapshot, list_audit → M8), validate_record (M5), media_objects
-- (M4), purge snapshot dan pg_cron (M11), vektor emas hash v1 (setelah M3,
-- persetujuan terpisah). noop_identical TIDAK ada (Q7 final, AMD-13).
--
-- Tidak ada: grant untuk anon atau service_role; grant tulis untuk siapa pun;
-- fungsi SECURITY DEFINER baru; publikasi realtime (G6); FORCE ROW LEVEL
-- SECURITY. Tidak ada perubahan objek A3/M1/M2 (FK baru hanya menambah trigger
-- RI internal pada public.families). Tidak ada DROP, TRUNCATE, DELETE, ALTER ROLE.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. public.records (A4.1 §4.7; M3 §4.1, §5.1)
--
--   * data NULL = tombstone. Timestamp dan identitas tanpa default: semua diisi
--     RPC (M3-Q3). created_by/updated_by/deleted_by dan *_device tanpa FK
--     (M3-Q2, AMD-2).
--   * Nama constraint adalah KONTRAK: handler check_violation M8 (daftar
--     tertutup) dan fixture paritas M5 merujuknya (A4.1 §4.7, M3 §8.4).
--   * Setiap CHECK null-safe: untuk baris yang lolos NOT NULL, ekspresinya
--     selalu true/false, tidak pernah NULL (M3 §5, R-T5).
--   * records_data_size: octet_length(data::text) <= 65536 (AMD-8, Q12).
--   * records_family_seq_key: UNIQUE (family_id, seq) (AMD-6, Q9).
--   * Semua constraint NOT DEFERRABLE (bawaan).
-- -----------------------------------------------------------------------------
create table public.records (
  family_id      uuid        not null,
  entity         text        not null,
  id             text        not null,
  data           jsonb       null,
  version        bigint      not null,
  seq            bigint      not null,
  created_at     timestamptz not null,
  created_by     uuid        not null,
  created_device uuid        null,
  updated_at     timestamptz not null,
  updated_by     uuid        not null,
  updated_device uuid        null,
  deleted_at     timestamptz null,
  deleted_by     uuid        null,
  deleted_device uuid        null,

  constraint records_pkey primary key (family_id, entity, id),
  constraint records_family_seq_key unique (family_id, seq),
  constraint records_entity_valid
    check (entity in ('profile', 'growth', 'meals', 'recipes', 'health', 'vaccines',
                      'milestones', 'documents', 'sleep', 'stools', 'diapers', 'setting')),
  constraint records_id_format
    check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  constraint records_profile_id
    check (entity <> 'profile' or id = 'main'),
  constraint records_setting_id
    check (entity <> 'setting' or id in ('sleepTargetHours', 'sleepUseAgeRecommendation')),
  constraint records_version_positive
    check (version >= 1),
  constraint records_tombstone_shape
    check ((deleted_at is null) = (data is not null)),
  constraint records_data_identity
    check (data is null
           or (jsonb_typeof(data) = 'object'
               and case when entity = 'setting'
                     then data ? 'key' and jsonb_typeof(data -> 'key') = 'string'
                          and (data ->> 'key') = id
                     else data ? 'id' and jsonb_typeof(data -> 'id') = 'string'
                          and (data ->> 'id') = id
                   end)),
  constraint records_data_size
    check (data is null or octet_length(data::text) <= 65536),
  constraint records_family_id_fkey
    foreign key (family_id) references public.families (id)
);

-- Satu sesi tidur aktif per keluarga (A4.1 §4.7, RF-A). Nama = kontrak:
-- handler unique_violation M8 hanya memetakan one_active_sleep ke invariant.
create unique index one_active_sleep
  on public.records (family_id)
  where entity = 'sleep' and deleted_at is null and (data ->> 'endAt') is null;


-- -----------------------------------------------------------------------------
-- 2. public.audit_log (A4.1 §4.8; M3 §4.2, §5.2)
--
--   * id GENERATED ALWAYS: INSERT dengan id eksplisit ditolak.
--   * actor, device_id tanpa FK (K19, AMD-2): riwayat tetap ada bila akun atau
--     perangkat dihapus. Tidak ada kolom seq (M3-Q5).
--   * audit_log_op_entity_valid: daftar tertutup pasangan (op, entity), 28 op,
--     19 entity (AMD-9). owner_recovery → owner_transfer adalah keputusan owner
--     (A4.1 finalisasi revisi 9, §4.8). Setiap cabang hanya memakai kolom
--     NOT NULL sehingga null-safe. Tanpa CHECK pasangan actor/actor_kind atau
--     kolom waktu (M3-Q13).
--   * record_id tanpa CHECK panjang (M3 §13 butir 4, pola M2).
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id                 bigint      generated always as identity,
  family_id          uuid        not null,
  at                 timestamptz not null default now(),
  actor              uuid        null,
  actor_kind         text        not null,
  device_id          uuid        null,
  mutation_id        uuid        null,
  op                 text        not null,
  entity             text        not null,
  record_id          text        not null,
  version            bigint      null,
  before             jsonb       null,
  after              jsonb       null,
  note               text        null,
  snapshot_purged_at timestamptz null,

  constraint audit_log_pkey primary key (id),
  constraint audit_log_actor_kind_valid
    check (actor_kind in ('user', 'admin', 'system')),
  constraint audit_log_note_length
    check (note is null or char_length(note) <= 200),
  constraint audit_log_op_entity_valid
    check (
         (op in ('create', 'update', 'delete', 'restore')
          and entity in ('profile', 'growth', 'meals', 'recipes', 'health', 'vaccines',
                         'milestones', 'documents', 'sleep', 'stools', 'diapers', 'setting'))
      or (op in ('media_register', 'media_upload', 'media_not_uploadable', 'media_reupload',
                 'media_cloud_delete', 'media_cloud_delete_failed')
          and entity = 'media')
      or (op in ('family_create', 'family_archive') and entity = 'family')
      or (op in ('member_join', 'member_remove', 'member_leave') and entity = 'member')
      or (op in ('invite_create', 'invite_revoke', 'invite_accept', 'invite_accept_failed')
          and entity = 'invitation')
      or (op in ('device_register', 'device_retire') and entity = 'device')
      or (op in ('settings_update') and entity = 'settings')
      or (op in ('owner_transfer_request', 'owner_transfer_cancel', 'owner_transfer_decline',
                 'owner_transfer_expire', 'owner_transfer_accept', 'owner_recovery')
          and entity = 'owner_transfer')
    ),
  constraint audit_log_family_id_fkey
    foreign key (family_id) references public.families (id)
);

-- list_audit (M8): riwayat per keluarga, terbaru dulu
create index audit_log_family_idx
  on public.audit_log (family_id, id desc);

-- get_deleted_snapshot (M8)
create index audit_log_deleted_idx
  on public.audit_log (family_id, entity, record_id, id desc)
  where op = 'delete';

-- Purge M11 (AMD-10): baris keluar dari index setelah snapshot dikosongkan dan
-- baris tanpa snapshot (mis. invite_accept_failed) tidak pernah masuk.
create index audit_log_purge_idx
  on public.audit_log (id)
  where before is not null or after is not null;


-- -----------------------------------------------------------------------------
-- 3. internal.applied_mutations (A4.1 §4.9; M3 §4.3, §5.3)
--
--   * Identitas mutasi + hasil pemrosesan pertamanya dalam kolom terpisah (K6).
--     Tanpa data mutasi, tanpa snapshot, tanpa user_id.
--   * FK hanya family_id → families(id) NO ACTION (AMD-1, M3-Q1). device_id
--     tanpa FK.
--   * version boleh 0: record tidak ada (not_found; noop_already_deleted untuk
--     delete pada record yang tidak ada) (AMD-4).
--   * applied_mutations_result_shape: bentuk final null-safe A4.1 §4.9 /
--     M3 §5.3. Satu-satunya kode applied tanpa perubahan adalah
--     noop_already_deleted; noop_identical TIDAK sah (AMD-13, Q7 final).
-- -----------------------------------------------------------------------------
create table internal.applied_mutations (
  family_id            uuid        not null,
  mutation_id          uuid        not null,
  device_id            uuid        not null,
  client_seq           bigint      not null,
  payload_hash         bytea       not null,
  payload_hash_version smallint    not null,
  entity               text        not null,
  record_id            text        not null,
  status               smallint    not null,
  version              bigint      null,
  seq                  bigint      null,
  result_code          text        null,
  result_field         text        null,
  applied_at           timestamptz not null default now(),

  constraint applied_mutations_pkey primary key (family_id, mutation_id),
  constraint applied_mutations_device_seq unique (family_id, device_id, client_seq),
  constraint applied_mutations_client_seq_positive
    check (client_seq > 0),
  constraint applied_mutations_payload_hash_length
    check (octet_length(payload_hash) = 32),
  constraint applied_mutations_payload_hash_version_valid
    check (payload_hash_version in (1)),
  constraint applied_mutations_entity_valid
    check (entity in ('profile', 'growth', 'meals', 'recipes', 'health', 'vaccines',
                      'milestones', 'documents', 'sleep', 'stools', 'diapers', 'setting')),
  constraint applied_mutations_record_id_format
    check (record_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  constraint applied_mutations_status_range
    check (status between 1 and 4),
  constraint applied_mutations_result_code_format
    check (result_code is null or result_code ~ '^[a-z_]{1,40}$'),
  constraint applied_mutations_result_field_format
    check (result_field is null or result_field ~ '^[A-Za-z0-9_.\[\]]{1,64}$'),
  constraint applied_mutations_result_shape
    check (
         (status = 1 and version is not null and version >= 1 and seq is not null and seq >= 1
            and result_code is null and result_field is null)
      or (status = 1 and version is not null and version >= 0 and seq is null
            and result_code is not null and result_code in ('noop_already_deleted')
            and result_field is null)
      or (status = 2 and version is not null and version >= 0 and seq is null
            and result_code is not null
            and result_code in ('version_mismatch', 'deleted', 'not_deleted', 'not_found')
            and result_field is null)
      or (status = 3 and version is null and seq is null and result_code is not null)
      or (status = 4 and version is null and seq is null
            and result_code is not null and result_code in ('sleep_active_exists')
            and result_field is null)
    ),
  constraint applied_mutations_family_id_fkey
    foreign key (family_id) references public.families (id)
);


-- -----------------------------------------------------------------------------
-- 4. Fungsi trigger dan trigger (A4.1 §4.8, §4.9; M3 §6.4–§6.6)
--
--   * Fungsi di internal, pemilik postgres, SECURITY INVOKER (bawaan),
--     search_path kosong. Hak EXECUTE fungsi trigger tidak diperiksa saat
--     trigger berjalan, jadi REVOKE ALL di bagian 7 tidak menghalangi trigger.
--   * Pesan error tidak memuat isi snapshot atau data jurnal.
--   * Batas yang diterima (W8, P0V C.4): pemilik tabel dapat
--     ALTER TABLE ... DISABLE TRIGGER; supabase_admin dapat melewati semuanya.
-- -----------------------------------------------------------------------------

-- 4a. audit_log append-only (A4.1 §4.8 syarat 1–8; M3 §6.4, R-T6).
--     DELETE selalu ditolak. UPDATE hanya untuk pengosongan snapshot sah;
--     setiap syarat yang gagal menyebut nomornya di pesan error.
create function internal.audit_log_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'audit_log append-only: DELETE ditolak'
      using errcode = 'restrict_violation';
  end if;

  -- tg_op = 'UPDATE'
  -- 1. flag transaksi purge (lapisan 2)
  if coalesce(pg_catalog.current_setting('app.audit_purge', true), '') <> 'on' then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 1: flag purge)'
      using errcode = 'restrict_violation';
  end if;
  -- 2. current_user = 'postgres' (lapisan 5; tambahan saja, bukan bukti identitas)
  if current_user <> 'postgres' then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 2: role)'
      using errcode = 'restrict_violation';
  end if;
  -- 3. umur baris lebih dari 12 bulan
  if not (old.at < pg_catalog.now() - interval '12 months') then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 3: umur)'
      using errcode = 'restrict_violation';
  end if;
  -- 4. belum pernah dipurge
  if old.snapshot_purged_at is not null then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 4: sudah dipurge)'
      using errcode = 'restrict_violation';
  end if;
  -- 5. snapshot memang masih ada
  if old.before is null and old.after is null then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 5: tanpa snapshot)'
      using errcode = 'restrict_violation';
  end if;
  -- 6. kedua snapshot dikosongkan
  if new.before is not null or new.after is not null then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 6: snapshot tidak dikosongkan)'
      using errcode = 'restrict_violation';
  end if;
  -- 7. snapshot_purged_at terisi
  if new.snapshot_purged_at is null then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 7: snapshot_purged_at kosong)'
      using errcode = 'restrict_violation';
  end if;
  -- 8. semua kolom lain tidak berubah (12 kolom; 15 = 12 + before, after,
  --    snapshot_purged_at). Penambahan kolom ke audit_log WAJIB memperbarui
  --    daftar ini di migration yang sama.
  if (new.id, new.family_id, new.at, new.actor, new.actor_kind, new.device_id,
      new.mutation_id, new.op, new.entity, new.record_id, new.version, new.note)
     is distinct from
     (old.id, old.family_id, old.at, old.actor, old.actor_kind, old.device_id,
      old.mutation_id, old.op, old.entity, old.record_id, old.version, old.note) then
    raise exception 'audit_log append-only: UPDATE ditolak (syarat 8: metadata berubah)'
      using errcode = 'restrict_violation';
  end if;

  return new;
end;
$$;

-- 4b. audit_log tanpa TRUNCATE (M3 §6.5)
create function internal.audit_log_no_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log append-only: TRUNCATE ditolak'
    using errcode = 'restrict_violation';
end;
$$;

-- 4c. applied_mutations tidak pernah di-UPDATE (A4.1 §4.9; M3 §6.6).
--     DELETE tidak diblokir trigger: tanpa grant dan tanpa RPC penghapus
--     (K7 ditunda; penghapusan keluarga di luar Phase 1, AMD-11).
create function internal.applied_mutations_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'applied_mutations: UPDATE ditolak'
    using errcode = 'restrict_violation';
end;
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row
  execute function internal.audit_log_guard();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement
  execute function internal.audit_log_no_truncate();

create trigger applied_mutations_no_update
  before update on internal.applied_mutations
  for each row
  execute function internal.applied_mutations_no_update();


-- -----------------------------------------------------------------------------
-- 5. internal.write_audit (A4.1 §9; M3 §6.3; AMD-3, M3-Q4)
--
--   * Satu-satunya jalur INSERT audit_log, dipanggil RPC SECURITY DEFINER
--     milik postgres (M6/M7/M8/M10). Bukan SECURITY DEFINER sendiri.
--   * Kesebelas parameter tanpa default: konteks mutasi selalu ditulis
--     eksplisit; tidak ada setting sesi (atribusi tidak bisa basi, R-T3).
--   * actor = auth.uid() untuk 'user' (tidak bisa diberikan pemanggil);
--     NULL untuk 'admin'/'system'.
--   * Error di bawah adalah bug pemanggil; di push_changes tidak ditangkap
--     handler dan membatalkan batch (W14).
-- -----------------------------------------------------------------------------
create function internal.write_audit(
  p_family_id   uuid,
  p_actor_kind  text,
  p_op          text,
  p_entity      text,
  p_record_id   text,
  p_version     bigint,
  p_before      jsonb,
  p_after       jsonb,
  p_note        text,
  p_device_id   uuid,
  p_mutation_id uuid
)
returns bigint
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_actor uuid;
  v_id    bigint;
begin
  if p_actor_kind = 'user' then
    v_actor := auth.uid();
    if v_actor is null then
      raise exception 'write_audit: no auth.uid() for user actor'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if p_op in ('create', 'update', 'delete', 'restore')
     and (p_device_id is null or p_mutation_id is null or p_version is null) then
    raise exception 'write_audit: op record wajib device_id, mutation_id, dan version'
      using errcode = 'invalid_parameter_value';
  end if;

  insert into public.audit_log
    (family_id, actor, actor_kind, device_id, mutation_id, op, entity, record_id,
     version, before, after, note)
  values
    (p_family_id, v_actor, p_actor_kind, p_device_id, p_mutation_id, p_op, p_entity,
     p_record_id, p_version, p_before, p_after, p_note)
  returning id into v_id;

  return v_id;
end;
$$;


-- -----------------------------------------------------------------------------
-- 6. Kontrak hash versi 1 (A4.1 §7.2.3; M3 §6.1, §6.2; AMD-12, M3-Q16)
--
--   * mutation_hash_v1: sha256(convert_to(jsonb_build_object(...)::text, 'UTF8')).
--     STABLE (jsonb_build_object dan convert_to STABLE di 17.12), PARALLEL
--     SAFE, tidak STRICT: p_data NULL (delete) menjadi "data": null.
--     Yang immutable adalah KONTRAK hasil, bukan atribut volatilitas.
--   * hash_v1_verified_server_versions: daftar server_version_num yang lolos
--     semua vektor emas; hanya diubah lewat migration (A4.1 §7.2.3 aturan 7).
--     Vektor emas dibuat SETELAH M3 terverifikasi (persetujuan terpisah).
-- -----------------------------------------------------------------------------
create function internal.mutation_hash_v1(
  p_entity       text,
  p_id           text,
  p_op           text,
  p_base_version bigint,
  p_data         jsonb
)
returns bytea
language sql
stable
parallel safe
set search_path = ''
as $$
  select pg_catalog.sha256(
           pg_catalog.convert_to(
             pg_catalog.jsonb_build_object(
               'entity', p_entity,
               'id', p_id,
               'op', p_op,
               'base_version', p_base_version,
               'data', p_data
             )::text,
             'UTF8'));
$$;

create function internal.hash_v1_verified_server_versions()
returns integer[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '{170012}'::integer[];
$$;


-- -----------------------------------------------------------------------------
-- 7. Privilege, RLS, dan policy (templat K9 §3.2, G1–G4; M3 §10)
--
--   (1) REVOKE ALL dari PUBLIC/anon/authenticated/service_role pada ketiga
--       tabel dan sequence identity audit_log (menetralkan default
--       privileges staging T8: TRUNCATE/REFERENCES/TRIGGER/MAINTAIN).
--   (2) ENABLE ROW LEVEL SECURITY eksplisit; tanpa FORCE (§3.3).
--   (3)(4) records: SELECT untuk authenticated + policy is_member (§5, W7).
--       audit_log dan applied_mutations: tanpa grant dan tanpa policy
--       (audit hanya lewat list_audit/get_deleted_snapshot M8, K5).
--   (5) Tanpa policy dan grant tulis untuk klien.
--   (6) Fungsi: pemilik postgres, REVOKE ALL eksplisit (D3/G3). Allowlist
--       SECURITY DEFINER (G4) tidak bertambah.
-- -----------------------------------------------------------------------------
alter table public.records             owner to postgres;
alter table public.audit_log           owner to postgres;
alter table internal.applied_mutations owner to postgres;

revoke all on table public.records             from public, anon, authenticated, service_role;
revoke all on table public.audit_log           from public, anon, authenticated, service_role;
revoke all on table internal.applied_mutations from public, anon, authenticated, service_role;
revoke all on sequence public.audit_log_id_seq from public, anon, authenticated, service_role;

alter table public.records             enable row level security;
alter table public.audit_log           enable row level security;
alter table internal.applied_mutations enable row level security;

grant select on table public.records to authenticated;

create policy records_select_member on public.records
  for select to authenticated
  using (public.is_member(family_id));

alter function internal.audit_log_guard()                   owner to postgres;
alter function internal.audit_log_no_truncate()             owner to postgres;
alter function internal.applied_mutations_no_update()       owner to postgres;
alter function internal.write_audit(uuid, text, text, text, text, bigint, jsonb, jsonb, text, uuid, uuid)
                                                            owner to postgres;
alter function internal.mutation_hash_v1(text, text, text, bigint, jsonb) owner to postgres;
alter function internal.hash_v1_verified_server_versions()  owner to postgres;

revoke all on function internal.audit_log_guard()             from public, anon, authenticated, service_role;
revoke all on function internal.audit_log_no_truncate()       from public, anon, authenticated, service_role;
revoke all on function internal.applied_mutations_no_update() from public, anon, authenticated, service_role;
revoke all on function internal.write_audit(uuid, text, text, text, text, bigint, jsonb, jsonb, text, uuid, uuid)
                                                              from public, anon, authenticated, service_role;
revoke all on function internal.mutation_hash_v1(text, text, text, bigint, jsonb)
                                                              from public, anon, authenticated, service_role;
revoke all on function internal.hash_v1_verified_server_versions()
                                                              from public, anon, authenticated, service_role;
