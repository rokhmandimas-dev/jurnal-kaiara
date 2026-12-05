import { useId } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateVaccine } from '../../lib/validation';
import { VACCINE_NAME_SUGGESTIONS, VACCINE_STATUSES } from '../../lib/constants';
import type { VaccineRecord, VaccineStatus } from '../../types';

export function VaccineForm({ item, onClose }: { item: VaccineRecord | null; onClose: () => void }) {
  const toast = useToast();
  const listId = useId();
  const { values: v, set, errors, saving, submit } = useForm({
    name: item?.name ?? '',
    dose: item?.dose ?? '',
    status: (item?.status ?? 'terjadwal') as string,
    scheduledDate: item?.scheduledDate ?? '',
    givenDate: item?.givenDate ?? '',
    place: item?.place ?? '',
    provider: item?.provider ?? '',
    reaction: item?.reaction ?? '',
    nextDoseDate: item?.nextDoseDate ?? '',
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });
  const given = v.status === 'sudah';

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.vaccines,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          name: v.name,
          dose: v.dose,
          status: v.status as VaccineStatus,
          scheduledDate: v.scheduledDate,
          givenDate: v.givenDate,
          place: v.place,
          provider: v.provider,
          reaction: v.reaction,
          nextDoseDate: v.nextDoseDate,
          notes: v.notes,
        },
        validateVaccine,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Data vaksinasi tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit vaksinasi' : 'Tambah vaksinasi'}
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
        <TextField label="Nama vaksin" required value={v.name} onChange={set('name')} error={errors.name} list={listId} placeholder="Ketik atau pilih" />
        <datalist id={listId}>
          {VACCINE_NAME_SUGGESTIONS.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        {/* Layar sangat sempit (320px): bertumpuk agar status 16px tidak terpotong. */}
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <TextField label="Dosis" value={v.dose} onChange={set('dose')} placeholder="mis. Dosis 1" />
          <SelectField label="Status" value={v.status} onChange={set('status')} options={VACCINE_STATUSES.map((s) => ({ value: s.value, label: s.label }))} />
        </div>
        <TextField label="Tanggal jadwal" type="date" value={v.scheduledDate} onChange={set('scheduledDate')} error={errors.scheduledDate} hint="Sesuai jadwal dari dokter/posyandu Anda." />
        {given && (
          <>
            <TextField label="Tanggal pemberian" type="date" required value={v.givenDate} onChange={set('givenDate')} error={errors.givenDate} />
            <TextField label="Tempat vaksinasi" value={v.place} onChange={set('place')} />
            <TextField label="Nama tenaga kesehatan" value={v.provider} onChange={set('provider')} />
            <TextAreaField label="Reaksi setelah vaksin" value={v.reaction} onChange={set('reaction')} rows={2} placeholder="Kosongkan bila tidak ada" />
            <TextField label="Jadwal dosis selanjutnya" type="date" value={v.nextDoseDate} onChange={set('nextDoseDate')} error={errors.nextDoseDate} />
          </>
        )}
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} rows={2} />
        <MediaPicker label="Foto bukti vaksinasi" state={v.media} onChange={set('media')} />
      </div>
    </Modal>
  );
}
