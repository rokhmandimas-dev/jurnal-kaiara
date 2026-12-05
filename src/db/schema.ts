import Dexie, { type EntityTable } from 'dexie';
import type {
  ChildProfile,
  DocumentationItem,
  GrowthMeasurement,
  HealthEntry,
  MealEntry,
  MediaRecord,
  Milestone,
  Recipe,
  SettingRecord,
  VaccineRecord,
} from '../types';
import { INITIAL_PROFILE } from './seed';

export const DB_NAME = 'jurnal-kaiara';
export const DB_VERSION = 1;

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

  constructor(name = DB_NAME) {
    super(name);
    this.version(DB_VERSION).stores({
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

    // Profil awal hanya dibuat SEKALI saat database pertama kali dibuat.
    this.on('populate', (tx) => {
      tx.table('profile').add({ ...INITIAL_PROFILE, updatedAt: new Date().toISOString() });
    });
  }
}
