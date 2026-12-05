import { useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Hourglass, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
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
import { useProfile } from '../../hooks/useProfile';
import { formatAgeShort, formatDate } from '../../lib/dates';
import { MILESTONE_CATEGORIES, milestoneCategoryLabel } from '../../lib/constants';
import type { Milestone, MilestoneCategory } from '../../types';
import { MilestoneForm } from './MilestoneForm';

export default function MilestonesPage() {
  const items = useLiveQuery(() => db.milestones.toArray(), []);
  const profile = useProfile();
  const toast = useToast();
  const [cat, setCat] = useState<MilestoneCategory | ''>('');
  const [editing, setEditing] = useState<Milestone | null | 'new'>(null);
  const [del, setDel] = useState<Milestone | null>(null);

  const list = useMemo(
    () =>
      (items ?? [])
        .filter((m) => !cat || m.category === cat)
        .sort((a, b) => {
          if (!a.achievedDate !== !b.achievedDate) return a.achievedDate ? 1 : -1;
          return (b.achievedDate ?? b.createdAt).localeCompare(a.achievedDate ?? a.createdAt);
        }),
    [items, cat],
  );

  if (!items) return <Spinner />;

  return (
    <>
      <PageHeader
        title="Milestone"
        back
        action={
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Catat
          </Button>
        }
      />
      <div className="space-y-4">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <Chip active={!cat} onClick={() => setCat('')}>
            Semua ({items.length})
          </Chip>
          {MILESTONE_CATEGORIES.map((c) => (
            <Chip key={c.value} active={cat === c.value} onClick={() => setCat(c.value)}>
              {c.label} ({items.filter((m) => m.category === c.value).length})
            </Chip>
          ))}
        </div>
        {list.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Sparkles />}
              title={items.length ? 'Belum ada milestone di kategori ini' : 'Belum ada milestone'}
              description="Catat momen perkembangan si kecil beserta tanggal, catatan, dan foto/video."
              action={<Button onClick={() => setEditing('new')}>Catat milestone</Button>}
            />
          </Card>
        ) : (
          <ul className="space-y-3">
            {list.map((m) => (
              <li key={m.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Badge className="bg-beige-100 text-beige-600">{milestoneCategoryLabel(m.category)}</Badge>
                    <p className="mt-1 font-bold">{m.title}</p>
                    {m.achievedDate ? (
                      <p className="text-sm text-muted">
                        {formatDate(m.achievedDate, 'd MMMM yyyy')}
                        {profile && ` · usia ${formatAgeShort(profile.birthDate, m.achievedDate)}`}
                      </p>
                    ) : (
                      <p className="flex items-center gap-1 text-sm text-beige-600">
                        <Hourglass size={14} /> Sedang diamati
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0">
                    <IconButton label="Edit" onClick={() => setEditing(m)}>
                      <Pencil size={17} />
                    </IconButton>
                    <IconButton label="Hapus" onClick={() => setDel(m)}>
                      <Trash2 size={17} />
                    </IconButton>
                  </div>
                </div>
                {m.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/80">{m.notes}</p>}
                {m.mediaIds.length > 0 && (
                  <div className="mt-2">
                    <MediaStrip ids={m.mediaIds} size="h-20 w-20" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <Disclaimer>
          Setiap anak berkembang dengan kecepatan berbeda. Catatan milestone bukan alat untuk menilai atau mendiagnosis
          keterlambatan perkembangan. Diskusikan kekhawatiran Anda dengan dokter anak atau tenaga kesehatan.
        </Disclaimer>
      </div>
      {editing && <MilestoneForm item={editing === 'new' ? null : editing} category={cat || undefined} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!del}
        title="Hapus milestone?"
        message={del ? `"${del.title}" beserta foto/videonya akan dihapus permanen.` : ''}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteRecord(db.milestones, del.id);
          setDel(null);
          toast('Milestone dihapus');
        }}
      />
    </>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${active ? 'bg-ink text-white' : 'bg-beige-100 text-ink/70'}`}
    >
      {children}
    </button>
  );
}
