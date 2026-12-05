import type { ChildProfile, GrowthMeasurement } from '../../types';
import { ageInDays, DAYS_PER_MONTH } from '../../lib/dates';
import { computeZScores, type WhoData } from '../growth/who/zscore';

export type CsvStyle = 'standard' | 'excel-id';

/** RFC 4180: kutip bila berisi pemisah, kutip, atau baris baru. Cegah injeksi formula spreadsheet. */
export function csvCell(v: unknown, sep: string): string {
  if (v === undefined || v === null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][], style: CsvStyle = 'standard'): string {
  const sep = style === 'excel-id' ? ';' : ',';
  const fmt = (v: unknown) => (typeof v === 'number' && style === 'excel-id' ? String(v).replace('.', ',') : v);
  const lines = [header, ...rows].map((r) => r.map((c) => csvCell(fmt(c), sep)).join(sep));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function growthCsv(items: GrowthMeasurement[], profile: ChildProfile, who: WhoData | null, style: CsvStyle): string {
  const header = [
    'tanggal', 'usia_hari', 'usia_bulan', 'berat_kg', 'panjang_tinggi_cm', 'cara_ukur', 'lingkar_kepala_cm', 'lila_cm',
    'z_bb_u', 'z_pb_u', 'z_bb_pb', 'z_lk_u', 'z_lila_u', 'catatan',
  ];
  const rows = [...items]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m) => {
      const days = ageInDays(profile.birthDate, m.date);
      const z = who
        ? computeZScores(who, { sex: profile.sex, ageDays: days, weightKg: m.weightKg, lengthCm: m.lengthCm, lengthMethod: m.lengthMethod, headCm: m.headCm, muacCm: m.muacCm })
        : null;
      return [
        m.date, days, Math.round((days / DAYS_PER_MONTH) * 100) / 100, m.weightKg, m.lengthCm,
        m.lengthMethod === 'standing' ? 'berdiri' : 'berbaring', m.headCm, m.muacCm,
        z?.wfa, z?.lhfa, z?.wflh, z?.hcfa, z?.acfa, m.notes,
      ];
    });
  return toCsv(header, rows, style);
}
