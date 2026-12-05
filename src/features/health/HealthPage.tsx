import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pill, Plus, Pencil, Stethoscope, Thermometer, Trash2, HeartPulse, ChevronRight, Droplets } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { useToast } from '../../components/ui/Toast';
import { MediaStrip } from '../../components/media/MediaGallery';
import { db } from '../../db';
import { deleteRecord } from '../../db/repo';
import { formatDate, formatMonthYear } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import type { HealthEntry } from '../../types';
import { HealthForm } from './HealthForm';

export default function HealthPage() {
  const items = useLiveQuery(() => db.health.toArray(), []);
  const toast = useToast();
  const [editing, setEditing] = useState<HealthEntry | null | 'new'>(null);
  const [del, setDel] = useState<HealthEntry | null>(null);
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (items ?? [])
      .filter((h) => !term || [h.symptoms, h.consultation, h.provider, h.notes, ...h.medications.map((m) => m.name)].some((t) => t?.toLowerCase().includes(term)))
      .sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')));
    const map = new Map<string, HealthEntry[]>();
    for (const h of list) {
      const k = h.date.slice(0, 7);
      map.set(k, [...(map.get(k) ?? []), h]);
    }
    return [...map.entries()];
  }, [items, q]);

  if (!items) return <Spinner />;

  return (
    <>
      <PageHeader
        title="Kesehatan"
        subtitle={`${items.length} catatan`}
        action={
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Catat
          </Button>
        }
      />
      <div className="space-y-4">
        <Link to="/bab" className="card group flex items-center gap-3 p-3.5 transition-colors hover:border-gold-300">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-clay-100 text-clay-600">
            <Droplets size={20} />
          </span>
          <span className="flex-1">
            <span className="block font-display text-[16px] font-semibold">Jurnal BAB</span>
            <span className="block text-xs text-muted">Warna, tekstur, frekuensi & kaitan dengan MPASI</span>
          </span>
          <ChevronRight size={18} className="text-clay-500" />
        </Link>
        {items.length > 0 && (
          <input className="input" type="search" placeholder="Cari gejala, obat, dokter…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari catatan kesehatan" />
        )}
        {items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<HeartPulse />}
              title="Belum ada catatan kesehatan"
              description="Catat keluhan, suhu, obat, dan hasil konsultasi agar riwayat kesehatan mudah ditelusuri."
              action={<Button onClick={() => setEditing('new')}>Buat catatan</Button>}
            />
          </Card>
        ) : groups.length === 0 ? (
          <Card>
            <EmptyState compact title="Tidak ada catatan yang cocok" />
          </Card>
        ) : (
          groups.map(([month, list]) => (
            <section key={month}>
              <h2 className="eyebrow mb-2.5 capitalize">{formatMonthYear(`${month}-01`)}</h2>
              <ol className="relative space-y-3 border-l-2 border-dashed border-sand-300 pl-4">
                {list.map((h) => (
                  <li key={h.id} className="relative">
                    <span className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-paper bg-clay-400 ring-2 ring-clay-100" />
                    <article className="card p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-muted">
                            {formatDate(h.date, 'EEEE, d MMM yyyy')}
                            {h.time && ` · ${h.time.replace(':', '.')}`}
                          </p>
                          <p className="whitespace-pre-wrap font-display text-[17px] font-semibold leading-snug">{h.symptoms}</p>
                        </div>
                        <div className="flex shrink-0">
                          <IconButton label="Edit" onClick={() => setEditing(h)}>
                            <Pencil size={17} />
                          </IconButton>
                          <IconButton label="Hapus" onClick={() => setDel(h)}>
                            <Trash2 size={17} />
                          </IconButton>
                        </div>
                      </div>
                      <div className="mt-2 space-y-1.5 text-sm">
                        {h.temperatureC !== undefined && (
                          <p className="flex items-center gap-1.5">
                            <Thermometer size={15} className="text-clay-500" /> Suhu {fmtNum(h.temperatureC, 1)} °C
                          </p>
                        )}
                        {h.medications.map((m, i) => (
                          <p key={i} className="flex items-start gap-1.5">
                            <Pill size={15} className="mt-0.5 text-forest-500" />
                            <span>
                              <strong>{m.name}</strong>
                              {m.dose && ` — ${m.dose}`}
                              {m.time && ` (${m.time.replace(':', '.')})`}
                            </span>
                          </p>
                        ))}
                        {(h.consultation || h.provider) && (
                          <div className="flex items-start gap-1.5 rounded-2xl bg-forest-50 px-3 py-2">
                            <Stethoscope size={15} className="mt-0.5 shrink-0 text-forest-600" />
                            <div>
                              {h.provider && <p className="text-xs font-bold text-forest-700">{h.provider}</p>}
                              {h.consultation && <p className="whitespace-pre-wrap">{h.consultation}</p>}
                            </div>
                          </div>
                        )}
                        {h.notes && <p className="whitespace-pre-wrap text-ink/80">{h.notes}</p>}
                        <MediaStrip ids={h.mediaIds} />
                      </div>
                    </article>
                  </li>
                ))}
              </ol>
            </section>
          ))
        )}
        <Disclaimer>
          Jurnal ini hanya untuk pencatatan dan tidak memberikan diagnosis atau saran pengobatan. Untuk kondisi darurat atau
          kekhawatiran kesehatan, segera hubungi tenaga kesehatan.
        </Disclaimer>
      </div>
      {editing && <HealthForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!del}
        title="Hapus catatan kesehatan?"
        message="Catatan beserta foto dokumen medisnya akan dihapus permanen."
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteRecord(db.health, del.id);
          setDel(null);
          toast('Catatan dihapus');
        }}
      />
    </>
  );
}
