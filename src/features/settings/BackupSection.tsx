import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArchiveRestore, DownloadCloud, FileArchive } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SelectField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { db, describeDbError } from '../../db';
import { SETTING_KEYS, setSetting } from '../../db/settings';
import { downloadBlob, stampForFile } from '../../lib/download';
import { formatDateTime } from '../../lib/dates';
import { fmtBytes } from '../../lib/format';
import { hasRoomFor } from '../../lib/storage';
import { applyBackup, BackupError, createBackup, markBackupDone, readBackup, summarize, type RestoreMode, type ValidatedBackup } from '../backup/backup';

async function exportBackup(onProgress: (s: string) => void) {
  const { blob } = await createBackup(onProgress);
  downloadBlob(blob, `jurnal-kaiara-backup-${stampForFile()}.zip`);
  await markBackupDone();
  return blob.size;
}

export function BackupSection() {
  const toast = useToast();
  const settings = useLiveQuery(async () => ({
    last: (await db.settings.get(SETTING_KEYS.lastBackupAt))?.value as string | undefined,
    days: ((await db.settings.get(SETTING_KEYS.backupReminderDays))?.value as number | undefined) ?? 14,
  }), []);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: ValidatedBackup; fileName: string; fileSize: number } | null>(null);

  async function onExport() {
    setBusy('Menyiapkan…');
    try {
      const size = await exportBackup(setBusy);
      toast(`Backup dibuat (${fmtBytes(size)}). Simpan file ini di tempat aman.`);
    } catch (e) {
      toast(e instanceof Error && /memory|allocation/i.test(e.message) ? 'Memori perangkat tidak cukup untuk membuat backup.' : describeDbError(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function onPickRestore(file: File | undefined) {
    if (!file) return;
    setBusy('Membaca backup…');
    try {
      const backup = await readBackup(file, setBusy);
      setPending({ backup, fileName: file.name, fileSize: file.size });
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'File backup tidak dapat dibaca atau rusak.', 'error');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <Card>
      <CardHeader title="Backup & restore" icon={<FileArchive size={18} />} />
      <div className="space-y-3 text-sm">
        <p className="text-ink/80">
          Backup ZIP berisi seluruh data: profil, pertumbuhan, MPASI, resep, kesehatan, vaksinasi, milestone, dokumentasi,
          beserta semua foto & video.
        </p>
        <p className="text-xs text-muted">
          Backup terakhir: <strong>{settings?.last ? formatDateTime(settings.last) : 'belum pernah'}</strong>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button icon={<DownloadCloud size={18} />} onClick={onExport} disabled={!!busy}>
            Buat backup ZIP
          </Button>
          <Button variant="secondary" icon={<ArchiveRestore size={18} />} onClick={() => fileRef.current?.click()} disabled={!!busy}>
            Pulihkan dari backup
          </Button>
          <input ref={fileRef} type="file" accept=".zip,application/zip,application/x-zip-compressed" hidden onChange={(e) => onPickRestore(e.target.files?.[0])} />
        </div>
        {busy && (
          <p className="flex items-center gap-2 text-xs font-semibold text-forest-700" role="status">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-forest-300 border-t-transparent" /> {busy}
          </p>
        )}
        <SelectField
          label="Ingatkan backup setiap"
          value={String(settings?.days ?? 14)}
          onChange={(v) => setSetting(SETTING_KEYS.backupReminderDays, Number(v))}
          options={[
            { value: '7', label: '7 hari' },
            { value: '14', label: '14 hari' },
            { value: '30', label: '30 hari' },
          ]}
        />
      </div>
      {pending && <RestoreDialog pending={pending} onClose={() => setPending(null)} />}
    </Card>
  );
}

function RestoreDialog({ pending, onClose }: { pending: { backup: ValidatedBackup; fileName: string; fileSize: number }; onClose: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<RestoreMode>('replace');
  const [backupFirst, setBackupFirst] = useState(true);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { backup } = pending;
  const current = useLiveQuery(async () => {
    const [g, m, h, v, ms, d, media] = await Promise.all([db.growth.count(), db.meals.count(), db.health.count(), db.vaccines.count(), db.milestones.count(), db.documents.count(), db.media.count()]);
    return g + m + h + v + ms + d + media;
  }, []);

  async function run() {
    try {
      const room = await hasRoomFor(backup.totalMediaBytes);
      if (!room.ok) {
        toast('Ruang penyimpanan tidak cukup untuk memulihkan backup ini.', 'error');
        return;
      }
      if (mode === 'replace' && backupFirst && current) {
        setBusy('Membuat backup data saat ini…');
        await exportBackup(setBusy);
      }
      setBusy('Memulihkan data…');
      const res = await applyBackup(backup, mode);
      toast(mode === 'replace' ? 'Data berhasil dipulihkan dari backup' : `Penggabungan selesai: ${res.added} ditambahkan, ${res.skipped} sudah ada (dilewati)`);
      onClose();
    } catch (e) {
      toast(`Restore gagal, data lama tidak diubah. ${describeDbError(e)}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title="Pulihkan dari backup"
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={!!busy}>
            Batal
          </Button>
          <Button variant={mode === 'replace' ? 'danger' : 'primary'} className="flex-1" disabled={!understood || !!busy} onClick={run}>
            {busy ?? (mode === 'replace' ? 'Ganti data' : 'Gabungkan')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-2xl bg-forest-50 p-3">
          <p className="font-bold text-forest-700">Backup valid ✓</p>
          <p className="text-xs text-muted">
            {pending.fileName} · {fmtBytes(pending.fileSize)} · dibuat {formatDateTime(backup.manifest.createdAt)} · format v{backup.manifest.formatVersion}
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 text-xs">
            {summarize(backup).map((s) => (
              <li key={s.label} className="flex justify-between">
                <span>{s.label}</span>
                <strong>{s.count}</strong>
              </li>
            ))}
          </ul>
          {backup.data.profile[0] && <p className="mt-2 text-xs">Profil: <strong>{backup.data.profile[0].fullName}</strong></p>}
        </div>

        <fieldset className="space-y-2">
          <legend className="label">Cara memulihkan</legend>
          <label className={`flex gap-3 rounded-2xl border p-3 ${mode === 'replace' ? 'border-clay-400 bg-clay-50' : 'border-sand-200'}`}>
            <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1 accent-clay-500" />
            <span>
              <strong>Ganti semua data</strong>
              <span className="block text-xs text-muted">Seluruh data di perangkat ini dihapus dan diganti isi backup.</span>
            </span>
          </label>
          <label className={`flex gap-3 rounded-2xl border p-3 ${mode === 'merge' ? 'border-forest-500 bg-forest-50' : 'border-sand-200'}`}>
            <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-1 accent-forest-500" />
            <span>
              <strong>Gabungkan</strong>
              <span className="block text-xs text-muted">
                Hanya menambah catatan yang belum ada. Catatan yang sudah ada (ID sama) tidak diubah. Profil & pengaturan saat ini
                dipertahankan.
              </span>
            </span>
          </label>
        </fieldset>

        {mode === 'replace' && current !== undefined && current > 0 && (
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={backupFirst} onChange={(e) => setBackupFirst(e.target.checked)} className="mt-1 h-4 w-4 accent-forest-500" />
            <span>Unduh backup data saat ini terlebih dahulu (disarankan)</span>
          </label>
        )}
        <label className="flex items-start gap-2 rounded-2xl border border-gold-300 bg-gold-50 p-3">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1 h-4 w-4 accent-forest-500" />
          <span className="flex gap-1.5">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold-600" />
            {mode === 'replace'
              ? 'Saya mengerti bahwa data saat ini akan diganti dan tidak dapat dikembalikan tanpa file backup.'
              : 'Saya mengerti bahwa catatan dari backup akan ditambahkan ke data saat ini.'}
          </span>
        </label>
      </div>
    </Modal>
  );
}
