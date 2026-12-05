import {
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInMonths,
  differenceInYears,
  format,
  isValid,
  parseISO,
} from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import type { ISODate } from '../types';

export const DAYS_PER_MONTH = 30.4375;

export function toISODate(d: Date): ISODate {
  return format(d, 'yyyy-MM-dd');
}

export function todayISO(): ISODate {
  return toISODate(new Date());
}

export function parseDate(iso: ISODate): Date {
  return parseISO(iso);
}

export function isValidISODate(v: unknown): v is ISODate {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = parseISO(v);
  return isValid(d) && toISODate(d) === v;
}

export function isValidTime(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function formatDate(iso: ISODate | undefined, pattern = 'd MMM yyyy'): string {
  if (!iso) return '-';
  const d = parseISO(iso);
  if (!isValid(d)) return '-';
  return format(d, pattern, { locale: localeId });
}

export function formatDateLong(iso: ISODate | undefined): string {
  return formatDate(iso, 'EEEE, d MMMM yyyy');
}

export function formatMonthYear(iso: ISODate): string {
  return formatDate(iso, 'MMMM yyyy');
}

export function formatDateTime(isoDateTime: string | undefined): string {
  if (!isoDateTime) return '-';
  const d = parseISO(isoDateTime);
  if (!isValid(d)) return '-';
  return format(d, 'd MMM yyyy, HH.mm', { locale: localeId });
}

export interface AgeParts {
  years: number;
  months: number;
  days: number;
  totalDays: number;
}

/** Usia kalender (tahun, bulan, hari) pada tanggal `at`. */
export function ageParts(birth: ISODate, at: ISODate = todayISO()): AgeParts {
  const b = parseISO(birth);
  const a = parseISO(at);
  const totalDays = differenceInCalendarDays(a, b);
  if (totalDays < 0) return { years: 0, months: 0, days: 0, totalDays };
  const years = differenceInYears(a, b);
  const afterYears = addYears(b, years);
  const months = differenceInMonths(a, afterYears);
  const afterMonths = addMonths(afterYears, months);
  const days = differenceInCalendarDays(a, afterMonths);
  return { years, months, days, totalDays };
}

export function formatAge(parts: AgeParts): string {
  if (parts.totalDays < 0) return 'Belum lahir';
  const out: string[] = [];
  if (parts.years) out.push(`${parts.years} tahun`);
  if (parts.months) out.push(`${parts.months} bulan`);
  if (parts.days || out.length === 0) out.push(`${parts.days} hari`);
  return out.join(' ');
}

/** Usia dalam hari (dibulatkan ke tanggal) — dipakai untuk standar WHO. */
export function ageInDays(birth: ISODate, at: ISODate): number {
  return differenceInCalendarDays(parseISO(at), parseISO(birth));
}

export function ageInMonths(birth: ISODate, at: ISODate): number {
  return ageInDays(birth, at) / DAYS_PER_MONTH;
}

export function formatAgeShort(birth: ISODate, at: ISODate): string {
  const p = ageParts(birth, at);
  if (p.totalDays < 0) return '-';
  const m = p.years * 12 + p.months;
  return m === 0 ? `${p.days} hr` : `${m} bl ${p.days} hr`;
}
