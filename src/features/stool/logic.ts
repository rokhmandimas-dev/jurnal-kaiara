/**
 * Logika Jurnal BAB — fungsi murni.
 * Semua keluaran bersifat pengamatan/riwayat; tidak ada diagnosis.
 */
import { addDays, addWeeks, format, parseISO, startOfWeek } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import type { MealEntry, StoolColor, StoolRecord, StoolTexture } from '../../types';
import { ingredientHistory } from '../mpasi/logic';
import { toISODate } from '../../lib/dates';

/** Alasan menghubungi tenaga kesehatan (kalimat netral, bukan diagnosis). */
export function concernReasons(r: Pick<StoolRecord, 'color' | 'hasBlood'>): string[] {
  const out: string[] = [];
  if (r.color === 'putih_pucat') out.push('Tinja putih atau abu-abu pucat');
  if (r.color === 'hitam') out.push('Tinja hitam (seperti aspal)');
  if (r.color === 'merah') out.push('Tinja berwarna merah');
  if (r.hasBlood) out.push('Terlihat darah pada tinja');
  return out;
}

export const CONCERN_ADVICE =
  'Hubungi dokter, bidan, atau fasilitas kesehatan untuk pemeriksaan. Catatan ini tidak menggantikan penilaian tenaga kesehatan.';

export const sortStools = (list: StoolRecord[]) =>
  [...list].sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')));

export interface FreqPoint {
  key: string;
  label: string;
  count: number;
}

/** Jumlah BAB per hari kalender, `days` hari terakhir sampai `today`. */
export function dailyFrequency(list: StoolRecord[], today: string, days: number): FreqPoint[] {
  const counts = new Map<string, number>();
  for (const r of list) counts.set(r.date, (counts.get(r.date) ?? 0) + 1);
  const end = parseISO(today);
  const out: FreqPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(end, -i);
    const key = toISODate(d);
    out.push({ key, label: format(d, 'd/M'), count: counts.get(key) ?? 0 });
  }
  return out;
}

/** Rata-rata BAB per hari dalam tiap minggu (Senin–Minggu). Minggu berjalan dibagi hari yang sudah lewat. */
export function weeklyFrequency(list: StoolRecord[], today: string, weeks: number): (FreqPoint & { perDay: number })[] {
  const end = parseISO(today);
  const thisWeek = startOfWeek(end, { weekStartsOn: 1 });
  const out: (FreqPoint & { perDay: number })[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const from = addWeeks(thisWeek, -i);
    const to = addDays(from, 6);
    const fromKey = toISODate(from);
    const toKey = toISODate(to < end ? to : end);
    const count = list.filter((r) => r.date >= fromKey && r.date <= toKey).length;
    const days = Math.round((parseISO(toKey).getTime() - from.getTime()) / 86_400_000) + 1;
    out.push({ key: fromKey, label: format(from, 'd MMM', { locale: localeId }), count, perDay: days > 0 ? count / days : 0 });
  }
  return out;
}

export interface WindowSummary {
  count: number;
  perDay: number;
  colors: StoolColor[];
  textures: StoolTexture[];
  mucus: number;
  blood: number;
}

function summarize(list: StoolRecord[], days: number): WindowSummary {
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  return {
    count: list.length,
    perDay: days > 0 ? list.length / days : 0,
    colors: uniq(list.map((r) => r.color)),
    textures: uniq(list.map((r) => r.texture)),
    mucus: list.filter((r) => r.hasMucus).length,
    blood: list.filter((r) => r.hasBlood).length,
  };
}

export interface FoodObservation {
  food: string;
  firstDate: string;
  reactionDates: string[];
  before: WindowSummary;
  after: WindowSummary;
  /** Ada catatan BAB di kedua jendela sehingga dapat dibandingkan */
  comparable: boolean;
  /** Ringkasan perbedaan yang teramati (netral) */
  changes: string[];
}

/**
 * Riwayat BAB di sekitar tanggal bahan makanan pertama kali diberikan:
 * `windowDays` hari sebelum (tidak termasuk hari pertama) dan sesudah (termasuk hari pertama).
 * Hanya korelasi waktu pengamatan — bukan bukti sebab-akibat.
 */
export function foodObservations(meals: MealEntry[], stools: StoolRecord[], windowDays = 3): FoodObservation[] {
  const hist = ingredientHistory(meals).sort((a, b) => b.firstDate.localeCompare(a.firstDate));
  return hist.map((h) => {
    const first = parseISO(h.firstDate);
    const bFrom = toISODate(addDays(first, -windowDays));
    const aTo = toISODate(addDays(first, windowDays - 1));
    const before = summarize(stools.filter((s) => s.date >= bFrom && s.date < h.firstDate), windowDays);
    const after = summarize(stools.filter((s) => s.date >= h.firstDate && s.date <= aTo), windowDays);
    const changes: string[] = [];
    const comparable = before.count > 0 && after.count > 0;
    if (comparable) {
      const newColors = after.colors.filter((c) => !before.colors.includes(c));
      const newTextures = after.textures.filter((t) => !before.textures.includes(t));
      if (newColors.length) changes.push('warna baru tercatat');
      if (newTextures.length) changes.push('tekstur baru tercatat');
      const diff = after.perDay - before.perDay;
      if (Math.abs(diff) >= 1) changes.push(diff > 0 ? 'frekuensi lebih sering' : 'frekuensi lebih jarang');
    }
    if (after.mucus > before.mucus) changes.push('catatan lendir');
    if (after.blood > before.blood) changes.push('catatan darah');
    return { food: h.name, firstDate: h.firstDate, reactionDates: h.reactionDates, before, after, comparable, changes };
  });
}
