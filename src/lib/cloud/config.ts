/**
 * Konfigurasi Supabase untuk klien.
 *
 * Hanya URL project dan publishable key (kunci publik untuk browser; akses dibatasi RLS dan
 * grant RPC). Service role key TIDAK PERNAH dipakai di frontend.
 * Default = project STAGING. Bisa diganti lewat VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY.
 */
export const SUPABASE_URL: string =
  import.meta.env.VITE_SUPABASE_URL || 'https://qndvbiwooqaqbsfixrqi.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY: string =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Bn9xQ_EVzNs6uXotUIEFUw_2GGXZgCV';
export const CLOUD_ENV_LABEL = SUPABASE_URL.includes('qndvbiwooqaqbsfixrqi') ? 'staging' : 'custom';

if (/service_role|sb_secret_/i.test(SUPABASE_PUBLISHABLE_KEY)) {
  throw new Error('Konfigurasi tidak aman: kunci rahasia tidak boleh dipakai di aplikasi.');
}
