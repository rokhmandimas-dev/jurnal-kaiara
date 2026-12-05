import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';

/** Object URL sementara untuk Blob; otomatis di-revoke saat komponen dilepas. */
export function useObjectUrl(blob: Blob | undefined | null): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function useMediaRecord(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await db.media.get(id)) ?? null) : null), [id]);
}
