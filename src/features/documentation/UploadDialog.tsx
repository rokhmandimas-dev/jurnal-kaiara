import { useEffect, useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { MediaThumbBlob } from '../../components/media/MediaThumb';
import { useToast } from '../../components/ui/Toast';
import { prepareMedia, MediaError } from '../../db/media';
import { addDocumentation } from '../../db/repo';
import { describeDbError } from '../../db';
import { validateDocumentation } from '../../lib/validation';
import { DOC_CATEGORIES } from '../../lib/constants';
import { toISODate, todayISO } from '../../lib/dates';
import { fmtBytes } from '../../lib/format';
import type { MediaRecord } from '../../types';

export function UploadDialog({ files, onClose }: { files: File[]; onClose: () => void }) {
  const toast = useToast();
  const [prepared, setPrepared] = useState<{ media: MediaRecord; fileDate: string }[]>([]);
  const [processing, setProcessing] = useState(true);
  const [date, setDate] = useState(todayISO());
  const [useFileDate, setUseFileDate] = useState(true);
  const [category, setCategory] = useState(DOC_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: { media: MediaRecord; fileDate: string }[] = [];
      for (const f of files) {
        try {
          const media = await prepareMedia(f, true);
          const fd = toISODate(new Date(f.lastModified || Date.now()));
          out.push({ media, fileDate: fd > todayISO() ? todayISO() : fd });
        } catch (e) {
          toast(e instanceof MediaError ? e.message : `Gagal memproses ${f.name}`, 'error');
        }
      }
      if (alive) {
        setPrepared(out);
        setProcessing(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [files, toast]);

  const total = prepared.reduce((s, p) => s + p.media.size, 0);

  async function save() {
    setSaving(true);
    try {
      const n = await addDocumentation(
        prepared.map((p) => ({ media: p.media, date: useFileDate ? p.fileDate : date, category, description })),
        validateDocumentation,
      );
      toast(`${n} media tersimpan`);
      onClose();
    } catch (e) {
      toast(e instanceof Error && e.name === 'ValidationError' ? e.message : describeDbError(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      title="Tambah dokumentasi"
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving || processing || prepared.length === 0}>
            {saving ? 'Menyimpan…' : `Simpan ${prepared.length || ''}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {processing ? (
          <p className="text-sm text-muted">Memproses {files.length} file…</p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              {prepared.map((p) => (
                <MediaThumbBlob key={p.media.id} media={p.media} className="aspect-square rounded-2xl" />
              ))}
            </div>
            <p className="text-xs text-muted">
              {prepared.length} file · {fmtBytes(total)}
            </p>
          </>
        )}
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={useFileDate} onChange={(e) => setUseFileDate(e.target.checked)} className="h-4 w-4 accent-forest-500" />
          Pakai tanggal dari file
        </label>
        {!useFileDate && <TextField label="Tanggal dokumentasi" type="date" required value={date} onChange={setDate} />}
        <SelectField label="Kategori" value={category} onChange={setCategory} options={DOC_CATEGORIES} />
        <TextAreaField label="Deskripsi" value={description} onChange={setDescription} rows={2} />
      </div>
    </Modal>
  );
}
