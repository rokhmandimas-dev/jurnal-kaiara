import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Pencil, Plus, Ruler, Trash2 } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Segmented } from '../../components/ui/Segmented';
import { Spinner } from '../../components/ui/Spinner';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SelectField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { db } from '../../db';
import { useProfile } from '../../hooks/useProfile';
import { ageInDays, DAYS_PER_MONTH, formatAgeShort, formatDate } from '../../lib/dates';
import { fmtNum, fmtSigned } from '../../lib/format';
import type { GrowthMeasurement } from '../../types';
import { GrowthChart } from './GrowthChart';
import { GrowthForm } from './GrowthForm';
import { buildPoints, delta, filterByRange, RANGES, zFor, type RangeKey } from './logic';
import { useWhoData } from './useWhoData';
import { INDICATORS, type Indicator } from './who/zscore';
import { WhoSourceNote } from './WhoSourceNote';
import { ZScoreBadge, ZScoreDetail } from './ZScoreBadge';

type Tab = 'grafik' | 'riwayat' | 'banding';

export default function GrowthPage() {
  const profile = useProfile();
  const items = useLiveQuery(() => db.growth.orderBy('date').reverse().toArray(), []);
  const { who, whoError } = useWhoData();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('grafik');
  const [range, setRange] = useState<RangeKey>('all');
  const [indicator, setIndicator] = useState<Indicator>('wfa');
  const [editing, setEditing] = useState<GrowthMeasurement | null | 'new'>(null);
  const [deleting, setDeleting] = useState<GrowthMeasurement | null>(null);

  const filtered = useMemo(() => filterByRange(items ?? [], range), [items, range]);

  if (profile === undefined || items === undefined) return <Spinner />;
  if (!profile) return <EmptyState title="Profil anak belum ada" description="Buat profil terlebih dahulu di menu Lainnya." />;

  return (
    <>
      <PageHeader
        title="Pertumbuhan"
        subtitle={`${items.length} pengukuran tercatat`}
        action={
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Tambah
          </Button>
        }
      />
      <div className="space-y-4">
        <Segmented<Tab>
          ariaLabel="Tampilan pertumbuhan"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'grafik', label: 'Grafik' },
            { value: 'riwayat', label: 'Riwayat' },
            { value: 'banding', label: 'Bandingkan' },
          ]}
        />
        {tab !== 'banding' && (
          <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Rentang waktu">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                aria-pressed={range === r.value}
                onClick={() => setRange(r.value)}
                className={`pill text-[13px] ${range === r.value ? 'pill-on' : 'pill-off'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Ruler />}
              title="Belum ada pengukuran"
              description="Catat berat, panjang, lingkar kepala, atau LILA untuk melihat grafik pertumbuhan dan perbandingannya dengan standar WHO."
              action={<Button onClick={() => setEditing('new')}>Tambah pengukuran pertama</Button>}
            />
          </Card>
        ) : tab === 'grafik' ? (
          <ChartView profile={profile} items={filtered} range={range} indicator={indicator} setIndicator={setIndicator} who={who} whoError={whoError} />
        ) : tab === 'riwayat' ? (
          <HistoryView
            profile={profile}
            items={filtered}
            all={items}
            who={who}
            onEdit={(m) => setEditing(m)}
            onDelete={(m) => setDeleting(m)}
          />
        ) : (
          <CompareView items={items} profileBirth={profile.birthDate} />
        )}
        <WhoSourceNote who={who} error={whoError} />
      </div>

      {editing && <GrowthForm item={editing === 'new' ? null : editing} profile={profile} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        title="Hapus pengukuran?"
        message={deleting ? `Pengukuran tanggal ${formatDate(deleting.date)} akan dihapus permanen.` : ''}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await db.growth.delete(deleting.id);
          setDeleting(null);
          toast('Pengukuran dihapus');
        }}
      />
    </>
  );
}

function ChartView({
  profile,
  items,
  range,
  indicator,
  setIndicator,
  who,
  whoError,
}: {
  profile: NonNullable<ReturnType<typeof useProfile>>;
  items: GrowthMeasurement[];
  range: RangeKey;
  indicator: Indicator;
  setIndicator: (i: Indicator) => void;
  who: ReturnType<typeof useWhoData>['who'];
  whoError: boolean;
}) {
  const points = useMemo(
    () => buildPoints(items, profile, who, indicator, range === 'all'),
    [items, profile, who, indicator, range],
  );
  const ageNowM = ageInDays(profile.birthDate, new Date().toISOString().slice(0, 10)) / DAYS_PER_MONTH;
  const useHeight = indicator === 'wflh' && ageNowM >= 24;

  const xDomain = useMemo<[number, number]>(() => {
    if (indicator === 'wflh') {
      const xs = points.map((p) => p.x);
      if (!xs.length) return [45, 80];
      return [Math.max(useHeight ? 65 : 45, Math.floor(Math.min(...xs) - 3)), Math.min(useHeight ? 120 : 110, Math.ceil(Math.max(...xs) + 3))];
    }
    const xs = points.map((p) => p.x);
    const minX = range === 'all' ? 0 : Math.max(0, Math.floor(Math.min(...xs, ageNowM) - 0.5));
    const maxX = Math.min(60, Math.max(Math.ceil(Math.max(...xs, ageNowM) + 1), minX + 3));
    return [minX, maxX];
  }, [points, indicator, range, ageNowM, useHeight]);

  const last = points[points.length - 1];
  const ind = INDICATORS.find((i) => i.value === indicator)!;

  return (
    <Card>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Indikator">
        {INDICATORS.map((i) => (
          <button
            key={i.value}
            type="button"
            aria-pressed={indicator === i.value}
            onClick={() => setIndicator(i.value)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
              indicator === i.value ? 'bg-primary text-on-primary' : 'bg-tile-strong text-ink/75 hover:bg-cream-200'
            }`}
          >
            {i.short}
          </button>
        ))}
      </div>
      <h2 className="font-display text-lg font-semibold tracking-tight">{ind.label}</h2>
      <p className="mb-2 text-xs text-muted">
        {profile.sex === 'female' ? 'Anak perempuan' : 'Anak laki-laki'} · satuan {ind.unit}
        {indicator === 'acfa' && ' · standar WHO mulai usia 3 bulan'}
      </p>
      {points.length === 0 ? (
        <EmptyState compact title="Belum ada data untuk indikator ini" description="Tambahkan pengukuran yang memuat nilai tersebut." />
      ) : (
        <>
          <GrowthChart points={points} indicator={indicator} who={whoError ? null : who} sex={profile.sex} xDomain={xDomain} useHeight={useHeight} />
          {last && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-semibold text-muted">Data terakhir ({last.label})</p>
              <ZScoreDetail z={last.z} />
            </div>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-clay-600">Lihat data dalam tabel</summary>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-muted">
                <tr>
                  <th className="py-1">Tanggal</th>
                  <th>{indicator === 'wflh' ? 'PB/TB (cm)' : 'Usia (bl)'}</th>
                  <th>Nilai ({ind.unit})</th>
                  <th>z</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1">{p.label}</td>
                    <td>{fmtNum(p.x, 1)}</td>
                    <td>{fmtNum(p.y, 2)}</td>
                    <td>{p.z === null || p.z === undefined ? '-' : fmtNum(p.z, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </Card>
  );
}

function HistoryView({
  profile,
  items,
  all,
  who,
  onEdit,
  onDelete,
}: {
  profile: NonNullable<ReturnType<typeof useProfile>>;
  items: GrowthMeasurement[];
  all: GrowthMeasurement[];
  who: ReturnType<typeof useWhoData>['who'];
  onEdit: (m: GrowthMeasurement) => void;
  onDelete: (m: GrowthMeasurement) => void;
}) {
  if (!items.length) return <Card><EmptyState compact title="Tidak ada pengukuran di rentang ini" /></Card>;
  return (
    <ul className="space-y-3">
      {items.map((m) => {
        const idx = all.findIndex((x) => x.id === m.id);
        const prev = all[idx + 1];
        const d = prev ? delta(prev, m) : null;
        const z = zFor(who, profile, m);
        return (
          <li key={m.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-[17px] font-semibold leading-snug">{formatDate(m.date, 'd MMMM yyyy')}</p>
                <p className="text-xs text-muted">Usia {formatAgeShort(profile.birthDate, m.date)}</p>
              </div>
              <div className="flex">
                <IconButton label="Edit pengukuran" onClick={() => onEdit(m)}>
                  <Pencil size={17} />
                </IconButton>
                <IconButton label="Hapus pengukuran" onClick={() => onDelete(m)}>
                  <Trash2 size={17} />
                </IconButton>
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <Metric label="Berat" value={m.weightKg} unit="kg" diff={d?.weightKg} />
              <Metric label={m.lengthMethod === 'standing' ? 'Tinggi' : 'Panjang'} value={m.lengthCm} unit="cm" diff={d?.lengthCm} />
              <Metric label="Lingkar kepala" value={m.headCm} unit="cm" diff={d?.headCm} />
              <Metric label="LILA" value={m.muacCm} unit="cm" diff={d?.muacCm} />
            </dl>
            {d && <p className="mt-1 text-[11px] text-muted">Perubahan dibanding pengukuran sebelumnya ({d.days} hari)</p>}
            {z && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <ZScoreBadge label="BB/U" z={z.wfa} />
                <ZScoreBadge label="PB/U" z={z.lhfa} />
                <ZScoreBadge label="BB/PB" z={z.wflh} />
                <ZScoreBadge label="LK/U" z={z.hcfa} />
                <ZScoreBadge label="LiLA/U" z={z.acfa} />
              </div>
            )}
            {m.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/80">{m.notes}</p>}
          </li>
        );
      })}
    </ul>
  );
}

function Metric({ label, value, unit, diff }: { label: string; value?: number; unit: string; diff?: number }) {
  if (value === undefined) return null;
  return (
    <div className="rounded-2xl border border-cream-200/70 bg-tile px-3 py-2">
      <dt className="text-[10.5px] font-bold uppercase tracking-wider text-clay-600">{label}</dt>
      <dd className="font-display text-lg font-semibold">
        {fmtNum(value, 2)} {unit}
        {diff !== undefined && diff !== 0 && <span className="ml-1 text-xs font-semibold text-muted">({fmtSigned(diff, 2)})</span>}
      </dd>
    </div>
  );
}

function CompareView({ items, profileBirth }: { items: GrowthMeasurement[]; profileBirth: string }) {
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const [aId, setA] = useState(sorted[Math.max(0, sorted.length - 2)]?.id ?? '');
  const [bId, setB] = useState(sorted[sorted.length - 1]?.id ?? '');
  const a = sorted.find((x) => x.id === aId);
  const b = sorted.find((x) => x.id === bId);
  const opts = sorted.map((m) => ({ value: m.id, label: `${formatDate(m.date)} (${formatAgeShort(profileBirth, m.date)})` }));
  if (sorted.length < 2) return <Card><EmptyState compact title="Butuh minimal 2 pengukuran untuk dibandingkan" /></Card>;
  const [first, second] = a && b && a.date > b.date ? [b, a] : [a, b];
  const d = first && second ? delta(first, second) : null;
  const rows: { label: string; key: 'weightKg' | 'lengthCm' | 'headCm' | 'muacCm'; unit: string; perDay?: { factor: number; unit: string } }[] = [
    { label: 'Berat badan', key: 'weightKg', unit: 'kg', perDay: { factor: 1000, unit: 'g/hari' } },
    { label: 'Panjang/tinggi', key: 'lengthCm', unit: 'cm', perDay: { factor: 30.4375, unit: 'cm/bulan' } },
    { label: 'Lingkar kepala', key: 'headCm', unit: 'cm', perDay: { factor: 30.4375, unit: 'cm/bulan' } },
    { label: 'LILA', key: 'muacCm', unit: 'cm' },
  ];
  return (
    <Card>
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <SelectField label="Dari" value={aId} onChange={setA} options={opts} />
        <ArrowRight className="mb-3 text-muted" size={18} />
        <SelectField label="Ke" value={bId} onChange={setB} options={opts} />
      </div>
      {first && second && d && (
        <>
          <p className="mt-3 text-sm text-muted">Selisih waktu: {d.days} hari</p>
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1">Ukuran</th>
                <th>{formatDate(first.date, 'd/M/yy')}</th>
                <th>{formatDate(second.date, 'd/M/yy')}</th>
                <th>Selisih</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const diff = d[r.key];
                return (
                  <tr key={r.key} className="border-t border-line align-top">
                    <td className="py-2 font-semibold">{r.label}</td>
                    <td>{fmtNum(first[r.key], 2)}</td>
                    <td>{fmtNum(second[r.key], 2)}</td>
                    <td>
                      {diff === undefined ? '-' : `${fmtSigned(diff, 2)} ${r.unit}`}
                      {diff !== undefined && r.perDay && d.days > 0 && (
                        <span className="block text-[11px] text-muted">
                          ≈ {fmtSigned((diff / d.days) * r.perDay.factor, 1)} {r.perDay.unit}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}
