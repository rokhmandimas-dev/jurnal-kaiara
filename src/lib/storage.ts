export interface StorageInfo {
  usage: number;
  quota: number;
  ratio: number;
  persisted: boolean | null;
  supported: boolean;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const sm = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!sm?.estimate) return { usage: 0, quota: 0, ratio: 0, persisted: null, supported: false };
  const est = await sm.estimate();
  const usage = est.usage ?? 0;
  const quota = est.quota ?? 0;
  const persisted = sm.persisted ? await sm.persisted() : null;
  return { usage, quota, ratio: quota ? usage / quota : 0, persisted, supported: true };
}

/** Meminta browser agar data tidak dihapus otomatis ketika ruang penyimpanan menipis. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const sm = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!sm?.persist) return null;
  if (sm.persisted && (await sm.persisted())) return true;
  return sm.persist();
}

export const STORAGE_WARN_RATIO = 0.8;

/** Memeriksa apakah ada cukup ruang untuk menyimpan `bytes` byte tambahan. */
export async function hasRoomFor(bytes: number): Promise<{ ok: boolean; info: StorageInfo }> {
  const info = await getStorageInfo();
  if (!info.supported || !info.quota) return { ok: true, info };
  return { ok: info.usage + bytes * 1.1 < info.quota, info };
}
