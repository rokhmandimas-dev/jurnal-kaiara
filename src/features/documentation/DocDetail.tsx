import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { useMediaRecord, useObjectUrl } from '../../hooks/useObjectUrl';
import { db, describeDbError } from '../../db';
import { deleteDocumentation } from '../../db/repo';
import { validateDocumentation, firstError } from '../../lib/validation';
import { DOC_CATEGORIES } from '../../lib/constants';
import { formatDate } from '../../lib/dates';
import { fmtBytes } from '../../lib/format';
import type { DocumentationItem } from '../../types';

export function DocDetail({ doc, onClose }: { doc: DocumentationItem; onClose: () => void }) {
  const toast = useToast();
  const rec = useMediaRecord(doc.mediaId);
  const url = useObjectUrl(rec?.blob);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [date, setDate] = useState(doc.date);
  const [category, setCategory] = useState(doc.category);
  const [description, setDescription] = useState(doc.description ?? '');
  const cats = DOC_CATEGORIES.includes(doc.category) ? DOC_CATEGORIES : [doc.category, ...DOC_CATEGORIES];

  async function save() {
    const res = validateDocumentation({ ...doc, date, category, description, updatedAt: new Date().toISOString() });
    if (!res.ok) return toast(firstError(res.errors), 'error');
    try {
      await db.documents.put(res.value);
      toast('Dokumentasi diperbarui');
      setEditing(false);
    } catch (e) {
      toast(describeDbError(e), 'error');
    }
  }

  return (
    <>
      <Modal open onClose={onClose} title={formatDate(doc.date, 'd MMMM yyyy')} wide>
        <div className="space-y-3">
          <div className="flex max-h-[55dvh] items-center justify-center overflow-hidden rounded-2xl bg-black">
            {url && rec?.kind === 'image' && <img src={url} alt={doc.description ?? 'Dokumentasi'} className="max-h-[55dvh] w-auto object-contain" />}
            {url && rec?.kind === 'video' && <video src={url} controls playsInline className="max-h-[55dvh] w-full" />}
            {rec === null && <p className="p-10 text-white/70">Media tidak ditemukan</p>}
          </div>
          {editing ? (
            <div className="space-y-3">
              <TextField label="Tanggal" type="date" value={date} onChange={setDate} />
              <SelectField label="Kategori" value={category} onChange={setCategory} options={cats} />
              <TextAreaField label="Deskripsi" value={description} onChange={setDescription} rows={2} />
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setEditing(false)}>
                  Batal
                </Button>
                <Button className="flex-1" onClick={save}>
                  Simpan
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm">
                <span className="chip bg-beige-100 text-beige-600">{doc.category}</span>
                {rec && <span className="ml-2 text-xs text-muted">{fmtBytes(rec.size)}</span>}
              </p>
              {doc.description && <p className="whitespace-pre-wrap text-sm text-ink/80">{doc.description}</p>}
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" icon={<Pencil size={16} />} onClick={() => setEditing(true)}>
                  Edit info
                </Button>
                <Button variant="ghost" size="sm" icon={<Trash2 size={16} />} onClick={() => setConfirm(true)}>
                  Hapus
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title="Hapus media?"
        message="Foto/video ini akan dihapus permanen dari perangkat. Pastikan Anda sudah memiliki backup bila masih diperlukan."
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          await deleteDocumentation(doc.id);
          setConfirm(false);
          toast('Media dihapus');
          onClose();
        }}
      />
    </>
  );
}
