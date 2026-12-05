import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db';
import { SETTING_KEYS } from '../../db/settings';
import { useProfile } from '../../hooks/useProfile';
import { toISODate } from '../../lib/dates';
import { effectiveTarget, sleepRecommendation } from './logic';

/** Data tidur + target aktif. `undefined` selama memuat. */
export function useSleepData(now: number) {
  const profile = useProfile();
  const sessions = useLiveQuery(() => db.sleep.toArray(), []);
  const settings = useLiveQuery(async () => {
    const [t, u] = await db.settings.bulkGet([SETTING_KEYS.sleepTargetHours, SETTING_KEYS.sleepUseAgeRecommendation]);
    return { customHours: typeof t?.value === 'number' ? t.value : undefined, useAge: typeof u?.value === 'boolean' ? u.value : true };
  }, []);
  if (sessions === undefined || settings === undefined || profile === undefined) return undefined;
  const rec = profile ? sleepRecommendation(profile.birthDate, toISODate(new Date(now))) : null;
  const target = effectiveTarget(rec, settings.useAge, settings.customHours);
  return { profile, sessions, settings, rec, target };
}
