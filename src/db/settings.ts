import { db } from '.';

export const SETTING_KEYS = {
  lastBackupAt: 'lastBackupAt',
  compressPhotos: 'compressPhotos',
  backupReminderDays: 'backupReminderDays',
  dismissedStorageWarningAt: 'dismissedStorageWarningAt',
  /** Target tidur pribadi (jam per 24 jam) */
  sleepTargetHours: 'sleepTargetHours',
  /** true = target mengikuti titik tengah rekomendasi AASM sesuai usia */
  sleepUseAgeRecommendation: 'sleepUseAgeRecommendation',
} as const;

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const r = await db.settings.get(key);
  return r === undefined ? fallback : (r.value as T);
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
