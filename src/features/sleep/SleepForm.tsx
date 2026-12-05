import { useState } from 'react';
import { format } from 'date-fns';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { Segmented } from '../../components/ui/Segmented';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import type { SleepSession, SleepType } from '../../types';
import { fmtDuration, guessSleepType } from './logic';
import { saveSleep } from './repo';

const toLocalInput = (iso?: string) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : '');
/** Nilai input datetime-local (waktu lokal perangkat) → ISO UTC. Nilai tak valid diteruskan ke validasi. */
const fromLocalInput = (v: string) => {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
};

/** Tambah / edit / koreksi sesi tidur (termasuk sesi yang lupa dicatat atau belum ditutup). */
export function SleepForm({ item, onClose }: { item: SleepSession | null; onClose: () => void }) {
  const toast = useToast();
  const initialStart = item?.startAt ?? new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { values: v, set, errors, saving, submit } = useForm({
    startAt: toLocalInput(initialStart),
    endAt: toLocalInput(item ? item.endAt : new Date().toISOString()),
    ongoing: item ? !item.endAt : false,
    type: (item?.type ?? guessSleepType(new Date(initialStart))) as SleepType,
    notes: item?.notes ?? '',
  });

  // Untuk catatan baru, jenis tidur mengikuti jam mulai sampai orang tua memilihnya sendiri.
  const [typeTouched, setTypeTouched] = useState(!!item);
  const onStartChange = (val: string) => {
    set('startAt')(val);
    const d = new Date(val);
    if (!typeTouched && !Number.isNaN(d.getTime())) set('type')(guessSleepType(d));
  };
  const onTypeChange = (t: SleepType) => {
    setTypeTouched(true);
    set('type')(t);
  };

  const start = fromLocalInput(v.startAt);
  const end = v.ongoing ? undefined : fromLocalInput(v.endAt);
  const preview = start && end && !Number.isNaN(Date.parse(start)) && !Number.isNaN(Date.parse(end)) ? Date.parse(end) - Date.parse(start) : null;

  async function onSave() {
    const err = await submit(async () => {
      await saveSleep({ id: item?.id, createdAt: item?.createdAt, startAt: start ?? '', endAt: end, type: v.type, notes: v.notes });
    });
    if (err) toast(err, 'error');
    else {
      toast('Catatan tidur tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit sesi tidur' : 'Tambah catatan tidur'}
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
        {!item && (
          <p className="rounded-2xl bg-tile p-3 text-xs text-muted">
            Gunakan formulir ini untuk mencatat tidur yang lupa direkam. Untuk pencatatan biasa, cukup tekan tombol Mulai Tidur dan Bangun.
          </p>
        )}
        <TextField label="Mulai tidur" type="datetime-local" required value={v.startAt} onChange={onStartChange} error={errors.startAt} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={v.ongoing} onChange={(e) => set('ongoing')(e.target.checked)} />
          Masih tidur (belum bangun)
        </label>
        {!v.ongoing && <TextField label="Bangun" type="datetime-local" required value={v.endAt} onChange={set('endAt')} error={errors.endAt} />}
        {v.ongoing && errors.endAt && <p className="text-xs font-semibold text-clay-600">{errors.endAt}</p>}
        {preview !== null && preview > 0 && (
          <p className="text-sm text-muted">
            Durasi: <strong className="text-ink">{fmtDuration(preview)}</strong>
          </p>
        )}
        <div>
          <p className="label">Jenis tidur</p>
          <Segmented<SleepType>
            ariaLabel="Jenis tidur"
            value={v.type}
            onChange={onTypeChange}
            options={[
              { value: 'siang', label: 'Tidur siang' },
              { value: 'malam', label: 'Tidur malam' },
            ]}
          />
        </div>
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} rows={2} placeholder="mis. tidur di gendongan, terbangun sekali" />
      </div>
    </Modal>
  );
}
