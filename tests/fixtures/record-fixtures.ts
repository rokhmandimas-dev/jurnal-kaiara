/**
 * Fixture resmi record per entity sinkronisasi (`records.entity`, A4.1 §4.7).
 *
 * Setiap `data` adalah isi record persis seperti tersimpan di Dexie: sudah dinormalisasi oleh
 * validator aktif (`src/lib/validation.ts`, atau aturan pengaturan di `src/features/backup/backup.ts`).
 * Tes `tests/unit/record-fixtures.test.ts` memastikan setiap fixture lolos validator dan tidak
 * berubah saat dinormalisasi ulang.
 *
 * Fixture ini menjadi sumber data contoh per entity untuk vektor emas `mutation_hash_v1`
 * (A4.1 §7.2.3 aturan 6). Semua timestamp konstan; tidak ada `Date.now()`/`new Date()`.
 *
 * Asal data (`source`):
 *  - 9 entity disalin dari fixture tes yang sudah ada (tanpa mengubah nilai);
 *  - `recipes`, `health`, `milestones` disusun baru dari tipe (`src/types/index.ts`) dan validator
 *    aktif, karena belum ada fixture untuk ketiganya di tes mana pun.
 */
import type {
  ChildProfile,
  DiaperChange,
  DocumentationItem,
  GrowthMeasurement,
  HealthEntry,
  MealEntry,
  Milestone,
  Recipe,
  SettingRecord,
  SleepSession,
  StoolRecord,
  VaccineRecord,
} from '../../src/types';

/** Nama entity sinkronisasi, sama dengan CHECK `records_entity_valid` di M3. */
export type SyncEntity =
  | 'profile'
  | 'growth'
  | 'meals'
  | 'recipes'
  | 'health'
  | 'vaccines'
  | 'milestones'
  | 'documents'
  | 'sleep'
  | 'stools'
  | 'diapers'
  | 'setting';

export const SYNC_ENTITIES: readonly SyncEntity[] = [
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
];

/** Timestamp konstan dari `tests/unit/validation.test.ts` (`base`). */
export const STAMP_VALIDATION_TEST = '2026-07-01T00:00:00Z';
/** Timestamp konstan yang dipakai tes backup, tidur, BAB, dan popok (`now`/`stamp`). */
export const STAMP = '2026-12-01T00:00:00.000Z';
/** Titik "sekarang" konstan untuk validator yang menerima parameter `now` (tidur, popok). */
export const FIXTURE_NOW = Date.parse('2026-12-06T00:00:00.000Z');

export type FixtureOrigin = 'existing' | 'new';

export interface RecordFixture<T> {
  entity: SyncEntity;
  /** `records.id`: `data.id`, atau `data.key` untuk `setting`. */
  id: string;
  data: T;
  origin: FixtureOrigin;
  source: string;
}

export const profileFixture: RecordFixture<ChildProfile> = {
  entity: 'profile',
  id: 'main',
  data: {
    id: 'main',
    fullName: 'KAIARA AGSAINALA HUMAIRA',
    sex: 'female',
    birthDate: '2026-06-03',
    birthTime: '06:27',
    birthWeightKg: 2.9,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source:
    "tests/unit/validation.test.ts ('profil awal valid'); id 'main' dan updatedAt ditambahkan validateProfile (updatedAt konstan STAMP)",
};

export const growthFixture: RecordFixture<GrowthMeasurement> = {
  entity: 'growth',
  id: 'g1',
  data: {
    id: 'g1',
    date: '2026-12-01',
    weightKg: 7.1,
    lengthCm: 65.5,
    lengthMethod: 'recumbent',
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: 'tests/unit/backup.test.ts (seed: db.growth g1)',
};

export const mealFixture: RecordFixture<MealEntry> = {
  entity: 'meals',
  id: 'meal1',
  data: {
    id: 'meal1',
    date: '2026-12-01',
    mealType: 'Makan pagi',
    menu: 'Bubur',
    ingredients: [{ name: 'Beras', category: 'karbohidrat' }],
    mediaIds: ['m1'],
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: 'tests/unit/backup.test.ts (seed: db.meals meal1)',
};

export const recipeFixture: RecordFixture<Recipe> = {
  entity: 'recipes',
  id: 'rc1',
  data: {
    id: 'rc1',
    name: 'Bubur beras',
    ingredients: [
      { name: 'Beras', category: 'karbohidrat', amount: '2 sdm' },
      { name: 'Wortel', category: 'sayuran' },
    ],
    steps: 'Masak beras dan wortel dengan air hingga lunak, lalu saring.',
    storage: 'Kulkas, habiskan dalam 24 jam',
    mediaIds: [],
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'new',
  source: 'disusun dari tipe Recipe dan validateRecipe (belum ada fixture resep di tes)',
};

export const healthFixture: RecordFixture<HealthEntry> = {
  entity: 'health',
  id: 'h1',
  data: {
    id: 'h1',
    date: '2026-12-01',
    time: '08:00',
    symptoms: 'Demam',
    temperatureC: 37.8,
    medications: [{ name: 'Parasetamol', dose: 'sesuai resep dokter', time: '08:15' }],
    provider: 'Puskesmas',
    mediaIds: [],
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'new',
  source:
    "disusun dari tipe HealthEntry dan validateHealth (literal lama di diaper-integration.test.ts memakai bentuk v1 {type: 'Demam'} tanpa symptoms, tidak lolos validator aktif)",
};

export const vaccineFixture: RecordFixture<VaccineRecord> = {
  entity: 'vaccines',
  id: 'abc',
  data: {
    id: 'abc',
    name: 'BCG',
    status: 'sudah',
    givenDate: '2026-07-01',
    mediaIds: [],
    createdAt: STAMP_VALIDATION_TEST,
    updatedAt: STAMP_VALIDATION_TEST,
  },
  origin: 'existing',
  source: "tests/unit/validation.test.ts ('vaksin sudah diberikan wajib tanggal', kasus valid); mediaIds [] ditambahkan validateVaccine",
};

export const milestoneFixture: RecordFixture<Milestone> = {
  entity: 'milestones',
  id: 'ms1',
  data: {
    id: 'ms1',
    category: 'motorik_kasar',
    title: 'Tengkurap sendiri',
    achievedDate: '2026-10-15',
    mediaIds: [],
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'new',
  source: 'disusun dari tipe Milestone dan validateMilestone (belum ada fixture milestone di tes)',
};

export const documentFixture: RecordFixture<DocumentationItem> = {
  entity: 'documents',
  id: 'd1',
  data: {
    id: 'd1',
    date: '2026-12-01',
    category: 'Keseharian',
    mediaId: 'm2',
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: 'tests/unit/backup.test.ts (seed: db.documents d1)',
};

export const sleepFixture: RecordFixture<SleepSession> = {
  entity: 'sleep',
  id: 'sl1',
  data: {
    id: 'sl1',
    startAt: '2026-11-30T13:00:00.000Z',
    endAt: '2026-11-30T21:00:00.000Z',
    type: 'malam',
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: 'tests/unit/diaper-integration.test.ts (const sleep sl1)',
};

export const stoolFixture: RecordFixture<StoolRecord> = {
  entity: 'stools',
  id: 'st1',
  data: {
    id: 'st1',
    date: '2026-12-01',
    time: '07:30',
    color: 'cokelat',
    texture: 'pasta',
    volume: 'sedang',
    hasMucus: true,
    hasBlood: false,
    unusualOdor: false,
    straining: true,
    difficulty: false,
    notes: 'catatan uji',
    mediaIds: ['bp1'],
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: 'tests/unit/integration-v2.test.ts (const stool st1)',
};

export const diaperFixture: RecordFixture<DiaperChange> = {
  entity: 'diapers',
  id: 'dp1',
  data: {
    id: 'dp1',
    changedAt: '2026-12-01T01:00:00.000Z',
    urine: 'banyak',
    notes: 'pagi',
    createdAt: STAMP,
    updatedAt: STAMP,
  },
  origin: 'existing',
  source: "tests/unit/diaper-integration.test.ts (D[0]: diaper('dp1', ..., 'banyak', 'pagi'))",
};

export const settingTargetFixture: RecordFixture<SettingRecord> = {
  entity: 'setting',
  id: 'sleepTargetHours',
  data: { key: 'sleepTargetHours', value: 13 },
  origin: 'existing',
  source: 'tests/unit/integration-v2.test.ts (seed: db.settings sleepTargetHours)',
};

export const settingAgeRecFixture: RecordFixture<SettingRecord> = {
  entity: 'setting',
  id: 'sleepUseAgeRecommendation',
  data: { key: 'sleepUseAgeRecommendation', value: false },
  origin: 'existing',
  source: 'tests/unit/integration-v2.test.ts (seed: db.settings sleepUseAgeRecommendation)',
};

/** Seluruh fixture: minimal satu per entity; `setting` punya dua (kedua key yang disinkronkan). */
export const RECORD_FIXTURES: readonly RecordFixture<unknown>[] = [
  profileFixture,
  growthFixture,
  mealFixture,
  recipeFixture,
  healthFixture,
  vaccineFixture,
  milestoneFixture,
  documentFixture,
  sleepFixture,
  stoolFixture,
  diaperFixture,
  settingTargetFixture,
  settingAgeRecFixture,
];
