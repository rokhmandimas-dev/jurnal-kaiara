import { differenceInCalendarDays, parseISO, subMonths } from 'date-fns';
import type { ChildProfile, GrowthMeasurement } from '../../types';
import { ageInDays, DAYS_PER_MONTH, formatDate, toISODate } from '../../lib/dates';
import { computeZScores, type Indicator, type WhoData, type ZScores } from './who/zscore';
import type { ChartPoint } from './GrowthChart';

export type RangeKey = '3m' | '6m' | '1y' | 'all';
export const RANGES: { value: RangeKey; label: string }[] = [
  { value: '3m', label: '3 bulan' },
  { value: '6m', label: '6 bulan' },
  { value: '1y', label: '1 tahun' },
  { value: 'all', label: 'Semua' },
];

export function rangeStart(range: RangeKey, today = new Date()): string | null {
  if (range === 'all') return null;
  return toISODate(subMonths(today, range === '3m' ? 3 : range === '6m' ? 6 : 12));
}

export function filterByRange<T extends { date: string }>(items: T[], range: RangeKey): T[] {
  const start = rangeStart(range);
  return start ? items.filter((m) => m.date >= start) : items;
}

export function zFor(who: WhoData | null, profile: ChildProfile, m: GrowthMeasurement): ZScores | null {
  if (!who) return null;
  return computeZScores(who, {
    sex: profile.sex,
    ageDays: ageInDays(profile.birthDate, m.date),
    weightKg: m.weightKg,
    lengthCm: m.lengthCm,
    lengthMethod: m.lengthMethod,
    headCm: m.headCm,
    muacCm: m.muacCm,
  });
}

export function valueFor(m: Pick<GrowthMeasurement, 'weightKg' | 'lengthCm' | 'headCm' | 'muacCm'>, ind: Indicator): number | undefined {
  switch (ind) {
    case 'wfa':
    case 'wflh':
      return m.weightKg;
    case 'lhfa':
      return m.lengthCm;
    case 'hcfa':
      return m.headCm;
    case 'acfa':
      return m.muacCm;
  }
}

/** Titik grafik; menyertakan data lahir dari profil sebagai titik "Lahir" bila tersedia. */
export function buildPoints(
  items: GrowthMeasurement[],
  profile: ChildProfile,
  who: WhoData | null,
  indicator: Indicator,
  includeBirth: boolean,
): ChartPoint[] {
  const pts: ChartPoint[] = [];
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const hasDay0 = sorted.some((m) => m.date === profile.birthDate);
  if (includeBirth && !hasDay0 && indicator !== 'acfa') {
    const birth: GrowthMeasurement = {
      id: 'birth',
      date: profile.birthDate,
      weightKg: profile.birthWeightKg,
      lengthCm: profile.birthLengthCm,
      headCm: profile.birthHeadCm,
      lengthMethod: 'recumbent',
      createdAt: '',
      updatedAt: '',
    };
    const p = toPoint(birth, profile, who, indicator, 'Lahir (dari profil)');
    if (p) pts.push(p);
  }
  for (const m of sorted) {
    const p = toPoint(m, profile, who, indicator, formatDate(m.date));
    if (p) pts.push(p);
  }
  if (indicator === 'wflh') pts.sort((a, b) => a.x - b.x);
  return pts;
}

function toPoint(m: GrowthMeasurement, profile: ChildProfile, who: WhoData | null, ind: Indicator, label: string): ChartPoint | null {
  const y = valueFor(m, ind);
  if (y === undefined) return null;
  const days = ageInDays(profile.birthDate, m.date);
  if (days < 0) return null;
  let x: number;
  if (ind === 'wflh') {
    if (m.lengthCm === undefined) return null;
    x = m.lengthCm;
  } else {
    x = days / DAYS_PER_MONTH;
  }
  const z = zFor(who, profile, m);
  return { x, y, label, z: z ? z[ind] : null };
}

export interface Delta {
  days: number;
  weightKg?: number;
  lengthCm?: number;
  headCm?: number;
  muacCm?: number;
}

export function delta(a: GrowthMeasurement, b: GrowthMeasurement): Delta {
  const d = (x?: number, y?: number) => (x !== undefined && y !== undefined ? Math.round((y - x) * 1000) / 1000 : undefined);
  return {
    days: differenceInCalendarDays(parseISO(b.date), parseISO(a.date)),
    weightKg: d(a.weightKg, b.weightKg),
    lengthCm: d(a.lengthCm, b.lengthCm),
    headCm: d(a.headCm, b.headCm),
    muacCm: d(a.muacCm, b.muacCm),
  };
}

/** Pengukuran terakhir yang memiliki nilai untuk field tertentu */
export function latestWith(items: GrowthMeasurement[], key: 'weightKg' | 'lengthCm' | 'headCm' | 'muacCm') {
  return [...items].sort((a, b) => b.date.localeCompare(a.date)).find((m) => m[key] !== undefined);
}
