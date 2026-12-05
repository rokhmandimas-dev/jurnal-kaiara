import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { startOfDay } from 'date-fns';
import { db } from '../../db';
import { DiaperStatusCard } from './DiaperStatusCard';

/**
 * Kartu Dashboard: hanya membaca catatan sejak 00.00 hari ini + beberapa catatan terbaru
 * (lewat indeks `changedAt`), sehingga Dashboard tetap ringan walau riwayat panjang.
 */
export function DiaperSummaryCard({ now }: { now: number }) {
  const dayStart = startOfDay(new Date(now)).toISOString();
  const list = useLiveQuery(async () => {
    const [today, recent] = await Promise.all([
      db.diapers.where('changedAt').aboveOrEqual(dayStart).toArray(),
      db.diapers.orderBy('changedAt').reverse().limit(5).toArray(),
    ]);
    const byId = new Map([...recent, ...today].map((r) => [r.id, r]));
    return [...byId.values()];
  }, [dayStart]);
  // "Sekarang" diambil ulang saat data berubah (catatan baru langsung terhitung).
  const fresh = useMemo(() => Date.now(), [now, list]);
  if (!list) return null;
  return <DiaperStatusCard compact list={list} now={fresh} />;
}
