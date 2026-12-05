import { useState, type ReactNode } from 'react';
import { CheckCircle2, Download, FileCheck2, Info, Share } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { canShareFile, downloadBlob, isAppleMobile, shareFile } from '../../lib/download';
import { fmtBytes } from '../../lib/format';

type LastAction = 'shared' | 'cancelled' | 'share-failed' | 'downloaded' | null;

export interface ConfirmSaved {
  /** Teks tombol konfirmasi, mis. "Ya, backup sudah tersimpan". */
  label: string;
  /** Dipanggil hanya ketika pengguna menekan tombol konfirmasi. */
  onConfirm: () => Promise<void> | void;
}

/**
 * Langkah kedua penyimpanan file: file SUDAH dibuat, tombol di sini memanggil
 * Share Sheet / unduhan langsung dari klik pengguna.
 *
 * Bila `confirm` diisi (backup), status hanya diperbarui setelah pengguna menyatakan
 * file sudah tersimpan — selesainya Share Sheet atau unduhan bukan bukti pasti.
 */
export function SaveFilePanel({ file, confirm, hint }: { file: File; confirm?: ConfirmSaved; hint?: ReactNode }) {
  const [last, setLast] = useState<LastAction>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const share = isAppleMobile() && canShareFile(file);

  // Dipanggil langsung dari onClick: tidak ada `await` sebelum navigator.share().
  function onShare() {
    shareFile(file).then(
      (r) => setLast(r),
      () => setLast('share-failed'),
    );
  }

  function onDownload() {
    downloadBlob(file, file.name);
    setLast('downloaded');
  }

  async function onConfirm() {
    if (!confirm) return;
    setConfirming(true);
    try {
      await confirm.onConfirm();
      setConfirmed(true);
    } finally {
      setConfirming(false);
    }
  }

  const acted = last === 'shared' || last === 'downloaded';

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-3 rounded-2xl bg-tile px-3.5 py-3">
        <FileCheck2 size={22} className="shrink-0 text-forest-600" />
        <div className="min-w-0">
          <p className="truncate font-semibold" data-testid="file-name">
            {file.name}
          </p>
          <p className="text-xs text-muted">{fmtBytes(file.size)} · siap disimpan</p>
        </div>
      </div>

      {hint}

      <div className="flex flex-col gap-2">
        {share && (
          <Button icon={<Share size={18} />} onClick={onShare} disabled={confirmed}>
            Simpan / Bagikan
          </Button>
        )}
        <Button variant={share ? 'secondary' : 'primary'} icon={<Download size={18} />} onClick={onDownload} disabled={confirmed}>
          {share ? 'Unduh langsung (alternatif)' : 'Unduh file'}
        </Button>
      </div>
      {share && !last && (
        <p className="text-xs text-muted">
          Di iPhone/iPad, pilih <strong>"Simpan ke File"</strong> pada lembar Bagikan, lalu tentukan folder (mis. iCloud Drive atau Di iPhone
          Saya).
        </p>
      )}

      <div role="status" aria-live="polite">
        {last === 'cancelled' && (
          <Note>Lembar Bagikan ditutup tanpa memilih tujuan. File belum disimpan — tekan "Simpan / Bagikan" lagi bila ingin menyimpan.</Note>
        )}
        {last === 'share-failed' && <Note>Lembar Bagikan tidak dapat dibuka. Gunakan tombol "Unduh langsung" sebagai alternatif.</Note>}
        {last === 'shared' && <Note>Lembar Bagikan selesai. Pastikan Anda memilih tujuan yang menyimpan file (mis. "Simpan ke File").</Note>}
        {last === 'downloaded' && (
          <Note>
            Unduhan dimulai. Periksa folder Unduhan{isAppleMobile() ? ' di app Files' : ''}. Jika file tidak muncul, coba lagi
            {share ? ' dengan "Simpan / Bagikan"' : ''}.
          </Note>
        )}
      </div>

      {confirm && acted && !confirmed && (
        <div className="rounded-2xl border border-gold-300 bg-gold-50 p-3">
          <p className="font-semibold text-ink">Sudah memastikan file tersimpan?</p>
          <p className="mt-0.5 text-xs text-muted">
            Buka {isAppleMobile() ? 'app Files' : 'folder unduhan'} dan pastikan <strong>{file.name}</strong> ada di sana. Status backup baru diperbarui
            setelah Anda mengonfirmasi.
          </p>
          <Button className="mt-2 w-full" icon={<CheckCircle2 size={18} />} onClick={onConfirm} disabled={confirming}>
            {confirming ? 'Menyimpan status…' : confirm.label}
          </Button>
        </div>
      )}
      {confirmed && (
        <p className="flex items-center gap-1.5 font-semibold text-forest-700">
          <CheckCircle2 size={16} /> Tercatat. Terima kasih sudah menyimpan backup.
        </p>
      )}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-1.5 rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink/85">
      <Info size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Dialog berisi SaveFilePanel. */
export function SaveFileDialog({
  file,
  title,
  confirm,
  hint,
  onClose,
}: {
  file: File;
  title: string;
  confirm?: ConfirmSaved;
  hint?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Button variant="secondary" className="flex-1" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <SaveFilePanel file={file} confirm={confirm} hint={hint} />
    </Modal>
  );
}
