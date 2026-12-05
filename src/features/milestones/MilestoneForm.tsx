import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateMilestone } from '../../lib/validation';
import { MILESTONE_CATEGORIES } from '../../lib/constants';
import { todayISO } from '../../lib/dates';
import type { Milestone, MilestoneCategory } from '../../types';

export function MilestoneForm({ item, category, onClose }: { item: Milestone | null; category?: MilestoneCategory; onClose: () => void }) {
  const toast = useToast();
  const { values: v, set, errors, saving, submit } = useForm({
    category: (item?.category ?? category ?? 'motorik_kasar') as string,
    title: item?.title ?? '',
    achievedDate: item ? (item.achievedDate ?? '') : todayISO(),
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.milestones,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          category: v.category as MilestoneCategory,
          title: v.title,
          achievedDate: v.achievedDate,
          notes: v.notes,
        },
        validateMilestone,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Milestone tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit milestone' : 'Catat milestone'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Batal
          </Button>
          <Button className="flex-1" onClick={onSave} disabled={saving}>
            {saving ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <SelectField label="Kategori" value={v.category} onChange={set('category')} options={MILESTONE_CATEGORIES} />
        <TextField label="Nama aktivitas" required value={v.title} onChange={set('title')} error={errors.title} placeholder="mis. Tengkurap sendiri" />
        <TextField
          label="Tanggal tercapai"
          type="date"
          value={v.achievedDate}
          onChange={set('achievedDate')}
          error={errors.achievedDate}
          hint="Kosongkan bila sedang diamati/belum tercapai."
        />
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} rows={3} />
        <MediaPicker label="Foto / video pendukung" state={v.media} onChange={set('media')} allowVideo />
      </div>
    </Modal>
  );
}
