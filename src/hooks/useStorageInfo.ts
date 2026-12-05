import { useCallback, useEffect, useState } from 'react';
import { getStorageInfo, type StorageInfo } from '../lib/storage';

export function useStorageInfo(deps: unknown[] = []) {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const refresh = useCallback(() => {
    getStorageInfo().then(setInfo).catch(() => setInfo(null));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    refresh();
  }, deps);
  return { info, refresh };
}
