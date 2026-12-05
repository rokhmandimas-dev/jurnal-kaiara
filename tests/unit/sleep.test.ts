import { describe, expect, it } from 'vitest';
import type { SleepSession } from '../../src/types';
import {
  achievement,
  dailySeries,
  effectiveTarget,
  guessSleepType,
  HOUR,
  MINUTE,
  rollingStats,
  sessionDurationMs,
  sleepInRange,
  sleepRecommendation,
  sleepStatus,
  wakeWindows,
} from '../../src/features/sleep/logic';
import { validateSleep } from '../../src/lib/validation';

const stamp = '2026-12-01T00:00:00.000Z';
/** Waktu lokal → ISO (semua tes memakai waktu lokal agar sama dengan perilaku di perangkat). */
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const t = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
let n = 0;
const ses = (start: string, end?: string, type: SleepSession['type'] = 'siang'): SleepSession => ({
  id: `s${++n}`,
  startAt: start,
  endAt: end,
  type,
  createdAt: stamp,
  updatedAt: stamp,
});

describe('durasi tidur & wake window', () => {
  it('menghitung durasi sesi dari timestamp', () => {
    expect(sessionDurationMs(ses(at(5, 9), at(5, 10, 30)), t(5, 12))).toBe(90 * MINUTE);
  });

  it('sesi melewati tengah malam dihitung utuh', () => {
    const s = ses(at(4, 22), at(5, 5), 'malam');
    expect(sessionDurationMs(s, t(5, 12))).toBe(7 * HOUR);
    // terbagi benar ke dua hari kalender untuk grafik harian
    const days = dailySeries([s], t(5, 12), 2);
    expect(days[0].malam).toBeCloseTo(2, 5); // 22.00–24.00
    expect(days[1].malam).toBeCloseTo(5, 5); // 00.00–05.00
  });

  it('wake window = bangun sampai mulai tidur berikutnya (contoh 07.00 → 09.00 = 2 jam)', () => {
    const list = [ses(at(5, 1), at(5, 7), 'malam'), ses(at(5, 9), at(5, 10))];
    const w = wakeWindows(list, t(5, 10));
    expect(w).toHaveLength(1);
    expect(w[0].ms).toBe(2 * HOUR);
    expect(w[0].ongoing).toBe(false);
  });

  it('wake window berjalan saat terjaga dan berhenti saat mulai tidur', () => {
    const awake = [ses(at(5, 1), at(5, 7), 'malam')];
    expect(sleepStatus(awake, t(5, 8, 15)).currentWakeMs).toBe(75 * MINUTE);
    const ww = wakeWindows(awake, t(5, 8, 15));
    expect(ww[0]).toMatchObject({ ongoing: true, ms: 75 * MINUTE });

    const asleep = [...awake, ses(at(5, 9))];
    const st = sleepStatus(asleep, t(5, 9, 30));
    expect(st.state).toBe('asleep');
    expect(st.currentWakeMs).toBeUndefined();
    expect(wakeWindows(asleep, t(5, 9, 30)).some((w) => w.ongoing)).toBe(false);
  });

  it('wake window tidak dicampur dengan durasi tidur', () => {
    const list = [ses(at(5, 1), at(5, 7), 'malam'), ses(at(5, 9), at(5, 10))];
    const r = rollingStats(list, t(5, 10));
    expect(r.totalMs).toBe(7 * HOUR);
    expect(r.averageWakeMs).toBe(2 * HOUR);
  });

  it('wake window sangat panjang (kemungkinan tidur tak tercatat) tidak dirata-rata', () => {
    const list = [ses(at(4, 1), at(4, 2)), ses(at(4, 16), at(4, 17)), ses(at(4, 19), at(4, 20))];
    const w = wakeWindows(list, t(4, 21));
    expect(w.find((x) => x.ms === 14 * HOUR)?.suspect).toBe(true);
    expect(rollingStats(list, t(4, 21)).averageWakeMs).toBe(2 * HOUR);
  });
});

describe('sesi belum selesai & aplikasi dibuka kembali', () => {
  it('sesi aktif dihitung sampai sekarang (tanpa timer)', () => {
    const list = [ses(at(5, 20), undefined, 'malam')];
    // aplikasi "ditutup" lalu dibuka 6 jam 40 menit kemudian — cukup hitung ulang dengan now baru
    const st = sleepStatus(list, t(6, 2, 40));
    expect(st.state).toBe('asleep');
    expect(st.activeMs).toBe(6 * HOUR + 40 * MINUTE);
    expect(rollingStats(list, t(6, 2, 40)).totalMs).toBe(6 * HOUR + 40 * MINUTE);
  });

  it('menandai sesi aktif yang sangat lama (lupa menekan Bangun)', () => {
    const list = [ses(at(5, 20), undefined, 'malam')];
    expect(sleepStatus(list, t(6, 6)).staleActive).toBe(false);
    expect(sleepStatus(list, t(6, 13)).staleActive).toBe(true);
  });

  it('hasil rolling 24 jam berubah sesuai waktu buka kembali', () => {
    const list = [ses(at(5, 13), at(5, 15))];
    expect(rollingStats(list, t(5, 16)).totalMs).toBe(2 * HOUR);
    // dibuka lagi keesokan harinya pukul 14.00 → hanya 14.00–15.00 masih di dalam rentang
    expect(rollingStats(list, t(6, 14)).totalMs).toBe(1 * HOUR);
    // dua hari kemudian → sudah di luar rentang
    expect(rollingStats(list, t(7, 16)).totalMs).toBe(0);
  });
});

describe('rolling 24 hours', () => {
  // Contoh dari spesifikasi: sekarang 15.00 → rentang kemarin 15.00 s.d. hari ini 15.00
  const list = [
    ses(at(4, 14), at(4, 16)), // memotong batas awal → hanya 15.00–16.00 (1 jam)
    ses(at(4, 20), at(4, 23), 'malam'), // 3 jam
    ses(at(5, 2), at(5, 5), 'malam'), // 3 jam
    ses(at(5, 10), at(5, 12)), // 2 jam
  ];

  it('hanya menghitung bagian yang berada di dalam rentang', () => {
    const r = rollingStats(list, t(5, 15));
    expect(r.from).toBe(t(4, 15));
    expect(r.to).toBe(t(5, 15));
    expect(r.totalMs).toBe(9 * HOUR);
    expect(r.malamMs).toBe(6 * HOUR);
    expect(r.siangMs).toBe(3 * HOUR);
    expect(r.sessionCount).toBe(4);
    expect(r.longestMs).toBe(3 * HOUR);
    expect(r.averageMs).toBe(2.25 * HOUR);
  });

  it('bukan penjumlahan per tanggal kalender', () => {
    const calendarToday = sleepInRange(list, t(5, 0), t(5, 15), t(5, 15));
    expect(calendarToday).toBe(5 * HOUR);
    expect(rollingStats(list, t(5, 15)).totalMs).not.toBe(calendarToday);
  });

  it('sesi yang memotong batas akhir (sedang berjalan) dipotong di "sekarang"', () => {
    const withActive = [...list, ses(at(5, 14))];
    expect(rollingStats(withActive, t(5, 15)).totalMs).toBe(10 * HOUR);
    // sesi yang selesai setelah titik hitung juga dipotong
    expect(sleepInRange([ses(at(5, 14), at(5, 17))], t(4, 15), t(5, 15), t(5, 18))).toBe(1 * HOUR);
  });

  it('sesi yang tumpang-tindih tidak terhitung dua kali', () => {
    const dup = [ses(at(5, 10), at(5, 12)), ses(at(5, 11), at(5, 13))];
    expect(rollingStats(dup, t(5, 15)).totalMs).toBe(3 * HOUR);
  });
});

describe('target & persentase', () => {
  it('rumus total / target × 100, tidak dibatasi 100%', () => {
    expect(achievement(12 * HOUR, 14).percent).toBeCloseTo(85.714, 2);
    expect(achievement(12 * HOUR, 14).remainingMs).toBe(2 * HOUR);
    expect(achievement(15 * HOUR, 14).percent).toBeCloseTo(107.14, 1);
    expect(achievement(15 * HOUR, 14).remainingMs).toBe(0);
  });

  it('rekomendasi AASM mengikuti usia (lahir 3 Juni 2026)', () => {
    const birth = '2026-06-03';
    expect(sleepRecommendation(birth, '2026-09-02')).toBeNull(); // < 4 bulan
    expect(sleepRecommendation(birth, '2026-10-03')).toMatchObject({ minHours: 12, maxHours: 16 }); // tepat 4 bulan
    expect(sleepRecommendation(birth, '2026-12-05')).toMatchObject({ label: '4–12 bulan', minHours: 12, maxHours: 16 });
    expect(sleepRecommendation(birth, '2027-06-02')).toMatchObject({ minHours: 12, maxHours: 16 }); // 11 bulan 30 hari
    expect(sleepRecommendation(birth, '2027-06-03')).toMatchObject({ label: '1–2 tahun', minHours: 11, maxHours: 14 });
    expect(sleepRecommendation(birth, '2029-06-03')).toMatchObject({ label: '3–5 tahun', minHours: 10, maxHours: 13 });
    expect(sleepRecommendation(birth, '2032-06-03')).toMatchObject({ minHours: 9, maxHours: 12 });
    expect(sleepRecommendation(birth, '2039-06-03')).toMatchObject({ minHours: 8, maxHours: 10 });
  });

  it('target default 14 jam untuk Kaiara sekarang; dapat diganti target pribadi', () => {
    const rec = sleepRecommendation('2026-06-03', '2026-12-05');
    expect(effectiveTarget(rec, true)).toEqual({ hours: 14, source: 'age' });
    expect(effectiveTarget(rec, false, 13)).toEqual({ hours: 13, source: 'custom' });
    expect(effectiveTarget(rec, true, 13)).toEqual({ hours: 14, source: 'age' });
    // target otomatis berubah saat masuk kelompok usia berikutnya
    expect(effectiveTarget(sleepRecommendation('2026-06-03', '2027-06-03'), true).hours).toBe(12.5);
    // di bawah 4 bulan tidak ada rekomendasi → target pribadi / default
    expect(effectiveTarget(null, true)).toEqual({ hours: 14, source: 'default' });
    expect(effectiveTarget(null, true, 15)).toEqual({ hours: 15, source: 'custom' });
  });
});

describe('validasi sesi tidur', () => {
  const now = t(5, 15);
  it('menerima sesi valid dan sesi aktif', () => {
    expect(validateSleep(ses(at(5, 1), at(5, 7), 'malam'), now).ok).toBe(true);
    expect(validateSleep(ses(at(5, 14)), now).ok).toBe(true);
  });
  it('menolak bangun sebelum tidur, masa depan, dan sesi > 24 jam', () => {
    expect(validateSleep(ses(at(5, 7), at(5, 6)), now).ok).toBe(false);
    expect(validateSleep(ses(at(5, 18)), now).ok).toBe(false);
    expect(validateSleep(ses(at(3, 1), at(5, 1)), now).ok).toBe(false);
    expect(validateSleep({ ...ses(at(5, 1), at(5, 2)), type: 'sore' }, now).ok).toBe(false);
    expect(validateSleep({ ...ses(at(5, 1), at(5, 2)), startAt: 'kemarin' }, now).ok).toBe(false);
  });
  it('menebak jenis tidur dari jam mulai', () => {
    expect(guessSleepType(new Date(2026, 11, 5, 19))).toBe('malam');
    expect(guessSleepType(new Date(2026, 11, 5, 3))).toBe('malam');
    expect(guessSleepType(new Date(2026, 11, 5, 13))).toBe('siang');
  });
});
