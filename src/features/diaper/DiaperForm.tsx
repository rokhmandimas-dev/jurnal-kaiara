import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { AlertTriangle, Check, Clock } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { URINE_LEVELS } from '../../lib/constants';
import type { DiaperChange, UrineLevel } from '../../types';
import { fmtClock, orderWarnings } from './logic';
import { saveDiaper } from './repo';
import { UrineIcon } from './visuals';

const toLocalInput = (ms: number) => format(new Date(ms), "yyyy-MM-dd'T'HH:mm");
/** datetime-local (waktu lokal) → ISO UTC; nilai tak valid diteruskan ke validasi. */
const fromLocalInput = (v: string) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
};

export type DiaperFormMode =
  /** Tombol "Ganti Popok Sekarang": timestamp diambil saat tombol ditekan */
  | { kind: 'now'; at: number }
  | { kind: 'manual' }
  | { kind: 'edit'; item: DiaperChange };

export function DiaperForm({ mode, list, onClose }: { mode: DiaperFormMode; list: DiaperChange[]; onClose: () => void }) {
  const toast = useToast();
  const item = mode.kind === 'edit' ? mode.item : null;
  const capturedAt = mode.kind === 'now' ? mode.at : null;
  const { values: v, set, errors, saving, submit } = useForm({
    // Untuk "sekarang", timestamp asli (dengan detik) dipakai selama pengguna tidak mengubah waktu.
    when: toLocalInput(item ? Date.parse(item.changedAt) : capturedAt ?? Date.now()),
    urine: (item?.urine ?? '') as UrineLevel | '',
    notes: item?.notes ?? '',
  });
  const [editTime, setEditTime] = useState(mode.kind !== 'now');
  const [confirmed, setConfirmed] = useState(false);

  const changedAt = !editTime && capturedAt !== null ? new Date(capturedAt).toISOString() : fromLocalInput(v.when);
  const warnings = useMemo(
    () => (mode.kind === 'now' && !editTime ? [] : orderWarnings(list, { id: item?.id, changedAt })),
    [list, item?.id, changedAt, mode.kind, editTime],
  );
  const needsConfirm = warnings.some((w) => w.kind !== 'inserted') && !confirmed;

  async function onSave() {
    if (!v.urine) {
      toast('Pilih tingkat pipis terlebih dahulu', 'error');
      return;
    }
    if (needsConfirm) {
      setConfirmed(true);
      return;
    }
    const err = await submit(async () => {
      await saveDiaper({ id: item?.id, createdAt: item?.createdAt, changedAt, urine: v.urine, notes: v.notes });
    });
    if (err) toast(err, 'error');
    else {
      toast(item ? 'Catatan popok diperbarui' : `Pergantian popok pukul ${fmtClock(changedAt)} tersimpan`);
      onClose();
    }
  }

  const title = item ? 'Edit pergantian popok' : mode.kind === 'manual' ? 'Catat pergantian terlewat' : 'Ganti popok';

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Batal
          </Button>
          <Button className="flex-1" onClick={onSave} disabled={saving || !v.urine}>
            {saving ? 'Menyimpan…' : confirmed && warnings.some((w) => w.kind !== 'inserted') ? 'Tetap simpan' : 'Simpan'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {!editTime && capturedAt !== null ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-tile px-3.5 py-3">
            <p className="flex items-center gap-2 text-sm">
              <Clock size={16} className="shrink-0 text-forest-500" />
              <span>
                Diganti pukul <strong className="font-display text-lg">{fmtClock(new Date(capturedAt).toISOString())}</strong>
                <span className="block text-xs text-muted">{format(new Date(capturedAt), 'EEEE, d MMMM yyyy', { locale: localeId })}</span>
              </span>
            </p>
            <button type="button" className="shrink-0 text-sm font-semibold text-clay-600" onClick={() => setEditTime(true)}>
              Ubah waktu
            </button>
          </div>
        ) : (
          <div>
            {mode.kind === 'manual' && (
              <p className="mb-3 rounded-2xl bg-tile p-3 text-xs text-muted">
                Untuk pergantian yang lupa dicatat. Pilih tanggal dan jam saat popok diganti; waktu di masa depan tidak dapat disimpan.
              </p>
            )}
            <TextField
              label="Tanggal & jam pergantian"
              type="datetime-local"
              required
              value={v.when}
              onChange={(x) => {
                set('when')(x);
                setConfirmed(false);
              }}
              error={errors.changedAt}
            />
          </div>
        )}

        {warnings.length > 0 && (
          <ul className="space-y-1.5" role={confirmed ? 'alert' : undefined}>
            {warnings.map((w) => (
              <li
                key={w.kind}
                className={`flex gap-2 rounded-2xl p-3 text-xs ${w.kind === 'inserted' ? 'bg-tile text-muted' : 'border border-gold-300 bg-gold-50 text-ink'}`}
              >
                <AlertTriangle size={15} className={`mt-0.5 shrink-0 ${w.kind === 'inserted' ? '' : 'text-gold-600'}`} />
                <span>{w.message}</span>
              </li>
            ))}
            {confirmed && warnings.some((w) => w.kind !== 'inserted') && (
              <li className="px-1 text-xs font-semibold text-ink">Periksa kembali waktunya. Tekan "Tetap simpan" bila sudah benar.</li>
            )}
          </ul>
        )}

        <fieldset>
          <legend className="label">
            Tingkat pipis pada popok yang dilepas <span className="text-clay-500">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4" role="radiogroup" aria-label="Tingkat pipis">
            {URINE_LEVELS.map((u) => {
              const on = v.urine === u.value;
              return (
                <button
                  key={u.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set('urine')(u.value)}
                  className={`relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center text-sm font-semibold transition-colors ${
                    on ? 'border-gold-400 bg-gold-50 text-ink ring-2 ring-gold-400' : 'border-sand-200 bg-paper text-ink hover:border-gold-300'
                  }`}
                >
                  <span className={on ? 'text-forest-500' : 'text-sand-600'}>
                    <UrineIcon level={u.value} size={22} />
                  </span>
                  {u.label}
                  {on && (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-gold-400 p-0.5 text-on-gold">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {(errors.urine || !v.urine) && <p className="mt-1.5 text-xs text-muted">{errors.urine ?? 'Pilih salah satu tingkat untuk menyimpan.'}</p>}
        </fieldset>

        <TextAreaField label="Catatan (opsional)" value={v.notes} onChange={set('notes')} rows={2} placeholder="mis. ruam kemerahan, ganti merek popok" error={errors.notes} />
        <p className="-mt-3 text-xs text-muted">Jurnal Popok terpisah dari Jurnal BAB. Bila Kaiara BAB, catat juga di Jurnal BAB.</p>
      </div>
    </Modal>
  );
}
