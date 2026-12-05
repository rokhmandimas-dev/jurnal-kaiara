import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { HardDrive, ShieldAlert } from 'lucide-react';
import { db } from '../../db';
import { SETTING_KEYS } from '../../db/settings';
import { useStorageInfo } from '../../hooks/useStorageInfo';
import { STORAGE_WARN_RATIO } from '../../lib/storage';
import { fmtBytes } from '../../lib/format';

/** Pengingat backup & peringatan ruang penyimpanan. */
export function DataSafetyBanner() {
  const state = useLiveQuery(async () => {
    const last = (await db.settings.get(SETTING_KEYS.lastBackupAt))?.value as string | undefined;
    const days = ((await db.settings.get(SETTING_KEYS.backupReminderDays))?.value as number | undefined) ?? 14;
    const counts = await Promise.all([db.growth.count(), db.meals.count(), db.health.count(), db.vaccines.count(), db.milestones.count(), db.documents.count()]);
    return { last, days, hasData: counts.some((c) => c > 0) };
  }, []);
  const { info } = useStorageInfo();
  if (!state) return null;

  const since = state.last ? differenceInCalendarDays(new Date(), parseISO(state.last)) : null;
  const needBackup = state.hasData && (since === null || since >= state.days);
  const lowStorage = info?.supported && info.ratio >= STORAGE_WARN_RATIO;

  if (!needBackup && !lowStorage) return null;
  return (
    <div className="space-y-2">
      {lowStorage && info && (
        <Link to="/pengaturan" className="flex items-start gap-3 rounded-2xl border border-bordo-200 bg-danger-soft text-on-danger-soft p-3.5 text-sm">
          <HardDrive size={20} className="mt-0.5 shrink-0" />
          <span>
            <strong>Ruang penyimpanan hampir penuh</strong> ({fmtBytes(info.usage)} dari {fmtBytes(info.quota)}). Buat backup dan
            pertimbangkan menghapus video berukuran besar.
          </span>
        </Link>
      )}
      {needBackup && (
        <Link to="/pengaturan" className="flex items-start gap-3 rounded-2xl border border-gold-300 bg-gold-50 p-3.5 text-sm text-forest-600">
          <ShieldAlert size={20} className="mt-0.5 shrink-0 text-gold-600" />
          <span>
            <strong>{since === null ? 'Belum pernah backup.' : `Backup terakhir ${since} hari lalu.`}</strong> Data hanya tersimpan di
            perangkat ini dan bisa hilang jika data browser dihapus. Ketuk untuk membuat backup.
          </span>
        </Link>
      )}
    </div>
  );
}
