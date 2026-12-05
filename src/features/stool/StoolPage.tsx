import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, BarChart3, Clock, Droplets, Pencil, Plus, Soup, Trash2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { EmptyState } from '../../components/ui/EmptyState';
import { Segmented } from '../../components/ui/Segmented';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { MediaStrip } from '../../components/media/MediaGallery';
import { db } from '../../db';
import { deleteRecord } from '../../db/repo';
import { useTheme } from '../../hooks/useTheme';
import { formatDate, formatMonthYear, todayISO } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import { stoolColorInfo, stoolTextureLabel, stoolVolumeLabel } from '../../lib/constants';
import type { StoolRecord } from '../../types';
import { CONCERN_ADVICE, concernReasons, dailyFrequency, foodObservations, sortStools, weeklyFrequency } from './logic';
import { StoolForm } from './StoolForm';
import { ColorSwatch, TextureIcon } from './visuals';

type Tab = 'riwayat' | 'statistik' | 'mpasi';

export default function StoolPage() {
  const stools = useLiveQuery(() => db.stools.toArray(), []);
  const [tab, setTab] = useState<Tab>('riwayat');
  const [editing, setEditing] = useState<StoolRecord | 'new' | null>(null);

  if (stools === undefined) return <Spinner />;
  const sorted = sortStools(stools);

  return (
    <>
      <PageHeader
        title="Jurnal BAB"
        subtitle={`${stools.length} catatan`}
        back
        action={
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Catat
          </Button>
        }
      />
      <div className="space-y-4">
        <Segmented<Tab>
          ariaLabel="Bagian jurnal BAB"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'riwayat', label: 'Riwayat' },
            { value: 'statistik', label: 'Statistik' },
            { value: 'mpasi', label: 'MPASI' },
          ]}
        />
        {tab === 'riwayat' && <Timeline list={sorted} onEdit={setEditing} onAdd={() => setEditing('new')} />}
        {tab === 'statistik' && <Stats list={sorted} />}
        {tab === 'mpasi' && <FoodLink stools={stools} />}
        <Disclaimer>
          Jurnal ini membantu mengamati pola BAB, bukan alat diagnosis. Hubungi tenaga kesehatan bila menemukan tinja putih/abu-abu pucat,
          tinja berdarah, tinja hitam seperti aspal, atau bila Anda khawatir.
        </Disclaimer>
      </div>
      {editing && <StoolForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/* ───────────── Riwayat ───────────── */

function Timeline({ list, onEdit, onAdd }: { list: StoolRecord[]; onEdit: (r: StoolRecord) => void; onAdd: () => void }) {
  const toast = useToast();
  const [del, setDel] = useState<StoolRecord | null>(null);
  const groups = useMemo(() => {
    const m = new Map<string, StoolRecord[]>();
    for (const r of list) m.set(r.date, [...(m.get(r.date) ?? []), r]);
    return [...m.entries()];
  }, [list]);

  if (!list.length)
    return (
      <Card>
        <EmptyState
          icon={<Droplets />}
          title="Belum ada catatan BAB"
          description="Catat warna, tekstur, dan pengamatan lain untuk melihat pola dari waktu ke waktu."
          action={<Button onClick={onAdd}>Catat BAB pertama</Button>}
        />
      </Card>
    );

  return (
    <>
      {groups.map(([date, items]) => (
        <section key={date}>
          <h2 className="eyebrow mb-2.5">
            {formatDate(date, 'EEEE, d MMMM yyyy')} · {items.length}×
          </h2>
          <ol className="relative space-y-3 border-l-2 border-dashed border-sand-300 pl-4">
            {items.map((r) => {
              const info = stoolColorInfo(r.color);
              const concerns = concernReasons(r);
              return (
                <li key={r.id} className="relative">
                  <span className="absolute -left-[25px] top-4 rounded-full border-2 border-paper">
                    <ColorSwatch color={r.color} size={14} />
                  </span>
                  <article className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-tile text-sand-600">
                          <TextureIcon texture={r.texture} size={32} />
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 text-xs font-semibold text-muted">
                            <Clock size={12} /> {r.time ? r.time.replace(':', '.') : 'Jam tidak dicatat'}
                          </p>
                          <p className="font-display text-[17px] font-semibold leading-snug">
                            {r.color === 'lainnya' && r.colorNote ? r.colorNote : info.label} · {r.texture === 'lainnya' && r.textureNote ? r.textureNote : stoolTextureLabel(r.texture)}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0">
                        <IconButton label="Edit" onClick={() => onEdit(r)}>
                          <Pencil size={17} />
                        </IconButton>
                        <IconButton label="Hapus" onClick={() => setDel(r)}>
                          <Trash2 size={17} />
                        </IconButton>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.volume && <Badge>Volume {stoolVolumeLabel(r.volume)?.toLowerCase()}</Badge>}
                      <Badge className={r.hasMucus ? 'bg-gold-100 text-gold-700' : undefined}>{r.hasMucus ? 'Ada lendir' : 'Tanpa lendir'}</Badge>
                      <Badge className={r.hasBlood ? 'bg-danger-soft text-on-danger-soft' : undefined}>{r.hasBlood ? 'Ada darah' : 'Tanpa darah'}</Badge>
                      {r.unusualOdor && <Badge className="bg-clay-50 text-clay-700">Bau tidak biasa</Badge>}
                      {r.straining && <Badge className="bg-clay-50 text-clay-700">Mengejan</Badge>}
                      {r.difficulty && <Badge className="bg-clay-50 text-clay-700">Kesulitan BAB</Badge>}
                    </div>
                    {concerns.length > 0 && (
                      <p className="mt-2 flex gap-1.5 rounded-2xl bg-danger-soft px-3 py-2 text-xs text-on-danger-soft">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                        <span>
                          <strong>{concerns.join(' · ')}.</strong> {CONCERN_ADVICE}
                        </span>
                      </p>
                    )}
                    {r.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/80">{r.notes}</p>}
                    {r.mediaIds.length > 0 && (
                      <div className="mt-2">
                        <MediaStrip ids={r.mediaIds} />
                      </div>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <ConfirmDialog
        open={!!del}
        title="Hapus catatan BAB?"
        message="Catatan beserta fotonya akan dihapus permanen dari perangkat ini."
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteRecord(db.stools, del.id);
          setDel(null);
          toast('Catatan BAB dihapus');
        }}
      />
    </>
  );
}

/* ───────────── Statistik ───────────── */

const BAR = { light: { bar: '#3f6f69', grid: '#e8d6be', tick: '#4e5f58' }, dark: { bar: '#8db3ac', grid: '#244743', tick: '#a9bab3' } } as const;

function Stats({ list }: { list: StoolRecord[] }) {
  const [span, setSpan] = useState<'harian' | 'mingguan'>('harian');
  const C = BAR[useTheme().resolved];
  const today = todayISO();
  const daily = useMemo(() => dailyFrequency(list, today, 14), [list, today]);
  const weekly = useMemo(() => weeklyFrequency(list, today, 8), [list, today]);
  const last7 = daily.slice(-7).reduce((s, d) => s + d.count, 0);
  const recent = list.slice(0, 30).reverse();
  const flagged = list.filter((r) => r.hasMucus || r.hasBlood);
  const symptomNotes = list.filter((r) => r.notes || r.straining || r.difficulty || r.unusualOdor).slice(0, 10);

  if (!list.length)
    return (
      <Card>
        <EmptyState compact icon={<BarChart3 />} title="Statistik muncul setelah ada catatan BAB" />
      </Card>
    );

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Hari ini" value={String(daily[daily.length - 1].count)} />
        <Tile label="7 hari" value={String(last7)} />
        <Tile label="Rata-rata/hari" value={fmtNum(last7 / 7, 1)} />
      </div>

      <Card>
        <CardHeader title="Frekuensi BAB" icon={<BarChart3 size={18} />} />
        <Segmented ariaLabel="Rentang" value={span} onChange={setSpan} options={[{ value: 'harian', label: 'Per hari' }, { value: 'mingguan', label: 'Per minggu' }]} />
        <p className="mb-2 mt-2 text-xs text-muted">{span === 'harian' ? 'Jumlah BAB per hari, 14 hari terakhir.' : 'Jumlah BAB per minggu (Senin–Minggu), 8 minggu terakhir.'}</p>
        <div role="img" aria-label="Grafik frekuensi BAB">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={span === 'harian' ? daily : weekly} margin={{ top: 8, right: 4, bottom: 0, left: -22 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: C.tick }} stroke={C.grid} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: C.tick }} stroke={C.grid} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: C.grid, opacity: 0.4 }}
                content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as { label: string; count: number; perDay?: number } | undefined;
                  if (!active || !d) return null;
                  return (
                    <div className="rounded-2xl border border-sand-200 bg-paper px-3 py-2 text-xs shadow-lg">
                      <p className="font-bold text-clay-600">{d.label}</p>
                      <p>{d.count}× BAB{d.perDay !== undefined ? ` · rata-rata ${fmtNum(d.perDay, 1)}/hari` : ''}</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="count" name="BAB" fill={C.bar} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardHeader title="Perubahan warna & tekstur" icon={<Droplets size={18} />} />
        <p className="mb-2 text-xs text-muted">30 catatan terakhir, dari kiri (lama) ke kanan (terbaru).</p>
        <div className="flex flex-wrap gap-1.5" aria-label="Urutan warna">
          {recent.map((r) => (
            <span key={r.id} title={`${formatDate(r.date)} · ${stoolColorInfo(r.color).label}`}>
              <ColorSwatch color={r.color} size={20} />
            </span>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1 text-sand-600" aria-label="Urutan tekstur">
          {recent.map((r) => (
            <span key={r.id} title={`${formatDate(r.date)} · ${stoolTextureLabel(r.texture)}`} className="rounded-lg bg-tile p-0.5">
              <TextureIcon texture={r.texture} size={22} />
            </span>
          ))}
        </div>
        <ul className="sr-only">
          {recent.map((r) => (
            <li key={r.id}>
              {formatDate(r.date)}: {stoolColorInfo(r.color).label}, {stoolTextureLabel(r.texture)}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Riwayat lendir & darah" icon={<AlertTriangle size={18} />} />
        {!flagged.length ? (
          <p className="text-sm text-muted">Tidak ada catatan lendir atau darah.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {flagged.slice(0, 15).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-2xl bg-tile px-3 py-2">
                <span>
                  {formatDate(r.date)}
                  {r.time ? ` · ${r.time.replace(':', '.')}` : ''}
                </span>
                <span className="flex gap-1">
                  {r.hasMucus && <Badge className="bg-gold-100 text-gold-700">Lendir</Badge>}
                  {r.hasBlood && <Badge className="bg-danger-soft text-on-danger-soft">Darah</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Catatan gejala" />
        {!symptomNotes.length ? (
          <p className="text-sm text-muted">Belum ada catatan gejala.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {symptomNotes.map((r) => (
              <li key={r.id} className="rounded-2xl border-l-4 border-clay-400 bg-tile px-3 py-2">
                <p className="text-xs text-muted">{formatDate(r.date)}</p>
                <p>
                  {[r.straining && 'Mengejan', r.difficulty && 'Tampak kesulitan BAB', r.unusualOdor && 'Bau tidak biasa'].filter(Boolean).join(' · ')}
                  {r.notes && <span className="block text-ink/80">{r.notes}</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-3 py-3 text-center">
      <p className="font-display text-2xl font-semibold">{value}</p>
      <p className="text-[11px] font-semibold text-muted">{label}</p>
    </div>
  );
}

/* ───────────── Integrasi MPASI ───────────── */

function FoodLink({ stools }: { stools: StoolRecord[] }) {
  const meals = useLiveQuery(() => db.meals.toArray(), []);
  const obs = useMemo(() => (meals ? foodObservations(meals, stools) : []), [meals, stools]);
  if (!meals) return <Spinner />;
  if (!obs.length)
    return (
      <Card>
        <EmptyState
          compact
          icon={<Soup />}
          title="Belum ada bahan MPASI tercatat"
          description="Riwayat BAB di sekitar pengenalan makanan baru akan muncul setelah ada catatan MPASI."
          action={
            <Link to="/mpasi" className="font-semibold text-clay-600">
              Buka MPASI
            </Link>
          }
        />
      </Card>
    );
  return (
    <>
      <p className="rounded-2xl bg-tile p-3 text-xs text-muted">
        Membandingkan catatan BAB 3 hari sebelum dan 3 hari sejak bahan pertama kali diberikan. Ini hanya urutan waktu pengamatan —
        perubahan BAB bisa dipengaruhi banyak hal dan <strong>tidak berarti</strong> makanan tersebut penyebabnya.
      </p>
      {obs.map((o) => (
        <article key={o.food + o.firstDate} className="card p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-display text-[17px] font-semibold">{o.food}</p>
              <p className="text-xs text-muted">Pertama kali {formatDate(o.firstDate, 'd MMMM yyyy')}</p>
            </div>
            {o.reactionDates.length > 0 && <Badge className="bg-danger-soft text-on-danger-soft">Reaksi tercatat {o.reactionDates.length}×</Badge>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <Window title="3 hari sebelum" w={o.before} />
            <Window title="3 hari sesudah" w={o.after} />
          </div>
          {o.changes.length > 0 ? (
            <p className="mt-2 text-xs text-ink/80">
              Teramati: <strong>{o.changes.join(', ')}</strong>.
            </p>
          ) : (
            !o.comparable && <p className="mt-2 text-xs text-muted">Catatan BAB belum cukup untuk dibandingkan.</p>
          )}
        </article>
      ))}
      <p className="text-center text-xs text-muted">
        Riwayat bahan lengkap ada di{' '}
        <Link to="/mpasi" className="font-semibold text-clay-600">
          MPASI → Riwayat bahan
        </Link>{' '}
        ({formatMonthYear(todayISO())}).
      </p>
    </>
  );
}

function Window({ title, w }: { title: string; w: { count: number; perDay: number; colors: string[]; textures: string[]; mucus: number; blood: number } }) {
  return (
    <div className="rounded-2xl bg-tile p-2.5">
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-clay-600">{title}</p>
      {w.count === 0 ? (
        <p className="mt-1 text-muted">Tidak ada catatan</p>
      ) : (
        <>
          <p className="mt-0.5 font-semibold">
            {w.count}× ({fmtNum(w.perDay, 1)}/hari)
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {w.colors.map((c) => (
              <span key={c} title={stoolColorInfo(c).label}>
                <ColorSwatch color={c} size={14} />
              </span>
            ))}
          </div>
          <p className="mt-1 text-muted">{w.textures.map(stoolTextureLabel).join(', ')}</p>
          {(w.mucus > 0 || w.blood > 0) && (
            <p className="mt-0.5 font-semibold text-on-danger-soft">
              {w.mucus > 0 && `Lendir ${w.mucus}× `}
              {w.blood > 0 && `Darah ${w.blood}×`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
