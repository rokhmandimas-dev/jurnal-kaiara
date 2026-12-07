// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../../src/db';
import { SETTING_KEYS } from '../../src/db/settings';
import { createBackup, readBackup } from '../../src/features/backup/backup';
import {
  validateDiaper,
  validateDocumentation,
  validateGrowth,
  validateHealth,
  validateMeal,
  validateMilestone,
  validateProfile,
  validateRecipe,
  validateSleep,
  validateStool,
  validateVaccine,
  type Result,
} from '../../src/lib/validation';
import {
  FIXTURE_NOW,
  RECORD_FIXTURES,
  SYNC_ENTITIES,
  diaperFixture,
  documentFixture,
  growthFixture,
  healthFixture,
  mealFixture,
  milestoneFixture,
  profileFixture,
  recipeFixture,
  settingAgeRecFixture,
  settingTargetFixture,
  sleepFixture,
  stoolFixture,
  vaccineFixture,
} from '../fixtures/record-fixtures';

/** Lolos validator dan sudah dalam bentuk ternormalisasi (validator tidak mengubah apa pun). */
function expectNormalized<T>(r: Result<T>, data: T) {
  expect(r.ok ? null : r.errors).toBeNull();
  if (r.ok) expect(r.value).toStrictEqual(data);
}

describe('fixture record resmi (12 entity)', () => {
  it('mencakup tepat 12 entity sinkronisasi', () => {
    expect(new Set(RECORD_FIXTURES.map((f) => f.entity))).toEqual(new Set(SYNC_ENTITIES));
    expect(SYNC_ENTITIES).toHaveLength(12);
  });

  it('identitas sesuai aturan records (id, profile main, setting key)', () => {
    for (const f of RECORD_FIXTURES) {
      expect(f.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      const d = f.data as Record<string, unknown>;
      expect(d && typeof d === 'object' && !Array.isArray(d)).toBe(true);
      if (f.entity === 'setting') {
        expect(['sleepTargetHours', 'sleepUseAgeRecommendation']).toContain(f.id);
        expect(d.key).toBe(f.id);
      } else {
        expect(d.id).toBe(f.id);
      }
      if (f.entity === 'profile') expect(f.id).toBe('main');
      expect(new TextEncoder().encode(JSON.stringify(d)).byteLength).toBeLessThanOrEqual(65536);
    }
  });

  it('tidak memuat nilai undefined (bentuk tersimpan, sudah compact)', () => {
    for (const f of RECORD_FIXTURES) {
      expect(JSON.parse(JSON.stringify(f.data))).toStrictEqual(f.data);
    }
  });

  it('profile lolos validateProfile', () => expectNormalized(validateProfile(profileFixture.data), profileFixture.data));
  it('growth lolos validateGrowth (tidak sebelum tanggal lahir)', () =>
    expectNormalized(validateGrowth(growthFixture.data, profileFixture.data.birthDate), growthFixture.data));
  it('meals lolos validateMeal', () => expectNormalized(validateMeal(mealFixture.data), mealFixture.data));
  it('recipes lolos validateRecipe', () => expectNormalized(validateRecipe(recipeFixture.data), recipeFixture.data));
  it('health lolos validateHealth', () => expectNormalized(validateHealth(healthFixture.data), healthFixture.data));
  it('vaccines lolos validateVaccine', () => expectNormalized(validateVaccine(vaccineFixture.data), vaccineFixture.data));
  it('milestones lolos validateMilestone', () => expectNormalized(validateMilestone(milestoneFixture.data), milestoneFixture.data));
  it('documents lolos validateDocumentation', () => expectNormalized(validateDocumentation(documentFixture.data), documentFixture.data));
  it('sleep lolos validateSleep', () => expectNormalized(validateSleep(sleepFixture.data, FIXTURE_NOW), sleepFixture.data));
  it('stools lolos validateStool', () => expectNormalized(validateStool(stoolFixture.data), stoolFixture.data));
  it('diapers lolos validateDiaper', () => expectNormalized(validateDiaper(diaperFixture.data, FIXTURE_NOW), diaperFixture.data));

  it('setting lolos aturan pengaturan di backup (dipertahankan saat ekspor → baca ulang)', async () => {
    await db.delete();
    await db.open();
    await db.settings.bulkPut([settingTargetFixture.data, settingAgeRecFixture.data]);
    const parsed = await readBackup((await createBackup()).blob);
    const synced = parsed.data.settings.filter(
      (s) => s.key === SETTING_KEYS.sleepTargetHours || s.key === SETTING_KEYS.sleepUseAgeRecommendation,
    );
    expect(synced).toHaveLength(2);
    expect(synced).toEqual(expect.arrayContaining([settingTargetFixture.data, settingAgeRecFixture.data]));

    // Kontrol: nilai di luar aturan (target 30 jam) dibuang oleh jalur yang sama.
    await db.settings.put({ key: SETTING_KEYS.sleepTargetHours, value: 30 });
    const bad = await readBackup((await createBackup()).blob);
    expect(bad.data.settings.some((s) => s.key === SETTING_KEYS.sleepTargetHours)).toBe(false);
  });
});
