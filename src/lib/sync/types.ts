import type { JsonObject } from './merge';

export const SYNC_ENTITIES = [
  'profile',
  'growth',
  'meals',
  'recipes',
  'health',
  'vaccines',
  'milestones',
  'documents',
  'sleep',
  'stools',
  'diapers',
  'setting',
] as const;
export type SyncEntity = (typeof SYNC_ENTITIES)[number];

/** Pengaturan lokal yang ikut disinkronkan (sama dengan `records_setting_id` di server). */
export const SYNCED_SETTING_KEYS = ['sleepTargetHours', 'sleepUseAgeRecommendation'] as const;

export type MutationOp = 'upsert' | 'delete' | 'restore';

/** Satu mutasi di antrean. Isi (`entity`, `id`, `op`, `baseVersion`, `data`) tidak pernah diubah setelah dibuat (§7.2.1). */
export interface OutboxEntry {
  mutationId: string;
  /** Nomor urut per perangkat (`client_seq`). Boleh dinomori ulang saat perangkat didaftarkan ulang. */
  clientSeq: number;
  key: string;
  entity: SyncEntity;
  id: string;
  op: MutationOp;
  baseVersion: number;
  data: JsonObject | null;
  status: 'pending' | 'rejected';
  code?: string;
  field?: string;
  createdAt: string;
}

/** Status server terakhir yang diketahui untuk satu record (dasar 3-arah dan `base_version`). */
export interface SyncMeta {
  key: string;
  version: number;
  deleted: boolean;
  data: JsonObject | null;
}

export interface SyncStateRow {
  key: string;
  value: unknown;
}

export interface SyncConflict {
  id?: number;
  key: string;
  entity: SyncEntity;
  recordId: string;
  kind: 'field' | 'deleted_remotely' | 'edited_remotely' | 'replaced_on_join';
  /** Untuk `field`: nama field yang bertabrakan */
  field?: string;
  localValue?: unknown;
  serverValue?: unknown;
  /** Salinan record lokal lengkap, bila ada (untuk pemulihan) */
  localRecord?: JsonObject | null;
  createdAt: string;
}

export interface Member {
  user_id: string;
  display_name: string;
  role: 'owner' | 'member';
  removed_at: string | null;
}

export interface SyncStatus {
  phase: 'idle' | 'syncing' | 'error' | 'paused';
  lastSyncAt?: string;
  message?: string;
}

export const keyOf = (entity: SyncEntity, id: string) => `${entity}:${id}`;

/** Status sinkron satu file media (foto/video). Kunci = id media lokal = media_id server. */
export interface MediaSyncRow {
  id: string;
  /** Metadata dari server (pull 't':'media' atau hasil register). */
  remote?: {
    kind: string;
    mime: string;
    name: string;
    size: number;
    createdAt: string;
    uploadState: 'pending' | 'uploaded' | 'not_uploadable';
    storagePath: string;
  };
  /** SHA-256 berkas lokal (dihitung sekali). */
  localSha?: string;
  /** Percobaan gagal berturut-turut dan waktu coba berikutnya (ms epoch). */
  tries?: number;
  nextTryAt?: number;
  error?: string;
}
