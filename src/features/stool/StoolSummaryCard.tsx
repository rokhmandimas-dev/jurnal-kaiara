import { useLiveQuery } from 'dexie-react-hooks';
import { Droplets } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { db } from '../../db';
import { formatDate, toISODate, todayISO } from '../../lib/dates';
import { stoolColorInfo, stoolTextureLabel } from '../../lib/constants';
import { concernReasons, sortStools } from './logic';
import { ColorSwatch } from './visuals';

/** Ringkasan BAB untuk Dashboard. */
export function StoolSummaryCard() {
  const data = useLiveQuery(async () => {
    const since = new Date();
    since.setDate(since.getDate() - 6);
    const list = await db.stools.where('date').aboveOrEqual(toISODate(since)).toArray();
    const last = sortStools(await db.stools.orderBy('date').reverse().limit(20).toArray())[0];
    return { list, last };
  }, []);
  if (!data) return null;
  const today = data.list.filter((r) => r.date === todayISO()).length;
  const last = data.last;
  return (
    <Card>
      <CardHeader title="Jurnal BAB" icon={<Droplets size={18} />} to="/bab" />
      {!last ? (
        <EmptyState compact title="Belum ada catatan BAB" />
      ) : (
        <div className="flex items-center gap-3 rounded-2xl bg-tile px-3.5 py-3">
          <ColorSwatch color={last.color} size={30} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">
              Terakhir {formatDate(last.date)}
              {last.time ? ` · ${last.time.replace(':', '.')}` : ''}
            </p>
            <p className="truncate text-sm font-semibold">
              {stoolColorInfo(last.color).label} · {stoolTextureLabel(last.texture)}
            </p>
            {concernReasons(last).length > 0 && <p className="text-xs font-semibold text-on-danger-soft">Perlu perhatian: {concernReasons(last).join(', ')}</p>}
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-semibold leading-none">{today}</p>
            <p className="text-[10.5px] text-muted">hari ini</p>
            <p className="mt-1 text-[10.5px] text-muted">{data.list.length}× / 7 hari</p>
          </div>
        </div>
      )}
    </Card>
  );
}
