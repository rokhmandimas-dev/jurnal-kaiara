import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArchiveRestore, DownloadCloud, FileArchive } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SelectField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { db, describeDbError } from '../../db';
import { SETTING_KEYS, setSetting } from '../../db/settings';
import { stampForFile, toFile } from '../../lib/download';
import { SaveFileDialog, SaveFilePanel } from '../../components/files/SaveFilePanel';
import { formatDateTime } from '../../lib/dates';
import { fmtBytes } from '../../lib/format';
import { hasRoomFor } from '../../lib/storage';
import { applyBackup, BackupError, createBackup, estimateBackup, LARGE_BACKUP_BYTES, markBackupDone, readBackup, summarize, type RestoreMode, type ValidatedBackup } from '../backup/backup';

/**
 * Langkah 1: membuat file backup ZIP (tidak mengunduh dan tidak mengubah status backup).
 * Langkah 2 (Simpan/Bagikan/Unduh) dan konfirmasi pengguna ada di SaveFilePanel.
 */
export async function buildBackupFile(onProgress: (s: string) => void): Promise<File> {
  const { blob } = await createBackup(onProgress);
  return toFile(blob, `jurnal-kaiara-backup-${stampForFile()}.zip`, 'application/zip');
}

const CONFIRM_LABEL = 'Ya, file backup sudah tersimpan';

export function BackupSection() {
  const toast = useToast();
  const settings = useLiveQuery(async () => ({
    last: (await db.settings.get(SETTING_KEYS.lastBackupAt))?.value as string | undefined,
    days: ((await db.settings.get(SETTING_KEYS.backupReminderDays))?.value as number | undefined) ?? 14,
  }), []);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: ValidatedBackup; fileName: string; fileSize: number } | null>(null);
  const [ready, setReady] = useState<File | null>(null);
  const [confirmLarge, setConfirmLarge] = useState(false);
  // Perkiraan saja (dari ukuran Blob & JSON) — ukuran pasti baru diketahui setelah file dibuat.
  const estimate = useLiveQuery(() => estimateBackup().catch(() => null), []);
  const large = !!estimate && estimate.totalBytes > LARGE_BACKUP_BYTES;

  function onExportClick() {
    if (large) setConfirmLarge(true);
    else void onExport();
  }

  async function onExport() {
    setBusy('Menyiapkan…');
    try {
      setReady(await buildBackupFile(setBusy));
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
          Backup ZIP berisi seluruh data: profil, pertumbuhan, MPASI, resep, kesehatan, vaksinasi, milestone, dokumentasi, tidur, BAB, popok,
          beserta semua foto & video.
        </p>
        <p className="text-xs text-muted">
          Backup terakhir: <strong>{settings?.last ? formatDateTime(settings.last) : 'belum pernah'}</strong>
        </p>
        {estimate && (
          <div className="rounded-2xl bg-sand-100 p-3 text-xs" data-testid="backup-estimate">
            <p>
              Perkiraan ukuran backup: <strong>± {fmtBytes(estimate.totalBytes)}</strong>
            </p>
            <p className="text-muted">
              Foto {estimate.photoCount} ({fmtBytes(estimate.photoBytes)}) · Video {estimate.videoCount} ({fmtBytes(estimate.videoBytes)}) · Data
              catatan ≤ {fmtBytes(estimate.dataBytes)}. Ukuran sebenarnya baru diketahui setelah file dibuat.
            </p>
          </div>
        )}
        {large && (
          <p className="flex gap-1.5 rounded-2xl border border-gold-300 bg-gold-50 p-3 text-xs" data-testid="backup-large-warning">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold-600" />
            <span>
              Backup ini besar (lebih dari {fmtBytes(LARGE_BACKUP_BYTES)}). Di iPhone/iPad atau HP dengan memori kecil, pembuatan dan
              penyimpanan file bisa lambat atau gagal. Tutup aplikasi lain, pastikan ruang penyimpanan cukup, dan jangan tinggalkan
              aplikasi selama proses berjalan.
            </span>
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button icon={<DownloadCloud size={18} />} onClick={onExportClick} disabled={!!busy}>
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
      <ConfirmDialog
        open={confirmLarge}
        title="Backup berukuran besar"
        message={`Perkiraan ukuran backup ± ${estimate ? fmtBytes(estimate.totalBytes) : '-'} (bukan ukuran pasti). Proses bisa memakan waktu dan memori. Tetap buat backup sekarang?`}
        confirmLabel="Tetap buat backup"
        danger={false}
        onConfirm={() => {
          setConfirmLarge(false);
          void onExport();
        }}
        onCancel={() => setConfirmLarge(false)}
      />
      {pending && <RestoreDialog pending={pending} onClose={() => setPending(null)} />}
      {ready && (
        <SaveFileDialog
          file={ready}
          title="Simpan file backup"
          onClose={() => setReady(null)}
          hint={<p className="text-xs text-muted">File backup sudah dibuat di perangkat ini. Simpan di tempat yang aman, mis. app Files, iCloud Drive, Google Drive, atau komputer.</p>}
          confirm={{
            label: CONFIRM_LABEL,
            onConfirm: async () => {
              await markBackupDone();
              toast(`Backup tercatat (${fmtBytes(ready.size)})`);
            },
          }}
        />
      )}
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
    // Semua tabel catatan (termasuk tidur & BAB) agar tawaran backup pengaman tidak terlewat.
    const counts = await Promise.all(
      [db.growth, db.meals, db.recipes, db.health, db.vaccines, db.milestones, db.documents, db.sleep, db.stools, db.diapers, db.media].map((t) => t.count()),
    );
    return counts.reduce((a, b) => a + b, 0);
  }, []);

  /** Backup pengaman data saat ini (sebelum "Ganti semua"): dibuat dulu, disimpan & dikonfirmasi pengguna, baru restore. */
  const [safety, setSafety] = useState<File | null>(null);

  async function apply() {
    setBusy('Memulihkan data…');
    try {
      const res = await applyBackup(backup, mode);
      toast(mode === 'replace' ? 'Data berhasil dipulihkan dari backup' : `Penggabungan selesai: ${res.added} ditambahkan, ${res.skipped} sudah ada (dilewati)`);
      onClose();
    } catch (e) {
      toast(`Restore gagal, data lama tidak diubah. ${describeDbError(e)}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function run() {
    try {
      const room = await hasRoomFor(backup.totalMediaBytes);
      if (!room.ok) {
        toast('Ruang penyimpanan tidak cukup untuk memulihkan backup ini.', 'error');
        return;
      }
      if (mode === 'replace' && backupFirst && current) {
        setBusy('Membuat backup data saat ini…');
        setSafety(await buildBackupFile(setBusy));
        setBusy(null);
        return; // lanjut setelah pengguna menyimpan & mengonfirmasi (SaveFilePanel)
      }
    } catch (e) {
      setBusy(null);
      toast(`Gagal menyiapkan restore. ${describeDbError(e)}`, 'error');
      return;
    }
    await apply();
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
          <Button variant={mode === 'replace' ? 'danger' : 'primary'} className="flex-1" disabled={!understood || !!busy || !!safety} onClick={run}>
            {busy ?? (mode === 'replace' ? 'Ganti data' : 'Gabungkan')}
          </Button>
        </>
      }
    >
      {safety ? (
        <div className="space-y-3 text-sm">
          <p className="font-semibold">Langkah 1 dari 2: simpan backup data saat ini</p>
          <p className="text-xs text-muted">Data di perangkat ini belum diubah. Simpan file berikut dulu, lalu konfirmasi untuk melanjutkan restore.</p>
          <SaveFilePanel
            file={safety}
            confirm={{
              label: 'Sudah tersimpan — lanjutkan restore',
              onConfirm: async () => {
                await markBackupDone();
                await apply();
              },
            }}
          />
        </div>
      ) : (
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

        {pending.fileSize > LARGE_BACKUP_BYTES && (
          <p className="flex gap-1.5 rounded-2xl border border-gold-300 bg-gold-50 p-3 text-xs" data-testid="restore-large-warning">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold-600" />
            <span>
              File backup ini besar ({fmtBytes(pending.fileSize)}). Pemulihan bisa memakan waktu; jangan tutup atau tinggalkan aplikasi
              sampai selesai. Jika gagal, data saat ini tidak diubah.
            </span>
          </p>
        )}

        <fieldset className="space-y-2">
          <legend className="label">Cara memulihkan</legend>
          <label className={`flex gap-3 rounded-2xl border p-3 ${mode === 'replace' ? 'border-bordo-300 bg-danger-soft' : 'border-sand-200'}`}>
            <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1 accent-danger" />
            <span>
              <strong>Ganti semua data</strong>
              <span className="block text-xs text-muted">Seluruh data di perangkat ini dihapus dan diganti isi backup.</span>
            </span>
          </label>
          <label className={`flex gap-3 rounded-2xl border p-3 ${mode === 'merge' ? 'border-forest-400 bg-forest-50' : 'border-sand-200'}`}>
            <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-1 accent-primary" />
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
            <input type="checkbox" checked={backupFirst} onChange={(e) => setBackupFirst(e.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
            <span>Simpan backup data saat ini terlebih dahulu (disarankan)</span>
          </label>
        )}
        <label className="flex items-start gap-2 rounded-2xl border border-gold-300 bg-gold-50 p-3">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
          <span className="flex gap-1.5">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold-600" />
            {mode === 'replace'
              ? 'Saya mengerti bahwa data saat ini akan diganti dan tidak dapat dikembalikan tanpa file backup.'
              : 'Saya mengerti bahwa catatan dari backup akan ditambahkan ke data saat ini.'}
          </span>
        </label>
      </div>
      )}
    </Modal>
  );
}
