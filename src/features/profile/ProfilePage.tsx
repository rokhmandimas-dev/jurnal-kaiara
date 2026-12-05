import { Botanical } from '../../components/ui/Botanical';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState } from '../../components/ui/EmptyState';
import { useProfile } from '../../hooks/useProfile';
import { ageParts, formatAge, formatDateLong } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfileForm } from './ProfileForm';

export default function ProfilePage() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);

  if (profile === undefined) return <Spinner />;

  return (
    <>
      <PageHeader
        title="Profil Anak"
        back
        action={
          profile && (
            <Button variant="soft" size="sm" icon={<Pencil size={16} />} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )
        }
      />
      {!profile ? (
        <Card>
          <EmptyState title="Profil belum ada" description="Isi profil anak untuk mulai mencatat." action={<Button onClick={() => setEditing(true)}>Buat profil</Button>} />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="relative flex flex-col items-center overflow-hidden text-center">
            <Botanical className="absolute -right-8 -top-6 h-40 w-40 text-forest-500 opacity-20" />
            <ProfileAvatar mediaId={profile.photoMediaId} name={profile.nickname || profile.fullName} size="lg" />
            <h2 className="display mt-3 text-2xl">{profile.fullName}</h2>
            {profile.nickname && <p className="font-display italic text-clay-600">“{profile.nickname}”</p>}
            <p className="mt-2 rounded-full bg-tile-strong px-3 py-1 text-sm font-semibold text-forest-600">{formatAge(ageParts(profile.birthDate))}</p>
          </Card>
          <Card>
            <dl className="divide-y divide-line">
              <Row label="Jenis kelamin" value={profile.sex === 'female' ? 'Perempuan' : 'Laki-laki'} />
              <Row label="Tanggal lahir" value={formatDateLong(profile.birthDate)} />
              <Row label="Jam lahir" value={profile.birthTime ? profile.birthTime.replace(':', '.') : undefined} />
              <Row label="Berat lahir" value={profile.birthWeightKg !== undefined ? `${fmtNum(profile.birthWeightKg)} kg` : undefined} />
              <Row label="Panjang lahir" value={profile.birthLengthCm !== undefined ? `${fmtNum(profile.birthLengthCm, 1)} cm` : undefined} />
              <Row label="Lingkar kepala lahir" value={profile.birthHeadCm !== undefined ? `${fmtNum(profile.birthHeadCm, 1)} cm` : undefined} />
              <Row label="Golongan darah" value={profile.bloodType} />
            </dl>
          </Card>
          {profile.notes && (
            <Card>
              <h3 className="eyebrow mb-1.5">Catatan</h3>
              <p className="whitespace-pre-wrap text-sm text-ink/80">{profile.notes}</p>
            </Card>
          )}
        </div>
      )}
      {editing && <ProfileForm profile={profile ?? null} onClose={() => setEditing(false)} />}
    </>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className={`text-right font-semibold ${value ? '' : 'font-normal text-muted/70 italic'}`}>{value ?? 'Belum diisi'}</dd>
    </div>
  );
}
