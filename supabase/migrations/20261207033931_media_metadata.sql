-- =============================================================================
-- Migration: media_metadata (M4)
-- Target: jurnal-kaiara-staging (qndvbiwooqaqbsfixrqi) ONLY
-- Basis: A4.1 revision 9, sections 3.2, 4.10, 5, 7.1, 11; decision K8.
-- Scope: public.media_objects table, indexes, RLS and SELECT grant only.
-- No Storage bucket, Storage policies, RPCs, or cleanup objects (those belong to M9/M10).
-- =============================================================================

create table public.media_objects (
  family_id uuid not null,
  media_id text not null,
  kind text not null,
  mime text not null,
  name text not null,
  size bigint not null,
  sha256 text not null,
  created_at timestamptz not null,
  registered_at timestamptz not null default now(),
  registered_by uuid not null,
  registered_device uuid not null,
  upload_state text not null default 'pending',
  not_uploadable_reason text,
  upload_gen integer not null default 1,
  storage_path text not null,
  uploaded_at timestamptz,
  uploaded_by uuid,
  uploaded_device uuid,
  cloud_deleted_at timestamptz,
  cloud_deleted_by uuid,
  cleanup_batch_id uuid,
  cleanup_lock uuid,
  version bigint not null default 1,
  seq bigint not null,

  constraint media_objects_pkey primary key (family_id, media_id),
  constraint media_objects_family_id_fkey
    foreign key (family_id) references public.families (id),
  constraint media_objects_media_id_check
    check (media_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  constraint media_objects_kind_check
    check (kind in ('image', 'video')),
  constraint media_objects_mime_check
    check (mime ~* '^(image|video)/[a-z0-9.+-]+$' and char_length(mime) <= 100),
  constraint media_objects_name_check
    check (char_length(name) <= 255),
  constraint media_objects_size_check
    check (size >= 0),
  constraint media_objects_sha256_check
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint media_objects_upload_state_check
    check (upload_state in ('pending', 'uploaded', 'not_uploadable')),
  constraint media_objects_not_uploadable_reason_check
    check (
      not_uploadable_reason is null
      or not_uploadable_reason in ('too_large', 'empty', 'unsupported')
    ),
  constraint media_objects_not_uploadable_consistency_check
    check ((upload_state = 'not_uploadable') = (not_uploadable_reason is not null)),
  constraint media_objects_upload_gen_check
    check (upload_gen >= 1),
  constraint media_objects_storage_path_check
    check (storage_path = family_id::text || '/' || media_id || '/' || upload_gen::text),
  constraint media_objects_storage_path_key unique (storage_path),
  constraint media_objects_version_check
    check (version >= 1)
);

create index media_objects_family_seq_idx
  on public.media_objects (family_id, seq);

create index media_objects_retention_idx
  on public.media_objects (family_id, uploaded_at)
  where upload_state = 'uploaded' and cloud_deleted_at is null;

alter table public.media_objects owner to postgres;

revoke all on table public.media_objects
  from public, anon, authenticated, service_role;

alter table public.media_objects enable row level security;

create policy media_objects_select_member
  on public.media_objects
  for select
  to authenticated
  using (public.is_member(family_id));

grant select on table public.media_objects to authenticated;
