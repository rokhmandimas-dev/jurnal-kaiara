/**
 * Logika Jurnal Popok — fungsi murni.
 *
 * Semua perhitungan memakai timestamp tersimpan (`changedAt`) dan `now` yang diberikan pemanggil,
 * bukan timer. Hasilnya tetap benar setelah aplikasi ditutup, perangkat mati, atau melewati tengah
 * malam. Tanggal "hari ini"/harian memakai zona waktu lokal perangkat.
 *
 * Keluaran hanya berupa pengamatan (jumlah, jeda, distribusi) — tidak ada penilaian normal/tidak normal,
 * dan tidak ada kesimpulan tentang BAB.
 */
import { addDays, addWeeks, format, startOfDay, startOfWeek } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import type { DiaperChange, UrineLevel } from '../../types';
import { URINE_LEVELS } from '../../lib/constants';
import { toISODate } from '../../lib/dates';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Jeda lebih panjang dari ini dianggap jeda pencatatan (lupa mencatat), bukan jeda antarpergantian. */
export const MAX_VALID_GAP_MS = DAY;
/** Dua pergantian sedekat ini diberi peringatan saat mencatat manual. */
export const CLOSE_GAP_MS = 5 * MINUTE;

const ts = (r: Pick<DiaperChange, 'changedAt'>) => Date.parse(r.changedAt);

/**
 * Urutan stabil: waktu pergantian, lalu waktu dibuat, lalu ID.
 * Catatan dengan timestamp sama tetap berurutan konsisten (tidak "melompat" antarrender).
 */
function compareAsc(a: DiaperChange, b: DiaperChange): number {
  return ts(a) - ts(b) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/** Terbaru lebih dulu (riwayat). */
export const sortDiapersDesc = (list: DiaperChange[]) => [...list].sort((a, b) => compareAsc(b, a));
/** Terlama lebih dulu (perhitungan jeda). */
export const sortDiapersAsc = (list: DiaperChange[]) => [...list].sort(compareAsc);

export function latestChange(list: DiaperChange[]): DiaperChange | undefined {
  let best: DiaperChange | undefined;
  for (const r of list) if (!best || compareAsc(r, best) > 0) best = r;
  return best;
}

/** Waktu sejak pergantian terakhir. Tidak pernah negatif (jam perangkat mundur → 0). */
export function timeSinceLast(list: DiaperChange[], now: number): number | null {
  const last = latestChange(list);
  return last ? Math.max(0, now - ts(last)) : null;
}

/** Jumlah pergantian pada tanggal lokal `now`, dari pukul 00.00 sampai `now`. */
export function countToday(list: DiaperChange[], now: number): number {
  const from = startOfDay(new Date(now)).getTime();
  return list.filter((r) => {
    const t = ts(r);
    return t >= from && t <= now;
  }).length;
}

/**
 * Jeda sejak pergantian sebelumnya untuk setiap catatan (ms). Catatan pertama = null.
 * Karena diurutkan naik, jeda tidak pernah negatif; timestamp sama → 0.
 */
export function gapsById(list: DiaperChange[]): Map<string, number | null> {
  const out = new Map<string, number | null>();
  const asc = sortDiapersAsc(list);
  asc.forEach((r, i) => out.set(r.id, i === 0 ? null : Math.max(0, ts(r) - ts(asc[i - 1]))));
  return out;
}

export interface Gap {
  /** Catatan yang lebih baru */
  id: string;
  at: number;
  ms: number;
}

/** Semua jeda antardua catatan berurutan (≥ 0). */
export function gaps(list: DiaperChange[]): Gap[] {
  const asc = sortDiapersAsc(list);
  const out: Gap[] = [];
  for (let i = 1; i < asc.length; i++) out.push({ id: asc[i].id, at: ts(asc[i]), ms: Math.max(0, ts(asc[i]) - ts(asc[i - 1])) });
  return out;
}

/** Jeda yang dihitung dalam rata-rata: > 0 (bukan duplikat) dan ≤ 24 jam (bukan jeda pencatatan). */
export const isValidGap = (ms: number) => ms > 0 && ms <= MAX_VALID_GAP_MS;

/**
 * Rata-rata jeda antarpergantian. Hanya jeda valid yang catatan barunya berada di [from, to].
 * `null` bila belum ada jeda valid.
 */
export function averageGapMs(list: DiaperChange[], from = -Infinity, to = Infinity): { avg: number | null; count: number } {
  const valid = gaps(list).filter((g) => g.at >= from && g.at <= to && isValidGap(g.ms));
  if (!valid.length) return { avg: null, count: 0 };
  return { avg: valid.reduce((s, g) => s + g.ms, 0) / valid.length, count: valid.length };
}

export interface UrineStat {
  level: UrineLevel;
  label: string;
  count: number;
  /** 0–100, dibulatkan 1 desimal */
  percent: number;
}

/** Jumlah & persentase tiap tingkat pipis (keempat tingkat selalu ada, walau 0). */
export function urineDistribution(list: DiaperChange[]): UrineStat[] {
  const total = list.length;
  return URINE_LEVELS.map(({ value, label }) => {
    const count = list.filter((r) => r.urine === value).length;
    return { level: value, label, count, percent: total ? Math.round((count / total) * 1000) / 10 : 0 };
  });
}

export interface DayCount {
  key: string;
  label: string;
  count: number;
}

/** Jumlah pergantian per tanggal lokal, `days` hari terakhir sampai hari `now`. */
export function dailyCounts(list: DiaperChange[], now: number, days: number): DayCount[] {
  const counts = new Map<string, number>();
  for (const r of list) {
    const t = ts(r);
    if (t > now) continue;
    const k = toISODate(new Date(t));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const today = startOfDay(new Date(now));
  const out: DayCount[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const key = toISODate(d);
    out.push({ key, label: format(d, 'd/M'), count: counts.get(key) ?? 0 });
  }
  return out;
}

export interface WeekCount extends DayCount {
  /** Rata-rata per hari dalam minggu itu (minggu berjalan dibagi hari yang sudah lewat). */
  perDay: number;
}

/** Jumlah pergantian per minggu (Senin–Minggu), `weeks` minggu terakhir. */
export function weeklyCounts(list: DiaperChange[], now: number, weeks: number): WeekCount[] {
  const thisWeek = startOfWeek(new Date(now), { weekStartsOn: 1 });
  const out: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const from = addWeeks(thisWeek, -i);
    const next = addWeeks(from, 1);
    const end = Math.min(next.getTime(), now + 1);
    const count = list.filter((r) => ts(r) >= from.getTime() && ts(r) < end).length;
    const daysElapsed = Math.max(1, Math.round((startOfDay(new Date(end - 1)).getTime() - from.getTime()) / DAY) + 1);
    out.push({ key: toISODate(from), label: format(from, 'd MMM', { locale: localeId }), count, perDay: count / daysElapsed });
  }
  return out;
}

/** Riwayat dikelompokkan per tanggal lokal (terbaru dulu). */
export function groupByDay(list: DiaperChange[]): [string, DiaperChange[]][] {
  const m = new Map<string, DiaperChange[]>();
  for (const r of sortDiapersDesc(list)) {
    const k = toISODate(new Date(ts(r)));
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.entries()];
}

export type OrderWarning = { kind: 'same-time' | 'close' | 'inserted'; message: string };

/**
 * Peringatan urutan waktu untuk catatan manual / edit (tidak memblokir penyimpanan).
 * - same-time: sudah ada pergantian dengan menit yang sama.
 * - close: berjarak kurang dari 5 menit dari pergantian lain.
 * - inserted: lebih awal dari pergantian terbaru, sehingga jeda catatan di sekitarnya ikut berubah.
 */
export function orderWarnings(list: DiaperChange[], candidate: { id?: string; changedAt: string }): OrderWarning[] {
  const t = Date.parse(candidate.changedAt);
  if (Number.isNaN(t)) return [];
  const others = list.filter((r) => r.id !== candidate.id);
  const out: OrderWarning[] = [];
  const minute = Math.floor(t / MINUTE);
  const fmt = (x: number) => format(new Date(x), 'd MMM HH.mm', { locale: localeId });
  const same = others.find((r) => Math.floor(ts(r) / MINUTE) === minute);
  if (same) out.push({ kind: 'same-time', message: `Sudah ada pergantian pada ${fmt(ts(same))}. Pastikan ini bukan catatan ganda.` });
  else {
    const near = others.find((r) => Math.abs(ts(r) - t) < CLOSE_GAP_MS);
    if (near) out.push({ kind: 'close', message: `Hanya berjarak ${Math.max(1, Math.round(Math.abs(ts(near) - t) / MINUTE))} menit dari pergantian ${fmt(ts(near))}.` });
  }
  const last = latestChange(others);
  if (last && t < ts(last))
    out.push({ kind: 'inserted', message: `Waktu ini lebih awal dari pergantian terakhir (${fmt(ts(last))}); catatan akan disisipkan di riwayat dan jeda di sekitarnya ikut berubah.` });
  return out;
}

/** "2 j 15 m", "45 m", "0 m". */
export function fmtGap(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '–';
  const total = Math.max(0, Math.round(ms / MINUTE));
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  if (d) return h ? `${d} hr ${h} j` : `${d} hr`;
  if (!h) return `${m} m`;
  return m ? `${h} j ${m} m` : `${h} j`;
}

export const fmtClock = (iso: string) => format(new Date(iso), 'HH.mm');
