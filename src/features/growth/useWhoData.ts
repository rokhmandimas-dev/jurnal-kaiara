import { useEffect, useState } from 'react';
import { loadWhoData, type WhoData } from './who/zscore';

/** Memuat tabel WHO; `error` bila gagal (mis. aset belum ter-cache saat offline). */
export function useWhoData() {
  const [data, setData] = useState<WhoData | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadWhoData()
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);
  return { who: data, whoError: error };
}
