import type { PullResponse, PushResponse, RpcFail, SyncApi } from '../sync/api';
import type { MediaRpcResult, MediaTransport } from '../sync/mediaSync';
import { PROTOCOL_VERSION } from '../sync/api';
import { getSupabase } from './client';

export type RpcResult<T> = ({ ok: true } & T) | RpcFail;

/** Memanggil RPC. Galat jaringan dilempar; galat bisnis dikembalikan sebagai `{ok:false, code}`. */
export async function rpc<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const sb = await getSupabase();
  const { data, error } = await sb.rpc(name, args);
  if (error) {
    if (/fetch|network|Failed to/i.test(error.message)) throw new TypeError(error.message);
    if (error.code === 'PGRST301' || /JWT/i.test(error.message)) return { ok: false, code: 'not_authenticated' };
    return { ok: false, code: 'server_error', message: error.message };
  }
  return data as RpcResult<T>;
}

export const supabaseSyncApi: SyncApi = {
  push: (familyId, deviceId, mutations) =>
    rpc('push_changes', { p_family_id: familyId, p_device_id: deviceId, p_protocol: PROTOCOL_VERSION, p_mutations: mutations }) as Promise<PushResponse>,
  pull: (familyId, since, limit) =>
    rpc('pull_changes', { p_family_id: familyId, p_since_seq: since, p_limit: limit }) as Promise<PullResponse>,
  registerDevice: (familyId, deviceId, label) =>
    rpc('register_device', { p_family_id: familyId, p_device_id: deviceId, p_label: label, p_platform: platformName() }) as Promise<{ ok: true } | RpcFail>,
};

export function platformName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  return 'web';
}

export function defaultDeviceLabel(): string {
  const p = platformName();
  return p === 'android' ? 'HP Android' : p === 'ios' ? 'iPhone/iPad' : 'Browser';
}

const MEDIA_BUCKET = 'family-media';

/** Transport media: RPC metadata + Supabase Storage (bucket privat, akses dibatasi policy keanggotaan). */
export const supabaseMediaTransport: MediaTransport = {
  register: (a) =>
    rpc('register_media', {
      p_family_id: a.familyId, p_device_id: a.deviceId, p_media_id: a.mediaId, p_kind: a.kind, p_mime: a.mime,
      p_name: a.name, p_size: a.size, p_sha256: a.sha256, p_created_at: a.createdAt,
    }) as Promise<MediaRpcResult>,
  confirm: (familyId, deviceId, mediaId) =>
    rpc('confirm_media_upload', { p_family_id: familyId, p_device_id: deviceId, p_media_id: mediaId }) as Promise<MediaRpcResult>,
  markNotUploadable: (familyId, deviceId, mediaId, reason) =>
    rpc('mark_media_not_uploadable', { p_family_id: familyId, p_device_id: deviceId, p_media_id: mediaId, p_reason: reason }) as Promise<MediaRpcResult>,
  async upload(path, blob, mime) {
    const sb = await getSupabase();
    const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: mime, upsert: false, cacheControl: '31536000' });
    if (!error) return 'ok';
    const status = (error as { statusCode?: string | number }).statusCode;
    if (String(status) === '409' || /already exists|Duplicate/i.test(error.message)) return 'exists';
    if (/fetch|network|Failed to/i.test(error.message)) throw new TypeError(error.message);
    throw new Error(error.message);
  },
  async download(path) {
    const sb = await getSupabase();
    const { data, error } = await sb.storage.from(MEDIA_BUCKET).download(path);
    if (error || !data) {
      const m = error?.message ?? 'download_failed';
      if (/fetch|network|Failed to/i.test(m)) throw new TypeError(m);
      throw new Error(m);
    }
    return data;
  },
};
