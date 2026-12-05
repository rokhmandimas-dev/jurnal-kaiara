import { useEffect, useState } from 'react';

/**
 * Waktu sekarang yang diperbarui berkala dan SEGERA saat aplikasi kembali dibuka/terlihat.
 * Hanya memicu render ulang; semua durasi tetap dihitung dari timestamp tersimpan,
 * sehingga tidak bergantung pada timer yang berjalan selama aplikasi terbuka.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    window.addEventListener('pageshow', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, [intervalMs]);
  return now;
}
