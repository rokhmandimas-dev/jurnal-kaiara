import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';

let clientPromise: Promise<SupabaseClient> | null = null;

/** Klien Supabase dimuat malas, supaya aplikasi tetap cepat dan berjalan penuh tanpa jaringan. */
export function getSupabase(): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'kaiara-auth' },
    }),
  );
  return clientPromise;
}
