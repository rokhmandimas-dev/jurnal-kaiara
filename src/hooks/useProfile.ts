import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';

/** undefined = sedang memuat; null = belum ada profil */
export function useProfile() {
  return useLiveQuery(async () => (await db.profile.get('main')) ?? null, []);
}
