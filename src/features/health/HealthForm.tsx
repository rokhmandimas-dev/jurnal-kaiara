import { Plus, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { DecimalField, TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateHealth } from '../../lib/validation';
import { numToInput, parseDecimal } from '../../lib/format';
import { todayISO } from '../../lib/dates';
import type { HealthEntry, Medication } from '../../types';

export function HealthForm({ item, onClose }: { item: HealthEntry | null; onClose: () => void }) {
  const toast = useToast();
  const { values: v, set, errors, saving, submit } = useForm({
    date: item?.date ?? todayISO(),
    time: item?.time ?? '',
    symptoms: item?.symptoms ?? '',
    temperatureC: numToInput(item?.temperatureC),
    medications: (item?.medications ?? []) as Medication[],
    consultation: item?.consultation ?? '',
    provider: item?.provider ?? '',
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });
  const meds = v.medications;
  const setMed = (i: number, patch: Partial<Medication>) => set('medications')(meds.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.health,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          date: v.date,
          time: v.time,
          symptoms: v.symptoms,
          temperatureC: parseDecimal(v.temperatureC),
          medications: meds
            .map((m) => ({ name: m.name.trim(), dose: m.dose?.trim() || undefined, time: m.time || undefined }))
            .filter((m) => m.name),
          consultation: v.consultation,
          provider: v.provider,
          notes: v.notes,
        },
        validateHealth,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Catatan kesehatan tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit catatan kesehatan' : 'Catatan kesehatan'}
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
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Tanggal" type="date" required value={v.date} onChange={set('date')} error={errors.date} />
          <TextField label="Jam" type="time" value={v.time} onChange={set('time')} error={errors.time} />
        </div>
        <TextAreaField label="Keluhan / gejala" required value={v.symptoms} onChange={set('symptoms')} rows={2} error={errors.symptoms} />
        <DecimalField label="Suhu tubuh" unit="°C" value={v.temperatureC} onChange={set('temperatureC')} error={errors.temperatureC} placeholder="mis. 37,8" />
        <fieldset>
          <legend className="label">Obat / suplemen</legend>
          <div className="space-y-2">
            {meds.map((m, i) => (
              <div key={i} className="rounded-2xl border border-cream-200 bg-tile p-2.5">
                <div className="flex gap-2">
                  <input className="input flex-1" aria-label={`Nama obat ${i + 1}`} placeholder="Nama obat/suplemen" value={m.name} maxLength={200} onChange={(e) => setMed(i, { name: e.target.value })} />
                  <button type="button" aria-label="Hapus obat" className="rounded-lg px-2 text-muted hover:bg-sand-100" onClick={() => set('medications')(meds.filter((_, j) => j !== i))}>
                    <X size={18} />
                  </button>
                </div>
                {/* Bertumpuk di ponsel agar teks 16px tidak terpotong; dua kolom mulai layar sm. */}
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input className="input py-2 text-sm" aria-label={`Dosis obat ${i + 1}`} placeholder="Dosis (sesuai resep)" value={m.dose ?? ''} maxLength={200} onChange={(e) => setMed(i, { dose: e.target.value })} />
                  <input className="input py-2 text-sm" type="time" aria-label={`Waktu pemberian obat ${i + 1}`} value={m.time ?? ''} onChange={(e) => setMed(i, { time: e.target.value })} />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => set('medications')([...meds, { name: '', dose: '', time: '' }])}
              className="flex w-full items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-sand-300 py-2 text-sm font-semibold text-muted transition-colors hover:border-gold-400 hover:bg-gold-50 hover:text-ink"
            >
              <Plus size={16} /> Tambah obat/suplemen
            </button>
            {errors.medications && <p className="text-xs font-semibold text-clay-600">{errors.medications}</p>}
          </div>
          <p className="mt-1 text-xs text-muted">Catat dosis persis seperti yang diberikan dokter/apoteker.</p>
        </fieldset>
        <TextAreaField label="Hasil konsultasi dokter" value={v.consultation} onChange={set('consultation')} rows={3} />
        <TextField label="Nama dokter / fasilitas kesehatan" value={v.provider} onChange={set('provider')} />
        <TextAreaField label="Catatan tambahan" value={v.notes} onChange={set('notes')} rows={2} />
        <MediaPicker label="Foto dokumen medis" state={v.media} onChange={set('media')} />
      </div>
    </Modal>
  );
}
