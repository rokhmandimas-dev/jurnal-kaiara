import Dexie, { type EntityTable } from 'dexie';
import type {
  ChildProfile,
  DiaperChange,
  DocumentationItem,
  GrowthMeasurement,
  HealthEntry,
  MealEntry,
  MediaRecord,
  Milestone,
  Recipe,
  SettingRecord,
  SleepSession,
  StoolRecord,
  VaccineRecord,
} from '../types';
import { INITIAL_PROFILE } from './seed';
import type { MediaSyncRow, OutboxEntry, SyncConflict, SyncMeta, SyncStateRow } from '../lib/sync/types';

export const DB_NAME = 'jurnal-kaiara';
/**
 * Riwayat versi skema (JANGAN mengubah/menghapus versi lama — Dexie membutuhkannya untuk migrasi):
 *  v1 — profil, pertumbuhan, MPASI, resep, kesehatan, vaksinasi, milestone, dokumentasi, media, pengaturan
 *  v2 — tambah tabel `sleep` (sesi tidur) dan `stools` (jurnal BAB). Tabel lama tidak diubah;
 *       data lama tetap utuh karena migrasi hanya menambah object store baru.
 *  v3 — tambah tabel `diapers` (Jurnal Popok). Sama seperti v2: hanya menambah object store,
 *       tanpa fungsi upgrade, tabel & data lama tidak disentuh.
 *  v4 — tabel sinkronisasi cloud: `syncOutbox` (antrean mutasi), `syncMeta` (versi server terakhir
 *       per record), `syncState` (key-value status sinkron), `syncConflicts` (salinan nilai yang
 *       bertabrakan). Hanya menambah object store; data jurnal tidak diubah.
 */
export const DB_VERSION = 5;

/** Tabel data (tanpa media) — urutan dipakai juga oleh backup. */
export const DATA_TABLES = [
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
  'settings',
] as const;
export type DataTableName = (typeof DATA_TABLES)[number];

export class JurnalDB extends Dexie {
  profile!: EntityTable<ChildProfile, 'id'>;
  growth!: EntityTable<GrowthMeasurement, 'id'>;
  meals!: EntityTable<MealEntry, 'id'>;
  recipes!: EntityTable<Recipe, 'id'>;
  health!: EntityTable<HealthEntry, 'id'>;
  vaccines!: EntityTable<VaccineRecord, 'id'>;
  milestones!: EntityTable<Milestone, 'id'>;
  documents!: EntityTable<DocumentationItem, 'id'>;
  media!: EntityTable<MediaRecord, 'id'>;
  settings!: EntityTable<SettingRecord, 'key'>;
  sleep!: EntityTable<SleepSession, 'id'>;
  stools!: EntityTable<StoolRecord, 'id'>;
  diapers!: EntityTable<DiaperChange, 'id'>;
  syncOutbox!: EntityTable<OutboxEntry, 'mutationId'>;
  syncMeta!: EntityTable<SyncMeta, 'key'>;
  syncState!: EntityTable<SyncStateRow, 'key'>;
  syncConflicts!: EntityTable<SyncConflict, 'id'>;
  mediaSync!: EntityTable<MediaSyncRow, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      profile: 'id',
      growth: 'id, date',
      meals: 'id, date, recipeId',
      recipes: 'id, name',
      health: 'id, date',
      vaccines: 'id, status, scheduledDate, givenDate, nextDoseDate',
      milestones: 'id, category, achievedDate',
      documents: 'id, date, category, mediaId',
      media: 'id, kind, createdAt',
      settings: 'key',
    });
    // v2: hanya menambah tabel baru (tanpa fungsi upgrade karena data lama tidak perlu diubah).
    this.version(2).stores({
      sleep: 'id, startAt, endAt',
      stools: 'id, date',
    });
    // v3: Jurnal Popok (hanya tabel baru).
    this.version(3).stores({
      diapers: 'id, changedAt',
    });
    // v4: tabel sinkronisasi cloud (hanya tabel baru).
    this.version(4).stores({
      syncOutbox: 'mutationId, clientSeq, key, status',
      syncMeta: 'key',
      syncState: 'key',
      syncConflicts: '++id, key, createdAt',
    });
    // v5: status sinkron foto/video (hanya tabel baru).
    this.version(5).stores({
      mediaSync: 'id',
    });

    // Profil awal hanya dibuat SEKALI saat database pertama kali dibuat.
    this.on('populate', (tx) => {
      tx.table('profile').add({ ...INITIAL_PROFILE, updatedAt: new Date().toISOString() });
    });
  }
}
