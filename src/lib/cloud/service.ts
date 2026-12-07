/**
 * Layanan cloud: autentikasi orang tua, keluarga, undangan, dan penjadwal sinkronisasi.
 * Semua operasi memakai JWT pengguna yang login (A4.1 §3.5); tidak ada kunci rahasia di klien.
 */
import type { Session } from '@supabase/supabase-js';
import { db } from '../../db';
import { DATA_TABLES } from '../../db/schema';
import { newId } from '../id';
import { SyncEngine, STATE } from '../sync/engine';
import { getSupabase } from './client';
import { MediaSyncer } from '../sync/mediaSync';
import { defaultDeviceLabel, platformName, rpc, supabaseMediaTransport, supabaseSyncApi } from './rpc';

export const engine = new SyncEngine(db, supabaseSyncApi);
export const mediaSyncer = new MediaSyncer(db, supabaseMediaTransport);

/** Pesan galat yang dipahami orang tua. */
export function describeCloudError(code: string | undefined): string {
  const map: Record<string, string> = {
    not_authenticated: 'Sesi login berakhir. Silakan masuk lagi.',
    already_in_family: 'Akun ini sudah tergabung di sebuah keluarga.',
    already_member: 'Akun ini sudah menjadi anggota keluarga tersebut.',
    invite_invalid: 'Kode undangan tidak berlaku. Pastikan kode benar, belum kedaluwarsa, dan Anda masuk dengan email yang diundang.',
    email_unverified: 'Email akun ini belum diverifikasi.',
    cooldown: 'Terlalu banyak percobaan. Tunggu sekitar 15 menit lalu coba lagi.',
    rate_limited: 'Terlalu banyak percobaan. Coba lagi nanti.',
    invite_exists: 'Undangan aktif untuk email ini sudah ada. Batalkan dulu bila ingin membuat kode baru.',
    invalid_email: 'Format email tidak valid.',
    not_owner: 'Hanya pemilik keluarga yang dapat melakukan ini.',
    owner_cannot_leave: 'Pemilik keluarga tidak dapat keluar.',
    sync_paused: 'Sinkronisasi tulis sedang dijeda server. Data tetap aman di perangkat.',
    client_outdated: 'Versi aplikasi terlalu lama. Muat ulang aplikasi.',
    family_archived: 'Keluarga ini sudah diarsipkan.',
    not_member: 'Akun ini bukan lagi anggota keluarga.',
    network: 'Tidak dapat terhubung ke server. Perubahan disimpan dan akan dikirim saat online.',
    code_invalid: 'Kode salah, sudah dipakai, atau kedaluwarsa. Minta kode baru dari HP yang sudah terhubung.',
    owner_has_members: 'HP ini pemilik keluarga yang masih punya anggota lain, jadi tidak bisa pindah ke keluarga lain.',
    anonymous_disabled: 'Sinkron tanpa akun belum diaktifkan di server. (Admin: aktifkan "Allow anonymous sign-ins" di Supabase Auth.)',
    device_retired: 'Perangkat ini sudah dinonaktifkan. Hubungkan ulang dengan kode baru.',
    invalid_argument: 'Isian tidak valid.',
  };
  return (code && map[code]) || `Terjadi galat (${code ?? 'tidak diketahui'}).`;
}

// ------------------------------------------------------------------ auth
export async function getSession(): Promise<Session | null> {
  const sb = await getSupabase();
  return (await sb.auth.getSession()).data.session;
}

export async function signInWithPassword(email: string, password: string) {
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(authMessage(error.message));
}

export async function signUpWithPassword(email: string, password: string): Promise<'signed_in' | 'confirm_email'> {
  const sb = await getSupabase();
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw new Error(authMessage(error.message));
  return data.session ? 'signed_in' : 'confirm_email';
}

export async function sendEmailCode(email: string) {
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: redirectUrl() } });
  if (error) throw new Error(authMessage(error.message));
}

export async function verifyEmailCode(email: string, token: string) {
  const sb = await getSupabase();
  const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
  if (error) throw new Error(authMessage(error.message));
}

export async function signOut() {
  const sb = await getSupabase();
  await sb.auth.signOut();
  await engine.detach();
}

/**
 * Sesi untuk sinkronisasi. Bila belum ada sesi (tidak memakai email), dibuat sesi anonim:
 * identitas HP ini di server, disimpan di perangkat. Sesi email lama tetap dipakai bila ada.
 */
export async function ensureSession(): Promise<Session> {
  const sb = await getSupabase();
  const current = (await sb.auth.getSession()).data.session;
  if (current) return current;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error || !data.session) throw new Error(authMessage(error?.message ?? 'no session'));
  return data.session;
}

function redirectUrl() {
  return `${location.origin}${location.pathname}`;
}

function authMessage(m: string): string {
  if (/Anonymous sign-ins are disabled/i.test(m)) return describeCloudError('anonymous_disabled');
  if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
  if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Buka tautan konfirmasi di email Anda.';
  if (/rate limit/i.test(m)) return 'Terlalu banyak permintaan email. Tunggu beberapa saat.';
  if (/Password should/i.test(m)) return 'Kata sandi minimal 6 karakter.';
  if (/already registered/i.test(m)) return 'Email sudah terdaftar. Silakan masuk.';
  if (/Token has expired|invalid/i.test(m)) return 'Kode salah atau sudah kedaluwarsa.';
  if (/fetch|network/i.test(m)) return 'Tidak dapat terhubung ke server.';
  return m;
}

// ------------------------------------------------------------------ family
/**
 * Operasi yang mengubah keterikatan perangkat (buat/gabung keluarga, penyelarasan keanggotaan)
 * dijalankan berurutan. Tanpa ini, penyelarasan yang dipicu perubahan sesi bisa berjalan saat
 * create_family/accept_invitation belum selesai dan mendaftarkan perangkat kedua.
 */
let attachChain: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = attachChain.then(fn, fn);
  attachChain = next.catch(() => {});
  return next;
}
export interface Membership {
  familyId: string;
  familyName: string;
  role: 'owner' | 'member';
  displayName: string;
}

/** Keanggotaan aktif pengguna yang login (RLS `is_member`). */
export async function fetchMembership(): Promise<Membership | null> {
  const sb = await getSupabase();
  const session = (await sb.auth.getSession()).data.session;
  if (!session) return null;
  const { data, error } = await sb
    .from('family_members')
    .select('family_id, role, display_name, families(name)')
    .eq('user_id', session.user.id)
    .is('removed_at', null)
    .eq('family_archived', false)
    .maybeSingle();
  if (error) throw new TypeError(error.message);
  if (!data) return null;
  const fam = data.families as unknown as { name: string } | null;
  return { familyId: data.family_id, role: data.role, displayName: data.display_name, familyName: fam?.name ?? '' };
}

/**
 * Menyelaraskan status lokal dengan keanggotaan di server: mendaftarkan perangkat bila perlu
 * (mis. aplikasi dipasang ulang) atau melepas keluarga bila sudah dikeluarkan.
 */
export function ensureAttached(): Promise<Membership | null> {
  return serialized(ensureAttachedInner);
}

async function ensureAttachedInner(): Promise<Membership | null> {
  const session = await getSession();
  if (!session) return null;
  const currentFamily = await engine.get<string | null>(STATE.familyId, null);
  let m: Membership | null;
  try {
    m = await fetchMembership();
  } catch (e) {
    // Offline: pakai keanggotaan terakhir yang diketahui agar status & antrean tetap terlihat.
    const cached = await engine.get<Membership | null>(STATE.membership, null);
    if (e instanceof TypeError && cached && cached.familyId === currentFamily) return cached;
    throw e;
  }
  if (!m) {
    if (currentFamily) await engine.detach();
    return null;
  }
  const deviceId = await engine.get<string | null>(STATE.deviceId, null);
  const userId = await engine.get<string | null>(STATE.userId, null);
  if (currentFamily !== m.familyId || !deviceId || userId !== session.user.id) {
    const label = defaultDeviceLabel();
    const newDevice = newId();
    const r = await rpc('register_device', { p_family_id: m.familyId, p_device_id: newDevice, p_label: label, p_platform: platformName() });
    if (!r.ok) throw new Error(describeCloudError(r.code));
    await engine.attach(m.familyId, newDevice, label, session.user.id, m.role);
  } else {
    await engine.set(STATE.role, m.role);
  }
  await engine.set(STATE.membership, m);
  return m;
}

export function createFamily(name: string, displayName: string): Promise<void> {
  return serialized(() => createFamilyInner(name, displayName));
}

async function createFamilyInner(name: string, displayName: string): Promise<void> {
  const session = await getSession();
  if (!session) throw new Error(describeCloudError('not_authenticated'));
  const deviceId = newId();
  const label = defaultDeviceLabel();
  const r = await rpc<{ family_id: string }>('create_family', {
    p_name: name.trim(), p_display_name: displayName.trim(), p_device_id: deviceId, p_device_label: label, p_platform: platformName(),
  });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  await engine.attach(r.family_id, deviceId, label, session.user.id, 'owner');
  requestSync();
}

export function joinFamily(code: string, displayName: string): Promise<void> {
  return serialized(() => joinFamilyInner(code, displayName));
}

async function joinFamilyInner(code: string, displayName: string): Promise<void> {
  const session = await getSession();
  if (!session) throw new Error(describeCloudError('not_authenticated'));
  const deviceId = newId();
  const label = defaultDeviceLabel();
  const r = await rpc<{ family_id: string }>('accept_invitation', {
    p_code: code, p_display_name: displayName.trim(), p_device_id: deviceId, p_device_label: label, p_platform: platformName(),
  });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  await engine.attach(r.family_id, deviceId, label, session.user.id, 'member');
  requestSync();
}

/** HP pertama: membuat keluarga (tanpa email) lalu sinkronisasi dimulai. */
export function startSync(displayName: string): Promise<void> {
  return serialized(async () => {
    const session = await ensureSession();
    const deviceId = newId();
    const label = defaultDeviceLabel();
    const r = await rpc<{ family_id: string }>('create_family', {
      p_name: 'Keluarga Kaiara', p_display_name: displayName.trim(), p_device_id: deviceId, p_device_label: label, p_platform: platformName(),
    });
    if (!r.ok) throw new Error(describeCloudError(r.code));
    await engine.attach(r.family_id, deviceId, label, session.user.id, 'owner');
    requestSync();
  });
}

/** Kode pasangan 8 karakter, sekali pakai, berlaku 30 menit. Semua anggota boleh membuat. */
export async function createPairCode(familyId: string): Promise<{ code: string; expiresAt: string }> {
  const r = await rpc<{ code: string; expires_at: string }>('create_pair_code', { p_family_id: familyId, p_ttl_minutes: 30 });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  return { code: r.code, expiresAt: r.expires_at };
}

/** Normalisasi kode yang diketik: huruf besar, tanpa spasi/tanda hubung. */
export function normalizePairCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatPairCode(code: string): string {
  const c = normalizePairCode(code);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export interface JoinResult {
  archivedOldFamily: boolean;
  leftOldFamily: boolean;
}

/**
 * HP kedua: bergabung dengan kode. Bila HP ini masih satu-satunya anggota keluarga lain,
 * keluarga lama diarsipkan di server (tidak dihapus). Data jurnal di HP tetap ada dan ikut
 * diunggah ke keluarga baru; profil anak mengikuti keluarga baru (salinan lama disimpan).
 */
export function joinWithCode(code: string, displayName: string): Promise<JoinResult> {
  return serialized(async () => {
    const session = await ensureSession();
    const deviceId = newId();
    const label = defaultDeviceLabel();
    const r = await rpc<{ family_id: string; role: 'owner' | 'member'; archived_family_id: string | null; left_family_id: string | null }>(
      'join_with_pair_code',
      { p_code: normalizePairCode(code), p_display_name: displayName.trim(), p_device_id: deviceId, p_device_label: label, p_platform: platformName() },
    );
    if (!r.ok) {
      const extra = r.code === 'cooldown' && (r as { retry_after?: number }).retry_after
        ? ` (coba lagi dalam ${Math.ceil(((r as { retry_after?: number }).retry_after ?? 60) / 60)} menit)`
        : '';
      throw new Error(describeCloudError(r.code) + extra);
    }
    await engine.attach(r.family_id, deviceId, label, session.user.id, r.role);
    requestSync();
    return { archivedOldFamily: !!r.archived_family_id, leftOldFamily: !!r.left_family_id };
  });
}

export async function createInvitation(familyId: string, email: string) {
  const r = await rpc<{ code: string; expires_at: string }>('create_invitation', { p_family_id: familyId, p_invited_email: email, p_ttl_hours: 72 });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  return { code: r.code, expiresAt: r.expires_at };
}

export interface Invitation {
  invitation_id: string;
  invited_email: string;
  status: 'active' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  accepted_by: string | null;
}

export async function listInvitations(familyId: string): Promise<Invitation[]> {
  const r = await rpc<{ invitations: Invitation[] }>('list_invitations', { p_family_id: familyId });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  return r.invitations;
}

export async function revokeInvitation(id: string) {
  const r = await rpc('revoke_invitation', { p_invitation_id: id });
  if (!r.ok) throw new Error(describeCloudError(r.code));
}

export async function leaveFamily(familyId: string) {
  const r = await rpc('leave_family', { p_family_id: familyId });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  await engine.detach();
}

export async function removeMember(familyId: string, userId: string) {
  const r = await rpc('remove_member', { p_family_id: familyId, p_user_id: userId });
  if (!r.ok) throw new Error(describeCloudError(r.code));
  requestSync();
}

// ------------------------------------------------------------------ scheduler
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Jalankan sinkronisasi (digabung bila sudah berjalan). Tidak pernah melempar. */
export function requestSync(delayMs = 0) {
  clearTimeout(timer);
  timer = setTimeout(() => void runSync(), delayMs);
}

async function runSync() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      if (!(await engine.get<string | null>(STATE.familyId, null))) return;
      const online = typeof navigator === 'undefined' || navigator.onLine;
      // Saat offline (atau sesi belum siap) perubahan tetap dicatat ke antrean lokal, supaya
      // jumlah "menunggu dikirim" akurat dan tidak ada yang terlewat saat kembali online.
      if (!online || !(await getSession().catch(() => null))) {
        await engine.capture();
        return;
      }
      await engine.syncOnce();
      // Foto/video: setelah catatan, supaya metadata media terbaru sudah ditarik.
      const familyId = await engine.get<string | null>(STATE.familyId, null);
      const deviceId = await engine.get<string | null>(STATE.deviceId, null);
      if (familyId && deviceId) {
        const m = await mediaSyncer.runOnce(familyId, deviceId).catch(() => null);
        if (m?.more) again = true;
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'not_member') await ensureAttached().catch(() => {});
    } finally {
      running = null;
      if (again) {
        again = false;
        requestSync(500);
      }
    }
  })();
  return running;
}

let started = false;
/** Memasang pemicu sinkron: saat dibuka, kembali online, kembali ke tab, berkala, dan setelah data lokal berubah. */
export function startAutoSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  for (const t of DATA_TABLES) {
    const table = db.table(t);
    const kick = () => requestSync(2000);
    table.hook('creating', kick);
    table.hook('updating', kick);
    table.hook('deleting', kick);
  }
  // Foto/video baru → unggah juga.
  db.media.hook('creating', () => requestSync(2000));
  window.addEventListener('online', () => requestSync(500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync(300);
  });
  // Saat aplikasi terbuka, periksa perubahan dari HP lain tiap 10 detik.
  setInterval(() => {
    if (document.visibilityState === 'visible') requestSync();
  }, 10_000);
  // Kembali dari tautan email (magic link / konfirmasi): muat klien supaya sesi ditukar dari URL.
  if (/[?&]code=|access_token=|error_description=/.test(location.search + location.hash)) void getSupabase();
  // Mulai hanya bila perangkat sudah pernah dihubungkan ke keluarga, supaya pengguna lokal murni
  // tidak memuat klien Supabase sama sekali.
  void engine.get<string | null>(STATE.familyId, null).then(async (fid) => {
    if (!fid) return;
    try {
      await ensureAttached();
    } catch {
      /* offline: tetap pakai status lokal */
    }
    requestSync();
  });
}
