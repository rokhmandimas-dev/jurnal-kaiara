import { AlertTriangle, Check } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateStool } from '../../lib/validation';
import { STOOL_COLORS, STOOL_TEXTURES, STOOL_VOLUMES } from '../../lib/constants';
import { todayISO } from '../../lib/dates';
import { format } from 'date-fns';
import type { StoolColor, StoolRecord, StoolTexture, StoolVolume } from '../../types';
import { CONCERN_ADVICE, concernReasons } from './logic';
import { ColorSwatch, TextureIcon } from './visuals';

export function StoolForm({ item, onClose }: { item: StoolRecord | null; onClose: () => void }) {
  const toast = useToast();
  const { values: v, set, errors, saving, submit } = useForm({
    date: item?.date ?? todayISO(),
    time: item?.time ?? format(new Date(), 'HH:mm'),
    color: (item?.color ?? '') as StoolColor | '',
    colorNote: item?.colorNote ?? '',
    texture: (item?.texture ?? '') as StoolTexture | '',
    textureNote: item?.textureNote ?? '',
    volume: (item?.volume ?? '') as StoolVolume | '',
    hasMucus: item?.hasMucus ?? false,
    hasBlood: item?.hasBlood ?? false,
    unusualOdor: item?.unusualOdor ?? false,
    straining: item?.straining ?? false,
    difficulty: item?.difficulty ?? false,
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });
  const concerns = v.color ? concernReasons({ color: v.color, hasBlood: v.hasBlood }) : v.hasBlood ? concernReasons({ color: 'kuning', hasBlood: true }) : [];

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.stools,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          date: v.date,
          time: v.time,
          color: v.color as StoolColor,
          colorNote: v.colorNote,
          texture: v.texture as StoolTexture,
          textureNote: v.textureNote,
          volume: (v.volume || undefined) as StoolVolume | undefined,
          hasMucus: v.hasMucus,
          hasBlood: v.hasBlood,
          unusualOdor: v.unusualOdor,
          straining: v.straining,
          difficulty: v.difficulty,
          notes: v.notes,
        },
        validateStool,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Catatan BAB tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit catatan BAB' : 'Catat BAB'}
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
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Tanggal" type="date" required value={v.date} onChange={set('date')} error={errors.date} />
          <TextField label="Jam" type="time" value={v.time} onChange={set('time')} error={errors.time} />
        </div>

        <fieldset>
          <legend className="label">
            Warna <span className="text-clay-500">*</span>
          </legend>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Warna tinja">
            {STOOL_COLORS.map((c) => {
              const on = v.color === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set('color')(c.value)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2 text-center text-[11px] font-semibold leading-tight transition-colors ${
                    on ? 'border-gold-400 bg-gold-50 ring-2 ring-gold-400' : 'border-sand-200 bg-paper hover:border-gold-300'
                  }`}
                >
                  <span className="relative">
                    <ColorSwatch color={c.value} size={32} />
                    {on && (
                      <span className="absolute -right-1 -top-1 rounded-full bg-gold-400 p-0.5 text-on-gold">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  {c.label}
                </button>
              );
            })}
          </div>
          {errors.color && <p className="mt-1 text-xs font-semibold text-clay-600">Pilih warna tinja</p>}
          {v.color === 'lainnya' && (
            <div className="mt-2">
              <TextField label="Keterangan warna" value={v.colorNote} onChange={set('colorNote')} placeholder="mis. kuning kehijauan" error={errors.colorNote} />
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="label">
            Tekstur / konsistensi <span className="text-clay-500">*</span>
          </legend>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Tekstur tinja">
            {STOOL_TEXTURES.map((t) => {
              const on = v.texture === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set('texture')(t.value)}
                  className={`flex flex-col items-center gap-1 rounded-2xl border p-2 text-center text-[11px] font-semibold leading-tight transition-colors ${
                    on ? 'border-gold-400 bg-gold-50 text-ink ring-2 ring-gold-400' : 'border-sand-200 bg-paper text-sand-600 hover:border-gold-300'
                  }`}
                >
                  <span className={on ? 'text-sand-700' : ''}>
                    <TextureIcon texture={t.value} />
                  </span>
                  <span className="text-ink">{t.label}</span>
                </button>
              );
            })}
          </div>
          {errors.texture && <p className="mt-1 text-xs font-semibold text-clay-600">Pilih tekstur</p>}
          {v.texture === 'lainnya' && (
            <div className="mt-2">
              <TextField label="Keterangan tekstur" value={v.textureNote} onChange={set('textureNote')} error={errors.textureNote} />
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="label">Volume perkiraan</legend>
          <div className="flex gap-2">
            {STOOL_VOLUMES.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={v.volume === o.value}
                onClick={() => set('volume')(v.volume === o.value ? '' : o.value)}
                className={`pill flex-1 text-sm ${v.volume === o.value ? 'pill-on' : 'pill-off'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <YesNo label="Lendir" value={v.hasMucus} onChange={set('hasMucus')} yes="Ada lendir" no="Tidak ada" />
          <YesNo label="Darah" value={v.hasBlood} onChange={set('hasBlood')} yes="Ada darah" no="Tidak ada" />
        </div>

        <fieldset>
          <legend className="label">Pengamatan lain</legend>
          <div className="flex flex-wrap gap-2">
            <Toggle label="Bau tidak biasa" value={v.unusualOdor} onChange={set('unusualOdor')} />
            <Toggle label="Mengejan" value={v.straining} onChange={set('straining')} />
            <Toggle label="Tampak kesulitan BAB" value={v.difficulty} onChange={set('difficulty')} />
          </div>
        </fieldset>

        {concerns.length > 0 && (
          <div className="flex gap-2 rounded-2xl border border-bordo-200 bg-danger-soft p-3 text-sm text-on-danger-soft" role="alert">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">{concerns.join(' · ')}</p>
              <p className="mt-0.5 text-xs">{CONCERN_ADVICE}</p>
            </div>
          </div>
        )}

        <MediaPicker label="Foto dokumentasi (opsional)" state={v.media} onChange={set('media')} max={4} />
        <p className="-mt-3 text-xs text-muted">Foto hanya tersimpan di perangkat ini dan ikut backup ZIP. Tidak pernah dikirim ke server.</p>
        <TextAreaField label="Catatan tambahan" value={v.notes} onChange={set('notes')} rows={2} placeholder="mis. setelah makan alpukat, rewel sebelum BAB" />
      </div>
    </Modal>
  );
}

function YesNo({ label, value, onChange, yes, no }: { label: string; value: boolean; onChange: (v: boolean) => void; yes: string; no: string }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange(false)} className={`pill flex-1 ${!value ? 'pill-on' : 'pill-off'}`}>
          {no}
        </button>
        <button type="button" aria-pressed={value} onClick={() => onChange(true)} className={`pill flex-1 ${value ? 'pill-on' : 'pill-off'}`}>
          {yes}
        </button>
      </div>
    </fieldset>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" aria-pressed={value} onClick={() => onChange(!value)} className={`pill text-sm ${value ? 'pill-on' : 'pill-off'}`}>
      {value && <Check size={13} className="-ml-0.5 mr-1 inline" />}
      {label}
    </button>
  );
}
