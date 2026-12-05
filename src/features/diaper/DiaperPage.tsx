import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Baby, CalendarDays, Clock, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { EmptyState } from '../../components/ui/EmptyState';
import { Segmented } from '../../components/ui/Segmented';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/Toast';
import { db, describeDbError } from '../../db';
import { useNow } from '../../hooks/useNow';
import { useTheme } from '../../hooks/useTheme';
import { formatDate, toISODate } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import { urineLabel } from '../../lib/constants';
import type { DiaperChange } from '../../types';
import { averageGapMs, countToday, dailyCounts, DAY, fmtClock, fmtGap, gapsById, groupByDay, urineDistribution, weeklyCounts } from './logic';
import { deleteDiaper } from './repo';
import { DiaperForm, type DiaperFormMode } from './DiaperForm';
import { DiaperStatusCard } from './DiaperStatusCard';
import { URINE_BAR, URINE_TONE, UrineIcon } from './visuals';

type Tab = 'riwayat' | 'statistik';

export default function DiaperPage() {
  const list = useLiveQuery(() => db.diapers.toArray(), []);
  const tick = useNow(30_000);
  // Ambil ulang "sekarang" juga saat data berubah, agar catatan yang baru disimpan langsung terhitung.
  const now = useMemo(() => Date.now(), [tick, list]);
  const [tab, setTab] = useState<Tab>('riwayat');
  const [form, setForm] = useState<DiaperFormMode | null>(null);

  if (list === undefined) return <Spinner />;

  return (
    <>
      <PageHeader
        title="Jurnal Popok"
        subtitle={`${list.length} pergantian tercatat`}
        back
        action={
          <Button size="sm" variant="secondary" icon={<Plus size={16} />} onClick={() => setForm({ kind: 'manual' })}>
            Manual
          </Button>
        }
      />
      <div className="space-y-4">
        {/* Timestamp diambil TEPAT saat tombol ditekan; catatan baru tersimpan setelah tingkat pipis dipilih. */}
        <DiaperStatusCard list={list} now={now} onChangeNow={() => setForm({ kind: 'now', at: Date.now() })} />
        <Segmented<Tab>
          ariaLabel="Bagian jurnal popok"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'riwayat', label: 'Riwayat' },
            { value: 'statistik', label: 'Statistik' },
          ]}
        />
        {tab === 'riwayat' && <History list={list} onEdit={(item) => setForm({ kind: 'edit', item })} />}
        {tab === 'statistik' && <Stats list={list} now={now} />}
        <Disclaimer>
          Jurnal ini hanya mencatat pergantian popok dan perkiraan jumlah pipis, bukan alat diagnosis. Catatan BAB tetap dicatat terpisah di Jurnal BAB.
          Hubungi tenaga kesehatan bila Anda khawatir.
        </Disclaimer>
      </div>
      {form && <DiaperForm mode={form} list={list} onClose={() => setForm(null)} />}
    </>
  );
}

/* ───────────── Riwayat ───────────── */

function History({ list, onEdit }: { list: DiaperChange[]; onEdit: (r: DiaperChange) => void }) {
  const toast = useToast();
  const [del, setDel] = useState<DiaperChange | null>(null);
  const groups = useMemo(() => groupByDay(list), [list]);
  const gaps = useMemo(() => gapsById(list), [list]);

  if (!list.length)
    return (
      <Card>
        <EmptyState
          icon={<Baby />}
          title="Belum ada pergantian popok"
          description='Tekan "Ganti Popok Sekarang" setiap kali popok diganti, lalu pilih tingkat pipisnya.'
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
          <ul className="card divide-y divide-line overflow-hidden">
            {items.map((r) => {
              const gap = gaps.get(r.id);
              return (
                <li key={r.id} className="flex items-start gap-3 px-4 py-3" data-testid="diaper-item">
                  <span className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${URINE_TONE[r.urine]}`}>
                    <UrineIcon level={r.urine} size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-display text-lg font-semibold">{fmtClock(r.changedAt)}</span>
                      <span className="text-sm font-semibold">Pipis {urineLabel(r.urine).toLowerCase()}</span>
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted">
                      <Clock size={12} />
                      {gap === null || gap === undefined ? 'Catatan pertama' : gap === 0 ? 'Waktu sama dengan catatan sebelumnya' : `${fmtGap(gap)} sejak pergantian sebelumnya`}
                    </p>
                    {r.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-ink/80">{r.notes}</p>}
                  </div>
                  <div className="flex shrink-0">
                    <IconButton label="Edit" onClick={() => onEdit(r)}>
                      <Pencil size={17} />
                    </IconButton>
                    <IconButton label="Hapus" onClick={() => setDel(r)}>
                      <Trash2 size={17} />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <ConfirmDialog
        open={!!del}
        title="Hapus catatan popok?"
        message={del ? `Pergantian ${formatDate(toISODate(new Date(del.changedAt)), 'd MMM yyyy')} pukul ${fmtClock(del.changedAt)} akan dihapus permanen dari perangkat ini.` : ''}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          try {
            await deleteDiaper(del.id);
            toast('Catatan popok dihapus');
          } catch (e) {
            toast(describeDbError(e), 'error');
          }
          setDel(null);
        }}
      />
    </>
  );
}

/* ───────────── Statistik ───────────── */

const BAR = { light: { bar: '#3f6f69', grid: '#e8d6be', tick: '#4e5f58' }, dark: { bar: '#8db3ac', grid: '#244743', tick: '#a9bab3' } } as const;
type Range = '7' | '30' | 'semua';

function Stats({ list, now }: { list: DiaperChange[]; now: number }) {
  const [span, setSpan] = useState<'harian' | 'mingguan'>('harian');
  const [range, setRange] = useState<Range>('7');
  const C = BAR[useTheme().resolved];
  const daily = useMemo(() => dailyCounts(list, now, 14), [list, now]);
  const weekly = useMemo(() => weeklyCounts(list, now, 8), [list, now]);
  const from = range === 'semua' ? -Infinity : now - Number(range) * DAY;
  const inRange = useMemo(() => list.filter((r) => Date.parse(r.changedAt) >= from && Date.parse(r.changedAt) <= now), [list, from, now]);
  const dist = useMemo(() => urineDistribution(inRange), [inRange]);
  const avg = useMemo(() => averageGapMs(list, from, now), [list, from, now]);
  const avg24 = useMemo(() => averageGapMs(list, now - DAY, now), [list, now]);
  const last7 = daily.slice(-7).reduce((s, d) => s + d.count, 0);

  if (!list.length)
    return (
      <Card>
        <EmptyState compact icon={<BarChart3 />} title="Statistik muncul setelah ada catatan pergantian popok" />
      </Card>
    );

  const rangeLabel = range === 'semua' ? 'semua catatan' : `${range} hari terakhir`;

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Hari ini" value={`${countToday(list, now)}×`} />
        <Tile label="7 hari" value={`${last7}×`} />
        <Tile label="Rata-rata/hari" value={fmtNum(last7 / 7, 1)} />
      </div>

      <Card>
        <CardHeader title="Jumlah pergantian" icon={<BarChart3 size={18} />} />
        <Segmented ariaLabel="Rentang grafik" value={span} onChange={setSpan} options={[{ value: 'harian', label: 'Per hari' }, { value: 'mingguan', label: 'Per minggu' }]} />
        <p className="mb-2 mt-2 text-xs text-muted">
          {span === 'harian' ? 'Jumlah pergantian per hari (tanggal di perangkat ini), 14 hari terakhir.' : 'Jumlah pergantian per minggu (Senin–Minggu), 8 minggu terakhir.'}
        </p>
        <div role="img" aria-label={`Grafik jumlah pergantian popok ${span === 'harian' ? 'per hari, 14 hari terakhir' : 'per minggu, 8 minggu terakhir'}`}>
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
                      <p>
                        {d.count}× ganti popok{d.perDay !== undefined ? ` · rata-rata ${fmtNum(d.perDay, 1)}/hari` : ''}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="count" name="Pergantian" fill={C.bar} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="sr-only">
          {(span === 'harian' ? daily : weekly).map((d) => (
            <li key={d.key}>
              {d.label}: {d.count} pergantian
            </li>
          ))}
        </ul>
      </Card>

      <Segmented<Range>
        ariaLabel="Rentang statistik"
        value={range}
        onChange={setRange}
        options={[
          { value: '7', label: '7 hari' },
          { value: '30', label: '30 hari' },
          { value: 'semua', label: 'Semua' },
        ]}
      />

      <Card>
        <CardHeader title="Jeda antarpergantian" icon={<Timer size={18} />} />
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-tile px-3 py-3 text-center">
            <p className="font-display text-2xl font-semibold" data-testid="avg-gap">{fmtGap(avg.avg)}</p>
            <p className="text-[11px] font-semibold text-muted">Rata-rata · {rangeLabel}</p>
          </div>
          <div className="rounded-2xl bg-tile px-3 py-3 text-center">
            <p className="font-display text-2xl font-semibold">{fmtGap(avg24.avg)}</p>
            <p className="text-[11px] font-semibold text-muted">Rata-rata · 24 jam terakhir</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          Dihitung dari {avg.count} jeda. Jeda lebih dari 24 jam (mis. lupa mencatat) dan catatan dengan waktu sama tidak ikut dihitung.
        </p>
      </Card>

      <Card>
        <CardHeader title="Tingkat pipis" icon={<Baby size={18} />} />
        <p className="mb-3 text-xs text-muted">
          {inRange.length} pergantian · {rangeLabel}
        </p>
        <ul className="space-y-2.5" data-testid="urine-distribution">
          {dist.map((d) => (
            <li key={d.level}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className="text-sand-600">
                    <UrineIcon level={d.level} size={16} />
                  </span>
                  {d.label}
                </span>
                <span className="font-semibold tabular-nums">
                  {d.count}× <span className="font-normal text-muted">({fmtNum(d.percent, 1)}%)</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-tile" aria-hidden>
                <div className={`h-full rounded-full ${URINE_BAR[d.level]}`} style={{ width: `${d.percent}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Riwayat mingguan" icon={<CalendarDays size={18} />} />
        <ul className="divide-y divide-line text-sm">
          {[...weekly].reverse().map((w) => (
            <li key={w.key} className="flex items-center justify-between py-2">
              <span>Minggu {w.label}</span>
              <span className="tabular-nums">
                <strong>{w.count}×</strong> <span className="text-muted">· {fmtNum(w.perDay, 1)}/hari</span>
              </span>
            </li>
          ))}
        </ul>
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
