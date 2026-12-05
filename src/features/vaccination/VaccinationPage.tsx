import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, CheckCircle2, MapPin, Pencil, Plus, Syringe, Trash2, UserRound } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { useToast } from '../../components/ui/Toast';
import { MediaStrip } from '../../components/media/MediaGallery';
import { db } from '../../db';
import { deleteRecord } from '../../db/repo';
import { formatDate } from '../../lib/dates';
import { VACCINE_STATUSES } from '../../lib/constants';
import type { VaccineRecord, VaccineStatus } from '../../types';
import { VaccineForm } from './VaccineForm';
import { effectiveStatus } from './logic';

export default function VaccinationPage() {
  const items = useLiveQuery(() => db.vaccines.toArray(), []);
  const toast = useToast();
  const [filter, setFilter] = useState<VaccineStatus | ''>('');
  const [editing, setEditing] = useState<VaccineRecord | null | 'new'>(null);
  const [del, setDel] = useState<VaccineRecord | null>(null);

  const list = useMemo(() => {
    const withStatus = (items ?? []).map((v) => ({ v, s: effectiveStatus(v) }));
    const order: Record<VaccineStatus, number> = { terlewat: 0, terjadwal: 1, belum: 2, sudah: 3 };
    return withStatus
      .filter((x) => !filter || x.s === filter)
      .sort((a, b) => order[a.s] - order[b.s] || (a.v.scheduledDate ?? a.v.givenDate ?? '9').localeCompare(b.v.scheduledDate ?? b.v.givenDate ?? '9'));
  }, [items, filter]);

  if (!items) return <Spinner />;
  const counts = VACCINE_STATUSES.map((s) => ({ ...s, n: items.filter((v) => effectiveStatus(v) === s.value).length }));

  return (
    <>
      <PageHeader
        title="Vaksinasi"
        back
        action={
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Tambah
          </Button>
        }
      />
      <div className="space-y-4">
        {items.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button type="button" aria-pressed={!filter} onClick={() => setFilter('')} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${!filter ? 'bg-ink text-white' : 'bg-beige-100 text-ink/70'}`}>
              Semua ({items.length})
            </button>
            {counts.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-pressed={filter === c.value}
                onClick={() => setFilter(c.value)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${filter === c.value ? 'bg-ink text-white' : 'bg-beige-100 text-ink/70'}`}
              >
                {c.label} ({c.n})
              </button>
            ))}
          </div>
        )}
        {items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Syringe />}
              title="Belum ada data vaksinasi"
              description="Tambahkan jadwal dan riwayat vaksinasi sesuai arahan dokter/posyandu. Jadwal setiap anak bisa berbeda."
              action={<Button onClick={() => setEditing('new')}>Tambah vaksinasi</Button>}
            />
          </Card>
        ) : list.length === 0 ? (
          <Card>
            <EmptyState compact title="Tidak ada vaksinasi dengan status ini" />
          </Card>
        ) : (
          <ul className="space-y-3">
            {list.map(({ v, s }) => {
              const meta = VACCINE_STATUSES.find((x) => x.value === s)!;
              return (
                <li key={v.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold">{v.name}</p>
                        <Badge className={meta.color}>
                          {s === 'sudah' && <CheckCircle2 size={12} />}
                          {meta.label}
                        </Badge>
                      </div>
                      {v.dose && <p className="text-sm text-muted">{v.dose}</p>}
                    </div>
                    <div className="flex shrink-0">
                      <IconButton label="Edit" onClick={() => setEditing(v)}>
                        <Pencil size={17} />
                      </IconButton>
                      <IconButton label="Hapus" onClick={() => setDel(v)}>
                        <Trash2 size={17} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1 text-sm">
                    {v.givenDate && <p>Diberikan: <strong>{formatDate(v.givenDate, 'd MMMM yyyy')}</strong></p>}
                    {v.scheduledDate && s !== 'sudah' && (
                      <p className="flex items-center gap-1.5">
                        <CalendarClock size={15} className="text-beige-600" /> Jadwal: <strong>{formatDate(v.scheduledDate, 'EEEE, d MMMM yyyy')}</strong>
                      </p>
                    )}
                    {s === 'terlewat' && v.status === 'terjadwal' && (
                      <p className="text-xs text-rose-600">Tanggal jadwal sudah lewat. Perbarui status atau jadwalkan ulang sesuai arahan tenaga kesehatan.</p>
                    )}
                    {v.place && (
                      <p className="flex items-center gap-1.5 text-ink/80">
                        <MapPin size={15} /> {v.place}
                      </p>
                    )}
                    {v.provider && (
                      <p className="flex items-center gap-1.5 text-ink/80">
                        <UserRound size={15} /> {v.provider}
                      </p>
                    )}
                    {v.reaction && <p className="rounded-xl bg-rose-50 px-3 py-2 text-rose-600">Reaksi: {v.reaction}</p>}
                    {v.nextDoseDate && <p>Dosis berikutnya: <strong>{formatDate(v.nextDoseDate, 'd MMMM yyyy')}</strong></p>}
                    {v.notes && <p className="whitespace-pre-wrap text-ink/80">{v.notes}</p>}
                    <MediaStrip ids={v.mediaIds} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Disclaimer>
          Jadwal vaksinasi diisi sendiri sesuai arahan dokter, bidan, atau posyandu. Aplikasi tidak menentukan jadwal. Status
          “Terlewat” ditampilkan otomatis bila tanggal jadwal sudah lewat namun status belum diperbarui.
        </Disclaimer>
      </div>
      {editing && <VaccineForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!del}
        title="Hapus data vaksinasi?"
        message={del ? `Data "${del.name}" beserta foto buktinya akan dihapus permanen.` : ''}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteRecord(db.vaccines, del.id);
          setDel(null);
          toast('Data vaksinasi dihapus');
        }}
      />
    </>
  );
}
