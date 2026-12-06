-- =============================================================================
-- Migration : family_core (M1)
-- Target    : staging jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) SAJA
-- Dasar     : docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md revisi 8 (final)
--             §3.1–§3.4, §4.1, §4.2, §4.2.1, §4.4, §4.5, §4.6, §5, §7.1, §11 (M1)
-- Verifikasi: supabase/verification/20261206115034_family_core.sql (SELECT saja)
-- Prasyarat : 20261206091344_security_baseline (A3)
--
-- Isi:
--   * tabel public.families, public.family_members, public.owner_transfers,
--     public.devices, public.family_settings, beserta CHECK, FK, dan index;
--   * fungsi bantu RLS public.is_member(uuid) dan public.is_owner(uuid);
--   * internal.lock_family(uuid) dan internal.next_seq(uuid, integer);
--   * dua fungsi trigger di internal dan constraint trigger DEFERRABLE
--     INITIALLY DEFERRED untuk invariant satu owner dan family_archived;
--   * RLS + policy SELECT berbasis keanggotaan, dan grant G1–G3.
--
-- Tidak ada: RPC penulisan, policy INSERT/UPDATE/DELETE, grant untuk anon atau
-- service_role, publikasi realtime (G6), FORCE ROW LEVEL SECURITY (§3.3).
-- Tidak ada DROP, TRUNCATE, DELETE, atau ALTER ROLE.
--
-- Urutan di file ini mengikuti ketergantungan: tabel → fungsi bantu RLS
-- (membaca family_members) → RLS, grant, dan policy → fungsi internal →
-- constraint trigger.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. public.families (§4.1)
-- -----------------------------------------------------------------------------
create table public.families (
  id          uuid        not null default gen_random_uuid(),
  name        text        not null,
  status      text        not null default 'active',
  archived_at timestamptz null,
  replaced_by uuid        null,
  last_seq    bigint      not null default 0,
  owner_epoch bigint      not null default 1,
  created_by  uuid        not null,
  created_at  timestamptz not null default now(),

  constraint families_pkey primary key (id),
  constraint families_name_length check (char_length(name) between 1 and 80),
  constraint families_status_valid check (status in ('active', 'archived')),
  constraint families_archived_at_matches_status
    check ((status = 'archived') = (archived_at is not null)),
  constraint families_last_seq_nonnegative check (last_seq >= 0),
  constraint families_owner_epoch_positive check (owner_epoch >= 1),
  constraint families_replaced_by_fkey
    foreign key (replaced_by) references public.families (id),
  -- K19: FK ke auth.users dengan ON DELETE RESTRICT (R14)
  constraint families_created_by_fkey
    foreign key (created_by) references auth.users (id) on delete restrict
);


-- -----------------------------------------------------------------------------
-- 2. public.family_members (§4.2, §4.2.1)
-- -----------------------------------------------------------------------------
create table public.family_members (
  family_id       uuid        not null,
  user_id         uuid        not null,
  role            text        not null,
  display_name    text        not null,
  joined_at       timestamptz not null default now(),
  removed_at      timestamptz null,
  removed_by      uuid        null,
  seq             bigint      not null,
  updated_at      timestamptz not null default now(),
  -- Salinan families.status = 'archived'; hanya diubah oleh archive_family (§4.2.1)
  family_archived boolean     not null default false,

  constraint family_members_pkey primary key (family_id, user_id),
  constraint family_members_role_valid check (role in ('owner', 'member')),
  constraint family_members_display_name_length
    check (char_length(display_name) between 1 and 40),
  -- Owner tidak bisa berstatus dikeluarkan
  constraint family_members_owner_not_removed
    check (not (role = 'owner' and removed_at is not null)),
  constraint family_members_family_id_fkey
    foreign key (family_id) references public.families (id),
  -- K19: FK ke auth.users dengan ON DELETE RESTRICT (R14)
  constraint family_members_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete restrict
);

-- Menolak owner aktif KEDUA seketika (RF-C)
create unique index one_active_owner
  on public.family_members (family_id)
  where role = 'owner' and removed_at is null;

-- K3: satu keanggotaan aktif per user; keluarga archived tidak dihitung (Q2)
create unique index one_active_family_per_user
  on public.family_members (user_id)
  where removed_at is null and not family_archived;

create index family_members_family_id_seq_idx
  on public.family_members (family_id, seq);


-- -----------------------------------------------------------------------------
-- 3. public.owner_transfers (§4.4)
-- -----------------------------------------------------------------------------
create table public.owner_transfers (
  id            uuid        not null default gen_random_uuid(),
  family_id     uuid        not null,
  from_user     uuid        not null,
  to_user       uuid        not null,
  owner_epoch   bigint      not null,
  status        text        not null,
  cancel_reason text        null,
  created_at    timestamptz not null default now(),
  -- TTL 1–168 jam, default 72 jam
  expires_at    timestamptz not null default (now() + interval '72 hours'),
  decided_at    timestamptz null,
  decided_by    uuid        null,
  seq           bigint      not null,

  constraint owner_transfers_pkey primary key (id),
  constraint owner_transfers_distinct_users check (from_user <> to_user),
  constraint owner_transfers_status_valid
    check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  constraint owner_transfers_cancel_reason_valid
    check (cancel_reason in ('by_owner', 'member_removed', 'owner_changed', 'family_archived')),
  constraint owner_transfers_ttl_range
    check (expires_at >= created_at + interval '1 hour'
       and expires_at <= created_at + interval '168 hours'),
  constraint owner_transfers_family_id_fkey
    foreign key (family_id) references public.families (id)
);

create unique index one_pending_transfer
  on public.owner_transfers (family_id)
  where status = 'pending';

create index owner_transfers_family_id_seq_idx
  on public.owner_transfers (family_id, seq);


-- -----------------------------------------------------------------------------
-- 4. public.devices (§4.5, §4.5.1)
--    id dibuat perangkat (syncState.deviceId), sengaja tanpa default.
-- -----------------------------------------------------------------------------
create table public.devices (
  id                 uuid        not null,
  family_id          uuid        not null,
  user_id            uuid        not null,
  label              text        not null,
  platform           text        null,
  created_at         timestamptz not null default now(),
  last_seen_at       timestamptz null,
  retired_at         timestamptz null,
  retired_by         uuid        null,
  -- Watermark D8: client_seq tertinggi yang sudah diproses
  applied_client_seq bigint      not null default 0,
  seq                bigint      not null,

  constraint devices_pkey primary key (id),
  constraint devices_label_length check (char_length(label) between 1 and 40),
  constraint devices_platform_length check (char_length(platform) <= 40),
  constraint devices_applied_client_seq_nonnegative check (applied_client_seq >= 0),
  constraint devices_family_id_fkey
    foreign key (family_id) references public.families (id),
  -- K19: FK ke auth.users dengan ON DELETE RESTRICT (R14)
  constraint devices_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete restrict
);

create index devices_family_id_seq_idx
  on public.devices (family_id, seq);

create index devices_user_id_family_id_idx
  on public.devices (user_id, family_id);


-- -----------------------------------------------------------------------------
-- 5. public.family_settings (§4.6)
-- -----------------------------------------------------------------------------
create table public.family_settings (
  family_id            uuid          not null,
  retention_months     integer       not null default 5,
  cloud_quota_bytes    bigint        not null default 1073741824,
  warn_ratio           numeric(3,2)  not null default 0.80,
  cloud_max_file_bytes bigint        not null default 52428800,
  version              bigint        not null default 1,
  seq                  bigint        not null,
  updated_by           uuid          null,
  updated_at           timestamptz   not null default now(),

  constraint family_settings_pkey primary key (family_id),
  constraint family_settings_retention_months_range
    check (retention_months between 1 and 60),
  constraint family_settings_cloud_quota_bytes_positive
    check (cloud_quota_bytes > 0),
  constraint family_settings_warn_ratio_range
    check (warn_ratio between 0.50 and 0.99),
  constraint family_settings_cloud_max_file_bytes_range
    check (cloud_max_file_bytes between 1 and 52428800),
  constraint family_settings_family_id_fkey
    foreign key (family_id) references public.families (id)
);


-- -----------------------------------------------------------------------------
-- 6. Fungsi bantu RLS (§3.3, K12)
--
--   * LANGUAGE sql, STABLE, SECURITY DEFINER, pemilik postgres, search_path
--     dikunci kosong; semua nama objek ditulis lengkap.
--   * Tanpa parameter user: identitas hanya dari (select auth.uid()). Untuk anon
--     auth.uid() = NULL sehingga hasilnya selalu false.
--   * SECURITY DEFINER milik postgres (BYPASSRLS, pemilik tabel) mencegah
--     recursion policy family_members → is_member → family_members. Jangan
--     diubah menjadi SECURITY INVOKER; jangan beri FORCE RLS pada tabel yang
--     dibacanya.
--   * EXECUTE: hanya authenticated (allowlist §3.4, G2/G4).
-- -----------------------------------------------------------------------------
create function public.is_member(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members m
    where m.family_id = fid
      and m.user_id = (select auth.uid())
      and m.removed_at is null
  );
$$;

create function public.is_owner(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members m
    where m.family_id = fid
      and m.user_id = (select auth.uid())
      and m.removed_at is null
      and m.role = 'owner'
  );
$$;

alter function public.is_member(uuid) owner to postgres;
alter function public.is_owner(uuid) owner to postgres;

revoke all on function public.is_member(uuid) from public, anon, service_role;
revoke all on function public.is_owner(uuid)  from public, anon, service_role;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_owner(uuid)  to authenticated;


-- -----------------------------------------------------------------------------
-- 7. Privilege SQL, RLS, dan policy SELECT (templat K9 §3.2, G1, §5)
--
--   (1) REVOKE ALL dari PUBLIC/anon/authenticated/service_role, menghapus
--       Dxtm (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN) dari default privileges
--       staging (T8);
--   (2) ENABLE ROW LEVEL SECURITY eksplisit (tidak bergantung pada ensure_rls,
--       T10);
--   (3) SELECT untuk authenticated: kelima tabel bertanda "baca langsung" di §5;
--   (4) policy SELECT berbasis keanggotaan untuk authenticated saja;
--   (5) tanpa policy dan grant tulis;
--   (6) tidak ada kolom identity/sequence di M1.
-- -----------------------------------------------------------------------------
revoke all on table public.families        from public, anon, authenticated, service_role;
revoke all on table public.family_members  from public, anon, authenticated, service_role;
revoke all on table public.owner_transfers from public, anon, authenticated, service_role;
revoke all on table public.devices         from public, anon, authenticated, service_role;
revoke all on table public.family_settings from public, anon, authenticated, service_role;

alter table public.families        enable row level security;
alter table public.family_members  enable row level security;
alter table public.owner_transfers enable row level security;
alter table public.devices         enable row level security;
alter table public.family_settings enable row level security;

grant select on table public.families        to authenticated;
grant select on table public.family_members  to authenticated;
grant select on table public.owner_transfers to authenticated;
grant select on table public.devices         to authenticated;
grant select on table public.family_settings to authenticated;

create policy families_select_member on public.families
  for select to authenticated
  using (public.is_member(id));

create policy family_members_select_member on public.family_members
  for select to authenticated
  using (public.is_member(family_id));

create policy owner_transfers_select_member on public.owner_transfers
  for select to authenticated
  using (public.is_member(family_id));

create policy devices_select_member on public.devices
  for select to authenticated
  using (public.is_member(family_id));

create policy family_settings_select_member on public.family_settings
  for select to authenticated
  using (public.is_member(family_id));


-- -----------------------------------------------------------------------------
-- 8. internal.lock_family dan internal.next_seq (§7.1, RF-A)
--
--   * Hanya dipanggil oleh RPC SECURITY DEFINER milik postgres (A4.3) dan
--     tidak dapat dirujuk klien: schema internal tanpa USAGE (D1) dan tanpa
--     EXECUTE (G3).
--   * SECURITY INVOKER (bawaan): berjalan dengan hak pemanggil, yaitu postgres
--     di dalam RPC definer. search_path dikunci kosong.
--   * lock_family: advisory lock transaksi satu-bigint; tidak bentrok dengan
--     kunci dua-int milik purge (Lampiran C.3).
--   * next_seq: menaikkan families.last_seq sebanyak n dan mengembalikan seq
--     terakhir yang dialokasikan. Pemanggil wajib sudah memegang lock_family.
-- -----------------------------------------------------------------------------
create function internal.lock_family(fid uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(fid::text, 0));
$$;

create function internal.next_seq(fid uuid, n integer)
returns bigint
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_last_seq bigint;
begin
  if n is null or n < 1 then
    raise exception 'next_seq: n harus >= 1 (diterima %)', n
      using errcode = 'invalid_parameter_value';
  end if;

  update public.families
     set last_seq = last_seq + n
   where id = fid
  returning last_seq into v_last_seq;

  if not found then
    raise exception 'next_seq: keluarga % tidak ditemukan', fid
      using errcode = 'no_data_found';
  end if;

  return v_last_seq;
end;
$$;

alter function internal.lock_family(uuid)       owner to postgres;
alter function internal.next_seq(uuid, integer) owner to postgres;

revoke all on function internal.lock_family(uuid)       from public, anon, authenticated, service_role;
revoke all on function internal.next_seq(uuid, integer) from public, anon, authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 9. Fungsi trigger invariant (fungsi di internal, §4.2, §4.2.1)
--
--   Keduanya dipasang sebagai CONSTRAINT TRIGGER DEFERRABLE INITIALLY DEFERRED
--   sehingga dievaluasi saat COMMIT. Karena berjalan setelah semua perintah
--   transaksi selesai, fungsi membaca ULANG keadaan terkini dari tabel
--   berdasarkan kunci, bukan dari NEW/OLD (yang bisa sudah usang).
--
--   SECURITY INVOKER (bawaan), search_path kosong. Klien tidak punya hak
--   INSERT/UPDATE/DELETE pada tabel-tabel ini, jadi trigger hanya dijalankan
--   oleh postgres (langsung atau lewat RPC definer). Hak EXECUTE fungsi trigger
--   tidak diperiksa saat trigger dijalankan, sehingga REVOKE ALL di bawah
--   tidak menghalangi trigger.
-- -----------------------------------------------------------------------------

-- 9a. Satu owner aktif (RF-C): setiap keluarga 'active' yang tersentuh
--     transaksi harus punya TEPAT SATU owner aktif saat COMMIT. Owner kedua
--     sudah ditolak seketika oleh one_active_owner; trigger ini menolak
--     keluarga TANPA owner. Keluarga 'archived' atau yang sudah tidak ada
--     dilewati.
create function internal.check_family_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_family_ids uuid[];
  v_fid        uuid;
  v_status     text;
  v_owners     bigint;
begin
  if tg_table_name = 'families' then
    v_family_ids := array[new.id];
  elsif tg_op = 'INSERT' then
    v_family_ids := array[new.family_id];
  elsif tg_op = 'DELETE' then
    v_family_ids := array[old.family_id];
  else
    -- UPDATE: family_id bisa berubah; periksa keluarga lama dan baru
    v_family_ids := array[old.family_id, new.family_id];
  end if;

  foreach v_fid in array v_family_ids loop
    select f.status into v_status
      from public.families f
     where f.id = v_fid;

    if not found or v_status <> 'active' then
      continue;
    end if;

    select count(*) into v_owners
      from public.family_members m
     where m.family_id = v_fid
       and m.role = 'owner'
       and m.removed_at is null;

    if v_owners <> 1 then
      raise exception 'family_owner_invariant: keluarga % memiliki % owner aktif (harus tepat 1)',
        v_fid, v_owners
        using errcode = 'check_violation';
    end if;
  end loop;

  return null;
end;
$$;

-- 9b. Konsistensi family_archived (§4.2.1): family_archived setiap baris
--     family_members harus sama dengan (families.status = 'archived').
--     Dari family_members: periksa baris yang tersentuh.
--     Dari families (AFTER UPDATE OF status): periksa semua anggota keluarga.
create function internal.check_family_archived_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_bad record;
begin
  if tg_table_name = 'families' then
    select m.family_id, m.user_id into v_bad
      from public.family_members m
      join public.families f on f.id = m.family_id
     where m.family_id = new.id
       and m.family_archived <> (f.status = 'archived')
     limit 1;
  else
    select m.family_id, m.user_id into v_bad
      from public.family_members m
      join public.families f on f.id = m.family_id
     where m.family_id = new.family_id
       and m.user_id = new.user_id
       and m.family_archived <> (f.status = 'archived');
  end if;

  if found then
    raise exception 'family_archived_out_of_sync: family_members (%, %) tidak sinkron dengan families.status',
      v_bad.family_id, v_bad.user_id
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;

alter function internal.check_family_owner()         owner to postgres;
alter function internal.check_family_archived_sync() owner to postgres;

revoke all on function internal.check_family_owner()         from public, anon, authenticated, service_role;
revoke all on function internal.check_family_archived_sync() from public, anon, authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 10. Constraint trigger DEFERRABLE INITIALLY DEFERRED
-- -----------------------------------------------------------------------------

-- Satu owner: perubahan keanggotaan apa pun pada keluarga
create constraint trigger family_members_one_owner_check
  after insert or update or delete on public.family_members
  deferrable initially deferred
  for each row
  execute function internal.check_family_owner();

-- Satu owner: keluarga baru harus sudah punya owner saat COMMIT
create constraint trigger families_one_owner_check
  after insert on public.families
  deferrable initially deferred
  for each row
  execute function internal.check_family_owner();

-- Konsistensi family_archived: baris family_members yang tersentuh
create constraint trigger family_members_archived_sync_check
  after insert or update on public.family_members
  deferrable initially deferred
  for each row
  execute function internal.check_family_archived_sync();

-- Konsistensi family_archived: perubahan status keluarga, semua anggotanya
create constraint trigger families_archived_sync_check
  after update of status on public.families
  deferrable initially deferred
  for each row
  execute function internal.check_family_archived_sync();
