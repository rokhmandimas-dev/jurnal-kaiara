import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, CloudUpload, RefreshCw } from 'lucide-react';
import { db } from '../../db';
import type { SyncStatus } from '../../lib/sync/types';

/** Indikator kecil status sinkron; hanya tampil bila perangkat terhubung ke keluarga. */
export function SyncBadge() {
  const info = useLiveQuery(async () => {
    const family = await db.syncState.get('familyId');
    if (!family?.value) return null;
    const status = ((await db.syncState.get('status'))?.value ?? { phase: 'idle' }) as SyncStatus;
    const pending = await db.syncOutbox.where('status').equals('pending').count();
    const review = (await db.syncConflicts.count()) + (await db.syncOutbox.where('status').equals('rejected').count());
    return { status, pending, review };
  }, []);
  if (!info) return null;
  const { status, pending, review } = info;
  let icon = <CheckCircle2 size={13} />;
  let text = 'Tersinkron';
  let tone = 'bg-forest-50 text-forest-500';
  if (status.phase === 'syncing') {
    icon = <RefreshCw size={13} className="animate-spin" />;
    text = 'Menyinkronkan';
  } else if (status.phase === 'error' || status.phase === 'paused') {
    icon = <AlertTriangle size={13} />;
    text = pending ? `${pending} belum terkirim` : 'Sinkron gagal';
    tone = 'bg-gold-100 text-gold-700';
  } else if (pending) {
    icon = <CloudUpload size={13} />;
    text = `${pending} menunggu`;
  }
  if (review) {
    text += ` · ${review} perlu ditinjau`;
    tone = 'bg-gold-100 text-gold-700';
  }
  return (
    <div className="mx-auto flex max-w-2xl justify-end px-4 pt-2">
      <Link to="/sinkron" data-testid="sync-badge" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
        {icon}
        {text}
      </Link>
    </div>
  );
}
