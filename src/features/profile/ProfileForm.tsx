import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { DecimalField, SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveProfile } from '../../db/repo';
import { prepareMedia, MediaError } from '../../db/media';
import { validateProfile } from '../../lib/validation';
import { numToInput, parseDecimal } from '../../lib/format';
import { BLOOD_TYPES } from '../../lib/constants';
import type { ChildProfile, MediaRecord } from '../../types';
import { ProfileAvatar } from './ProfileAvatar';

export function ProfileForm({ profile, onClose }: { profile: ChildProfile | null; onClose: () => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [newPhoto, setNewPhoto] = useState<MediaRecord | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const { values: v, set, errors, saving, submit } = useForm({
    fullName: profile?.fullName ?? '',
    nickname: profile?.nickname ?? '',
    sex: (profile?.sex ?? 'female') as string,
    birthDate: profile?.birthDate ?? '',
    birthTime: profile?.birthTime ?? '',
    birthWeightKg: numToInput(profile?.birthWeightKg),
    birthLengthCm: numToInput(profile?.birthLengthCm),
    birthHeadCm: numToInput(profile?.birthHeadCm),
    bloodType: profile?.bloodType ?? '',
    notes: profile?.notes ?? '',
  });

  const hasPhoto = !!newPhoto || (!!profile?.photoMediaId && !removePhoto);

  async function pickPhoto(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    try {
      setNewPhoto(await prepareMedia(f, false));
      setRemovePhoto(false);
    } catch (e) {
      toast(e instanceof MediaError ? e.message : 'Gagal memproses foto', 'error');
    }
  }

  async function onSave() {
    const err = await submit(async () => {
      await saveProfile(
        {
          id: 'main',
          fullName: v.fullName,
          nickname: v.nickname,
          sex: v.sex as ChildProfile['sex'],
          birthDate: v.birthDate,
          birthTime: v.birthTime,
          birthWeightKg: parseDecimal(v.birthWeightKg),
          birthLengthCm: parseDecimal(v.birthLengthCm),
          birthHeadCm: parseDecimal(v.birthHeadCm),
          bloodType: v.bloodType,
          notes: v.notes,
          photoMediaId: profile?.photoMediaId,
          updatedAt: '',
        },
        validateProfile,
        newPhoto,
        removePhoto,
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Profil tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={profile ? 'Edit profil' : 'Buat profil'}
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
        <div className="flex items-center gap-4">
          {newPhoto ? (
            <ProfileAvatar name={v.fullName} blob={newPhoto.blob} />
          ) : (
            <ProfileAvatar name={v.fullName} mediaId={removePhoto ? undefined : profile?.photoMediaId} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="soft" size="sm" icon={<Camera size={16} />} onClick={() => fileRef.current?.click()}>
              {hasPhoto ? 'Ganti foto' : 'Pilih foto'}
            </Button>
            {hasPhoto && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 size={16} />}
                onClick={() => {
                  setNewPhoto(null);
                  setRemovePhoto(true);
                }}
              >
                Hapus
              </Button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files)} />
        </div>
        <TextField label="Nama lengkap" required value={v.fullName} onChange={set('fullName')} error={errors.fullName} />
        <TextField label="Nama panggilan" value={v.nickname} onChange={set('nickname')} error={errors.nickname} />
        <SelectField
          label="Jenis kelamin"
          value={v.sex}
          onChange={set('sex')}
          options={[
            { value: 'female', label: 'Perempuan' },
            { value: 'male', label: 'Laki-laki' },
          ]}
          hint="Dipakai untuk memilih kurva standar WHO yang sesuai."
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Tanggal lahir" type="date" required value={v.birthDate} onChange={set('birthDate')} error={errors.birthDate} />
          <TextField label="Jam lahir" type="time" value={v.birthTime} onChange={set('birthTime')} error={errors.birthTime} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <DecimalField label="Berat lahir" unit="kg" value={v.birthWeightKg} onChange={set('birthWeightKg')} error={errors.birthWeightKg} />
          <DecimalField label="Panjang lahir" unit="cm" value={v.birthLengthCm} onChange={set('birthLengthCm')} error={errors.birthLengthCm} />
          <DecimalField label="Lingkar kepala lahir" unit="cm" value={v.birthHeadCm} onChange={set('birthHeadCm')} error={errors.birthHeadCm} />
          <SelectField label="Golongan darah" value={v.bloodType} onChange={set('bloodType')} options={BLOOD_TYPES} placeholder="Belum diketahui" />
        </div>
        <TextAreaField label="Catatan tambahan" value={v.notes} onChange={set('notes')} error={errors.notes} />
      </div>
    </Modal>
  );
}
