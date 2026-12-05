import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { DecimalField, SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveSimple } from '../../db/repo';
import { db } from '../../db';
import { validateGrowth } from '../../lib/validation';
import { numToInput, parseDecimal } from '../../lib/format';
import { ageInDays, todayISO } from '../../lib/dates';
import type { ChildProfile, GrowthMeasurement, LengthMethod } from '../../types';

export function GrowthForm({
  item,
  profile,
  onClose,
}: {
  item: GrowthMeasurement | null;
  profile: ChildProfile;
  onClose: () => void;
}) {
  const toast = useToast();
  const defaultMethod: LengthMethod = ageInDays(profile.birthDate, todayISO()) < 731 ? 'recumbent' : 'standing';
  const { values: v, set, errors, saving, submit } = useForm({
    date: item?.date ?? todayISO(),
    weightKg: numToInput(item?.weightKg),
    lengthCm: numToInput(item?.lengthCm),
    lengthMethod: (item?.lengthMethod ?? defaultMethod) as string,
    headCm: numToInput(item?.headCm),
    muacCm: numToInput(item?.muacCm),
    notes: item?.notes ?? '',
  });

  async function onSave() {
    const err = await submit(async () => {
      await saveSimple(
        db.growth,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          date: v.date,
          weightKg: parseDecimal(v.weightKg),
          lengthCm: parseDecimal(v.lengthCm),
          lengthMethod: v.lengthMethod as LengthMethod,
          headCm: parseDecimal(v.headCm),
          muacCm: parseDecimal(v.muacCm),
          notes: v.notes,
        },
        (input) => validateGrowth(input, profile.birthDate),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Pengukuran tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit pengukuran' : 'Tambah pengukuran'}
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
        <TextField label="Tanggal pengukuran" type="date" required value={v.date} onChange={set('date')} error={errors.date} />
        <p className="-mt-2 text-xs text-muted">Isi minimal satu pengukuran. Kosongkan yang tidak diukur.</p>
        <div className="grid grid-cols-2 gap-3">
          <DecimalField label="Berat badan" unit="kg" placeholder="mis. 7,2" value={v.weightKg} onChange={set('weightKg')} error={errors.weightKg} />
          <DecimalField label="Panjang/tinggi" unit="cm" placeholder="mis. 66,5" value={v.lengthCm} onChange={set('lengthCm')} error={errors.lengthCm} />
          <DecimalField label="Lingkar kepala" unit="cm" value={v.headCm} onChange={set('headCm')} error={errors.headCm} />
          <DecimalField label="LILA" unit="cm" value={v.muacCm} onChange={set('muacCm')} error={errors.muacCm} hint="Lingkar lengan atas" />
        </div>
        <SelectField
          label="Cara ukur panjang/tinggi"
          value={v.lengthMethod}
          onChange={set('lengthMethod')}
          options={[
            { value: 'recumbent', label: 'Berbaring (panjang badan)' },
            { value: 'standing', label: 'Berdiri (tinggi badan)' },
          ]}
          hint="Standar WHO: anak < 2 tahun diukur berbaring. Bila berbeda, nilai dikoreksi 0,7 cm saat menghitung z-score."
        />
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} error={errors.notes} placeholder="mis. ditimbang di posyandu" />
      </div>
    </Modal>
  );
}
