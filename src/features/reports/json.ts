import { db } from '../../db';
import { DATA_TABLES } from '../../db/schema';
import { APP_VERSION } from '../backup/backup';

/** Ekspor JSON terstruktur (tanpa isi media; hanya metadata media). */
export async function exportJson(): Promise<string> {
  const out: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    app: 'Jurnal Kaiara',
    appVersion: APP_VERSION,
    note: 'Ekspor data terstruktur. Foto/video tidak disertakan — gunakan Backup ZIP untuk cadangan lengkap.',
  };
  for (const t of DATA_TABLES) if (t !== 'settings') out[t] = await db.table(t).toArray();
  out.media = (await db.media.toArray()).map(({ blob: _b, ...meta }) => meta);
  return JSON.stringify(out, null, 2);
}
