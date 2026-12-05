/**
 * Logika modul tidur — fungsi murni, mudah diuji.
 *
 * Prinsip:
 *  - Semua perhitungan memakai timestamp sebenarnya (ms sejak epoch), bukan timer yang berjalan
 *    di layar. Hasilnya tetap benar setelah aplikasi ditutup, perangkat dimulai ulang, offline,
 *    atau sesi melewati tengah malam.
 *  - Sesi aktif (belum bangun) dihitung sampai `now`.
 *  - Interval yang tumpang-tindih digabung dulu (union) agar durasi tidak terhitung dua kali.
 *  - Statistik utama memakai jendela ROLLING 24 JAM: [now − 24 jam, now]; sesi yang memotong
 *    batas dipotong secara matematis.
 */
import { addDays, addWeeks, format, startOfDay, startOfWeek } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import type { SleepSession, SleepType } from '../../types';
import { ageParts } from '../../lib/dates';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Wake window lebih lama dari ini kemungkinan karena ada tidur yang tidak tercatat → tidak dirata-rata. */
export const LONG_WAKE_MS = 12 * HOUR;
/** Sesi aktif lebih lama dari ini kemungkinan lupa menekan "Bangun". */
export const STALE_ACTIVE_MS = 16 * HOUR;

export interface Interval {
  start: number;
  end: number;
}

const ts = (iso: string) => Date.parse(iso);

/** Interval sesi; sesi aktif berakhir di `now`. */
export function sessionInterval(s: SleepSession, now: number): Interval {
  const start = ts(s.startAt);
  const end = s.endAt ? ts(s.endAt) : now;
  return { start, end: Math.max(start, end) };
}

export function sessionDurationMs(s: SleepSession, now: number): number {
  const i = sessionInterval(s, now);
  return i.end - i.start;
}

/** Menggabungkan interval yang tumpang-tindih / bersinggungan. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** Panjang bagian interval yang berada di dalam [from, to]. */
export function clipMs(i: Interval, from: number, to: number): number {
  return Math.max(0, Math.min(i.end, to) - Math.max(i.start, from));
}

/** Total tidur di dalam [from, to] (union semua sesi, opsional disaring per jenis). */
export function sleepInRange(sessions: SleepSession[], from: number, to: number, now: number, type?: SleepType): number {
  const list = sessions.filter((s) => !type || s.type === type).map((s) => sessionInterval(s, now));
  return mergeIntervals(list).reduce((sum, i) => sum + clipMs(i, from, to), 0);
}

export function sortSessions(sessions: SleepSession[]): SleepSession[] {
  return [...sessions].sort((a, b) => ts(a.startAt) - ts(b.startAt));
}

export function activeSession(sessions: SleepSession[]): SleepSession | undefined {
  return sessions.find((s) => !s.endAt);
}

/* ───────────── Wake window ───────────── */

export interface WakeWindow {
  start: number;
  end: number;
  ms: number;
  /** Masih berjalan (anak sedang terjaga sekarang) */
  ongoing: boolean;
  /** Terlalu panjang — kemungkinan ada tidur yang tidak tercatat */
  suspect: boolean;
}

/**
 * Wake window = jeda dari waktu bangun satu sesi sampai mulai tidur sesi berikutnya.
 * Bila anak sedang terjaga, wake window terakhir berjalan sampai `now`.
 * Tidak pernah dicampur dengan durasi tidur.
 */
export function wakeWindows(sessions: SleepSession[], now: number): WakeWindow[] {
  const sorted = sortSessions(sessions);
  const out: WakeWindow[] = [];
  let lastEnd: number | null = null;
  for (const s of sorted) {
    const { start, end } = sessionInterval(s, now);
    if (lastEnd !== null && start > lastEnd) {
      const ms = start - lastEnd;
      out.push({ start: lastEnd, end: start, ms, ongoing: false, suspect: ms > LONG_WAKE_MS });
    }
    if (!s.endAt) {
      lastEnd = null; // sedang tidur: tidak ada wake window berjalan
      continue;
    }
    lastEnd = lastEnd === null ? end : Math.max(lastEnd, end);
  }
  if (lastEnd !== null && !activeSession(sessions) && now > lastEnd) {
    const ms = now - lastEnd;
    out.push({ start: lastEnd, end: now, ms, ongoing: true, suspect: ms > LONG_WAKE_MS });
  }
  return out;
}

/** Rata-rata wake window yang sudah selesai (tidak termasuk yang mencurigakan). */
export function averageWakeMs(windows: WakeWindow[], from = -Infinity, to = Infinity): number | null {
  const list = windows.filter((w) => !w.ongoing && !w.suspect && w.end > from && w.end <= to);
  if (!list.length) return null;
  return list.reduce((s, w) => s + w.ms, 0) / list.length;
}

/* ───────────── Status ───────────── */

export interface SleepStatus {
  state: 'asleep' | 'awake' | 'empty';
  active?: SleepSession;
  /** Sesi terakhir yang sudah selesai */
  last?: SleepSession;
  /** Durasi tidur sesi aktif sampai sekarang */
  activeMs?: number;
  /** Wake window yang sedang berjalan */
  currentWakeMs?: number;
  /** Sesi aktif sudah sangat lama — kemungkinan lupa menekan Bangun */
  staleActive: boolean;
}

export function sleepStatus(sessions: SleepSession[], now: number): SleepStatus {
  const active = activeSession(sessions);
  const done = sortSessions(sessions.filter((s) => s.endAt));
  const last = done.sort((a, b) => ts(a.endAt!) - ts(b.endAt!))[done.length - 1];
  if (active) {
    const activeMs = Math.max(0, now - ts(active.startAt));
    return { state: 'asleep', active, last, activeMs, staleActive: activeMs > STALE_ACTIVE_MS };
  }
  if (!last) return { state: 'empty', staleActive: false };
  return { state: 'awake', last, currentWakeMs: Math.max(0, now - ts(last.endAt!)), staleActive: false };
}

/* ───────────── Rolling 24 jam ───────────── */

export interface RollingStats {
  from: number;
  to: number;
  totalMs: number;
  siangMs: number;
  malamMs: number;
  sessionCount: number;
  averageMs: number | null;
  longestMs: number | null;
  averageWakeMs: number | null;
}

export function rollingStats(sessions: SleepSession[], now: number, hours = 24): RollingStats {
  const to = now;
  const from = now - hours * HOUR;
  const inWindow = sessions
    .map((s) => ({ s, ms: clipMs(sessionInterval(s, now), from, to) }))
    .filter((x) => x.ms > 0);
  const portions = inWindow.map((x) => x.ms);
  return {
    from,
    to,
    totalMs: sleepInRange(sessions, from, to, now),
    siangMs: sleepInRange(sessions, from, to, now, 'siang'),
    malamMs: sleepInRange(sessions, from, to, now, 'malam'),
    sessionCount: inWindow.length,
    averageMs: portions.length ? portions.reduce((a, b) => a + b, 0) / portions.length : null,
    longestMs: portions.length ? Math.max(...portions) : null,
    averageWakeMs: averageWakeMs(wakeWindows(sessions, now), from, to),
  };
}

/* ───────────── Rekomendasi AASM & target ───────────── */

export interface SleepRecommendation {
  label: string;
  minHours: number;
  maxHours: number;
}

/**
 * Rekomendasi durasi tidur per 24 jam (termasuk tidur siang) — American Academy of Sleep Medicine,
 * Paruthi S, dkk. J Clin Sleep Med 2016;12(6):785–786. Batas usia dalam bulan penuh.
 * AASM tidak memberi rekomendasi untuk bayi < 4 bulan.
 */
export const AASM_GROUPS: (SleepRecommendation & { fromMonths: number; toMonths: number })[] = [
  { fromMonths: 4, toMonths: 12, label: '4–12 bulan', minHours: 12, maxHours: 16 },
  { fromMonths: 12, toMonths: 36, label: '1–2 tahun', minHours: 11, maxHours: 14 },
  { fromMonths: 36, toMonths: 72, label: '3–5 tahun', minHours: 10, maxHours: 13 },
  { fromMonths: 72, toMonths: 156, label: '6–12 tahun', minHours: 9, maxHours: 12 },
  { fromMonths: 156, toMonths: 228, label: '13–18 tahun', minHours: 8, maxHours: 10 },
];
export const AASM_SOURCE =
  'American Academy of Sleep Medicine (AASM) — Paruthi S, dkk. Recommended Amount of Sleep for Pediatric Populations. J Clin Sleep Med 2016;12(6):785–786.';
export const DEFAULT_TARGET_HOURS = 14;

export function completedMonths(birthDate: string, atISODate: string): number {
  const p = ageParts(birthDate, atISODate);
  if (p.totalDays < 0) return -1;
  return p.years * 12 + p.months;
}

/** Kelompok rekomendasi yang berlaku saat ini (null bila belum/tidak tercakup AASM). */
export function sleepRecommendation(birthDate: string, atISODate: string): SleepRecommendation | null {
  const m = completedMonths(birthDate, atISODate);
  const g = AASM_GROUPS.find((x) => m >= x.fromMonths && m < x.toMonths);
  return g ? { label: g.label, minHours: g.minHours, maxHours: g.maxHours } : null;
}

export interface TargetInfo {
  hours: number;
  source: 'age' | 'custom' | 'default';
}

/**
 * Target aktif: titik tengah rekomendasi usia (bila dipilih & tersedia),
 * selain itu target pribadi orang tua, atau default 14 jam.
 */
export function effectiveTarget(rec: SleepRecommendation | null, useAge: boolean, customHours?: number): TargetInfo {
  if (useAge && rec) return { hours: (rec.minHours + rec.maxHours) / 2, source: 'age' };
  if (customHours !== undefined && customHours >= 4 && customHours <= 20) return { hours: customHours, source: 'custom' };
  return { hours: rec ? (rec.minHours + rec.maxHours) / 2 : DEFAULT_TARGET_HOURS, source: 'default' };
}

/** Persentase pencapaian (tidak dibatasi 100%) dan sisa menuju target. */
export function achievement(totalMs: number, targetHours: number): { percent: number; remainingMs: number } {
  const target = targetHours * HOUR;
  return { percent: target > 0 ? (totalMs / target) * 100 : 0, remainingMs: Math.max(0, target - totalMs) };
}

/* ───────────── Seri grafik ───────────── */

export interface DayPoint {
  key: string;
  label: string;
  siang: number; // jam
  malam: number; // jam
  total: number; // jam
  wakeAvg: number | null; // jam
}

/** Total tidur per hari kalender (dipotong di batas hari) — hanya untuk grafik riwayat. */
export function dailySeries(sessions: SleepSession[], now: number, days: number): DayPoint[] {
  const windows = wakeWindows(sessions, now);
  const today = startOfDay(new Date(now));
  const out: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const from = d.getTime();
    const to = Math.min(addDays(d, 1).getTime(), now);
    const siang = sleepInRange(sessions, from, to, now, 'siang') / HOUR;
    const malam = sleepInRange(sessions, from, to, now, 'malam') / HOUR;
    const wake = averageWakeMs(windows, from, to);
    out.push({
      key: format(d, 'yyyy-MM-dd'),
      label: format(d, 'd/M'),
      siang,
      malam,
      total: sleepInRange(sessions, from, to, now) / HOUR,
      wakeAvg: wake === null ? null : wake / HOUR,
    });
  }
  return out;
}

/** Rata-rata tidur per hari dalam tiap minggu (Senin–Minggu); minggu berjalan dihitung sampai `now`. */
export function weeklySeries(sessions: SleepSession[], now: number, weeks: number): DayPoint[] {
  const windows = wakeWindows(sessions, now);
  const thisWeek = startOfWeek(new Date(now), { weekStartsOn: 1 });
  const out: DayPoint[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const w = addWeeks(thisWeek, -i);
    const from = w.getTime();
    const to = Math.min(addWeeks(w, 1).getTime(), now);
    const daysCovered = Math.max((to - from) / DAY, 1 / 24);
    const perDay = (ms: number) => ms / HOUR / daysCovered;
    const wake = averageWakeMs(windows, from, to);
    out.push({
      key: format(w, 'yyyy-MM-dd'),
      label: format(w, 'd MMM', { locale: localeId }),
      siang: perDay(sleepInRange(sessions, from, to, now, 'siang')),
      malam: perDay(sleepInRange(sessions, from, to, now, 'malam')),
      total: perDay(sleepInRange(sessions, from, to, now)),
      wakeAvg: wake === null ? null : wake / HOUR,
    });
  }
  return out;
}

/** Potongan sesi di dalam satu hari kalender, dalam persen lebar (0–100) — untuk timeline 24 jam. */
export function daySegments(sessions: SleepSession[], dayStart: number, now: number): { left: number; width: number; type: SleepType; active: boolean }[] {
  const dayEnd = dayStart + DAY;
  return sessions
    .map((s) => ({ s, i: sessionInterval(s, now) }))
    .filter(({ i }) => i.end > dayStart && i.start < dayEnd)
    .map(({ s, i }) => {
      const a = Math.max(i.start, dayStart);
      const b = Math.min(i.end, dayEnd);
      return { left: ((a - dayStart) / DAY) * 100, width: ((b - a) / DAY) * 100, type: s.type, active: !s.endAt };
    });
}

/** Tebakan jenis tidur dari jam mulai: 18.00–05.59 = malam. Dapat diubah pengguna. */
export function guessSleepType(at: Date): SleepType {
  const h = at.getHours();
  return h >= 18 || h < 6 ? 'malam' : 'siang';
}

/** "2 j 15 m", "45 m", "0 m". */
export function fmtDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '–';
  const total = Math.max(0, Math.round(ms / MINUTE));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} m`;
  return m ? `${h} j ${m} m` : `${h} j`;
}

export function fmtClock(iso: string | number | undefined): string {
  if (iso === undefined) return '–';
  return format(new Date(iso), 'HH.mm');
}
