/**
 * Perhitungan z-score Standar Pertumbuhan Anak WHO 2006 (0–5 tahun).
 *
 * Metode diporting dari paket R resmi WHO "anthro"
 * (https://github.com/WorldHealthOrganization/anthro, R/z-score-*.R):
 *  - Metode LMS: z = ((y/M)^L − 1) / (L·S)
 *  - "Restricted application" untuk indikator berbasis berat & LILA: bila |z| > 3,
 *    z dihitung ulang memakai jarak antara SD2 dan SD3 (compute_zscore_adjusted).
 *  - Panjang/tinggi badan: +0,7 cm bila anak < 731 hari diukur berdiri;
 *    −0,7 cm bila ≥ 731 hari diukur berbaring (adjust_lenhei).
 *  - BB/PB: tabel panjang (<731 hari, 45–110 cm) atau tinggi (≥731 hari, 65–120 cm),
 *    dengan interpolasi linier L, M, S untuk desimal kedua.
 *  - Z-score hanya untuk usia < 60 bulan (usia hari / 30,4375).
 *
 * Aplikasi ini BUKAN alat diagnosis. Z-score hanya informasi pembanding.
 */
import type { LengthMethod, Sex } from '../../../types';

export type LMS = [number, number, number];
export interface AgeTable {
  start: number;
  rows: LMS[];
}
export interface LengthTable {
  start10: number;
  rows: LMS[];
}
export interface WhoData {
  meta: {
    standard: string;
    source: string;
    rPackageVersion: string;
    commit: string;
    generatedAt: string;
  };
  wfa: Record<'1' | '2', AgeTable>;
  lhfa: Record<'1' | '2', AgeTable>;
  hcfa: Record<'1' | '2', AgeTable>;
  acfa: Record<'1' | '2', AgeTable>;
  wfl: Record<'1' | '2', LengthTable>;
  wfh: Record<'1' | '2', LengthTable>;
}

export type Indicator = 'wfa' | 'lhfa' | 'wflh' | 'hcfa' | 'acfa';

export const INDICATORS: { value: Indicator; label: string; short: string; unit: string }[] = [
  { value: 'wfa', label: 'Berat badan menurut umur', short: 'BB/U', unit: 'kg' },
  { value: 'lhfa', label: 'Panjang/tinggi badan menurut umur', short: 'PB/U', unit: 'cm' },
  { value: 'wflh', label: 'Berat badan menurut panjang/tinggi', short: 'BB/PB', unit: 'kg' },
  { value: 'hcfa', label: 'Lingkar kepala menurut umur', short: 'LK/U', unit: 'cm' },
  { value: 'acfa', label: 'Lingkar lengan atas menurut umur', short: 'LiLA/U', unit: 'cm' },
];

export const MAX_AGE_DAYS = 1856;
const DAYS_PER_MONTH = 30.4375;

export const sexCode = (sex: Sex): '1' | '2' => (sex === 'male' ? '1' : '2');

export function zFromLMS(y: number, [l, m, s]: LMS): number {
  if (l === 0) return Math.log(y / m) / s;
  return ((y / m) ** l - 1) / (s * l);
}

export function valueAtSD([l, m, s]: LMS, sd: number): number {
  if (l === 0) return m * Math.exp(s * sd);
  return m * (1 + l * s * sd) ** (1 / l);
}

export function zFromLMSAdjusted(y: number, lms: LMS): number {
  const z = zFromLMS(y, lms);
  if (z > 3) {
    const sd3 = valueAtSD(lms, 3);
    const sd23 = sd3 - valueAtSD(lms, 2);
    return 3 + (y - sd3) / sd23;
  }
  if (z < -3) {
    const sd3neg = valueAtSD(lms, -3);
    const sd23neg = valueAtSD(lms, -2) - sd3neg;
    return -3 + (y - sd3neg) / sd23neg;
  }
  return z;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function lmsAtAge(table: AgeTable, ageDays: number): LMS | null {
  const i = Math.round(ageDays) - table.start;
  return i >= 0 && i < table.rows.length ? table.rows[i] : null;
}

/** L, M, S untuk panjang/tinggi tertentu, dengan interpolasi sesuai anthro. */
export function lmsAtLength(table: LengthTable, lenhei: number): LMS | null {
  const x10 = lenhei * 10;
  const lo = Math.floor(x10 + 1e-9);
  const diff = x10 - lo;
  const i = lo - table.start10;
  if (i < 0 || i >= table.rows.length) return null;
  const a = table.rows[i];
  if (diff <= 1e-9) return a;
  const b = table.rows[i + 1];
  if (!b) return null;
  return [a[0] + diff * (b[0] - a[0]), a[1] + diff * (b[1] - a[1]), a[2] + diff * (b[2] - a[2])];
}

/** Koreksi panjang vs tinggi badan (0,7 cm) sesuai rekomendasi WHO. */
export function adjustLenhei(ageDays: number, lenhei: number, method: LengthMethod): number {
  if (ageDays < 731 && method === 'standing') return lenhei + 0.7;
  if (ageDays >= 731 && method === 'recumbent') return lenhei - 0.7;
  return lenhei;
}

export interface ZInput {
  sex: Sex;
  ageDays: number;
  weightKg?: number;
  lengthCm?: number;
  lengthMethod: LengthMethod;
  headCm?: number;
  muacCm?: number;
}

export type ZScores = Record<Indicator, number | null>;

function ageOk(ageDays: number) {
  return ageDays >= 0 && ageDays <= MAX_AGE_DAYS && ageDays / DAYS_PER_MONTH < 60;
}

export function computeZScores(data: WhoData, input: ZInput): ZScores {
  const sx = sexCode(input.sex);
  const out: ZScores = { wfa: null, lhfa: null, wflh: null, hcfa: null, acfa: null };
  const { ageDays } = input;
  if (!ageOk(ageDays)) return out;

  if (input.weightKg && input.weightKg > 0) {
    const lms = lmsAtAge(data.wfa[sx], ageDays);
    if (lms) out.wfa = round2(zFromLMSAdjusted(input.weightKg, lms));
  }
  if (input.lengthCm && input.lengthCm > 0) {
    const lh = adjustLenhei(ageDays, input.lengthCm, input.lengthMethod);
    const lms = lmsAtAge(data.lhfa[sx], ageDays);
    if (lms) out.lhfa = round2(zFromLMS(lh, lms));

    if (input.weightKg && input.weightKg > 0) {
      const useLength = ageDays < 731;
      const [min, max] = useLength ? [45, 110] : [65, 120];
      if (lh >= min && lh <= max) {
        const t = useLength ? data.wfl[sx] : data.wfh[sx];
        const lms2 = lmsAtLength(t, lh);
        if (lms2) out.wflh = round2(zFromLMSAdjusted(input.weightKg, lms2));
      }
    }
  }
  if (input.headCm && input.headCm > 0) {
    const lms = lmsAtAge(data.hcfa[sx], ageDays);
    if (lms) out.hcfa = round2(zFromLMS(input.headCm, lms));
  }
  if (input.muacCm && input.muacCm > 0 && ageDays >= 91) {
    const lms = lmsAtAge(data.acfa[sx], ageDays);
    if (lms) out.acfa = round2(zFromLMSAdjusted(input.muacCm, lms));
  }
  return out;
}

export const CURVE_SDS = [-3, -2, 0, 2, 3] as const;
export type CurvePoint = { x: number } & Record<`sd${(typeof CURVE_SDS)[number]}`, number>;

/**
 * Titik kurva referensi. Untuk indikator berbasis umur, x = usia dalam bulan.
 * Untuk BB/PB, x = panjang/tinggi (cm).
 */
export function curvePoints(
  data: WhoData,
  indicator: Indicator,
  sex: Sex,
  range: { from: number; to: number },
  opts: { useHeight?: boolean } = {},
): CurvePoint[] {
  const sx = sexCode(sex);
  const make = (x: number, lms: LMS): CurvePoint => ({
    x,
    'sd-3': valueAtSD(lms, -3),
    'sd-2': valueAtSD(lms, -2),
    sd0: valueAtSD(lms, 0),
    sd2: valueAtSD(lms, 2),
    sd3: valueAtSD(lms, 3),
  });
  const pts: CurvePoint[] = [];
  if (indicator === 'wflh') {
    const t = opts.useHeight ? data.wfh[sx] : data.wfl[sx];
    const minX = t.start10 / 10;
    const maxX = (t.start10 + t.rows.length - 1) / 10;
    const from = Math.max(minX, Math.floor(range.from));
    const to = Math.min(maxX, Math.ceil(range.to));
    for (let x = from; x <= to + 1e-9; x += 0.5) {
      const lms = lmsAtLength(t, Math.round(x * 10) / 10);
      if (lms) pts.push(make(Math.round(x * 10) / 10, lms));
    }
    return pts;
  }
  const table = data[indicator][sx];
  const fromD = Math.max(table.start, Math.floor(range.from * DAYS_PER_MONTH));
  const toD = Math.min(table.start + table.rows.length - 1, Math.ceil(range.to * DAYS_PER_MONTH));
  const span = toD - fromD;
  const step = span <= 200 ? 2 : span <= 800 ? 7 : 14;
  for (let d = fromD; d <= toD; d += step) {
    const lms = lmsAtAge(table, d);
    if (lms) pts.push(make(d / DAYS_PER_MONTH, lms));
  }
  const last = lmsAtAge(table, toD);
  if (last && (pts.length === 0 || pts[pts.length - 1].x < toD / DAYS_PER_MONTH)) pts.push(make(toD / DAYS_PER_MONTH, last));
  return pts;
}

export interface ZBand {
  label: string;
  tone: 'ok' | 'watch' | 'alert';
  advice?: string;
}

/**
 * Deskripsi posisi z-score secara netral (tanpa label diagnosis).
 */
export function describeZ(z: number): ZBand {
  if (z < -3) return { label: 'Di bawah −3 SD', tone: 'alert', advice: 'Disarankan berdiskusi dengan tenaga kesehatan.' };
  if (z < -2) return { label: 'Antara −3 dan −2 SD', tone: 'watch', advice: 'Disarankan berdiskusi dengan tenaga kesehatan.' };
  if (z <= 2) return { label: 'Dalam rentang −2 s.d. +2 SD', tone: 'ok' };
  if (z <= 3) return { label: 'Antara +2 dan +3 SD', tone: 'watch', advice: 'Disarankan berdiskusi dengan tenaga kesehatan.' };
  return { label: 'Di atas +3 SD', tone: 'alert', advice: 'Disarankan berdiskusi dengan tenaga kesehatan.' };
}

let cache: Promise<WhoData> | null = null;
/** Memuat tabel WHO (chunk terpisah, di-cache service worker sebagai aset aplikasi). */
export function loadWhoData(): Promise<WhoData> {
  cache ??= import('./who-lms.json').then((m) => (m.default ?? m) as unknown as WhoData);
  return cache;
}
