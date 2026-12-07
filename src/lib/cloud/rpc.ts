import type { PullResponse, PushResponse, RpcFail, SyncApi } from '../sync/api';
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
