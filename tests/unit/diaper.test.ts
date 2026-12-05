// @vitest-environment node
// Zona waktu lokal Indonesia agar perhitungan "hari ini" & tengah malam memakai tanggal lokal (bukan UTC).
process.env.TZ = 'Asia/Jakarta';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db';
import { ValidationError } from '../../src/db/repo';
import { validateDiaper } from '../../src/lib/validation';
import {
  averageGapMs,
  countToday,
  dailyCounts,
  fmtGap,
  gaps,
  gapsById,
  groupByDay,
  HOUR,
  latestChange,
  MINUTE,
  orderWarnings,
  sortDiapersAsc,
  sortDiapersDesc,
  timeSinceLast,
  urineDistribution,
  weeklyCounts,
} from '../../src/features/diaper/logic';
import { deleteDiaper, saveDiaper } from '../../src/features/diaper/repo';
import type { DiaperChange, UrineLevel } from '../../src/types';

/** Waktu lokal WIB → ms. */
const wib = (s: string) => Date.parse(`${s}+07:00`);
const stamp = '2026-12-01T00:00:00.000Z';
const rec = (id: string, local: string, urine: UrineLevel = 'sedang', createdAt = stamp): DiaperChange => ({
  id,
  changedAt: new Date(wib(local)).toISOString(),
  urine,
  createdAt,
  updatedAt: createdAt,
});

describe('validasi pergantian popok', () => {
  const now = wib('2026-12-05T12:00');
  const base = { id: 'd1', changedAt: new Date(wib('2026-12-05T10:00')).toISOString(), urine: 'sedikit', createdAt: stamp, updatedAt: stamp };

  it('empat tingkat pipis diterima', () => {
    for (const u of ['tidak_ada', 'sedikit', 'sedang', 'banyak']) expect(validateDiaper({ ...base, urine: u }, now).ok).toBe(true);
  });

  it('tingkat pipis wajib dipilih (tanpa nilai bawaan) dan nilai asing ditolak', () => {
    for (const u of [undefined, '', null, 'basah', 3]) {
      const r = validateDiaper({ ...base, urine: u }, now);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.urine).toBeTruthy();
    }
  });

  it('timestamp wajib berisi tanggal + jam lengkap', () => {
    for (const t of [undefined, '', '10:00', '2026-12-05', 'kemarin', '2026-13-40T10:00:00Z']) expect(validateDiaper({ ...base, changedAt: t }, now).ok).toBe(false);
    const r = validateDiaper({ ...base, changedAt: '2026-12-05T03:00:00.000Z' }, now);
    expect(r.ok && r.value.changedAt).toBe('2026-12-05T03:00:00.000Z');
  });

  it('waktu di masa depan ditolak (toleransi 5 menit hanya untuk jam perangkat/restore)', () => {
    expect(validateDiaper({ ...base, changedAt: new Date(now + HOUR).toISOString() }, now).ok).toBe(false);
    expect(validateDiaper({ ...base, changedAt: new Date(now + 2 * MINUTE).toISOString() }, now).ok).toBe(true);
  });

  it('catatan opsional, dibatasi panjangnya', () => {
    expect(validateDiaper({ ...base, notes: 'ruam sedikit' }, now).ok).toBe(true);
    expect(validateDiaper({ ...base, notes: 'x'.repeat(5000) }, now).ok).toBe(false);
  });
});

describe('perhitungan Jurnal Popok', () => {
  const list = [
    rec('a', '2026-12-04T21:00', 'banyak'),
    rec('b', '2026-12-04T23:30', 'sedang'),
    rec('c', '2026-12-05T02:15', 'sedikit'), // melewati tengah malam
    rec('d', '2026-12-05T06:00', 'tidak_ada'),
    rec('e', '2026-12-05T09:30', 'sedang'),
  ];
  const now = wib('2026-12-05T11:00');

  it('waktu sejak pergantian terakhir = now − timestamp terbaru (tidak pernah negatif)', () => {
    expect(timeSinceLast(list, now)).toBe(90 * MINUTE);
    expect(timeSinceLast(list, wib('2026-12-05T09:00'))).toBe(0); // jam perangkat mundur
    expect(timeSinceLast([], now)).toBeNull();
    // tetap benar walau "aplikasi ditutup" lama: murni dari timestamp
    expect(timeSinceLast(list, wib('2026-12-06T09:30'))).toBe(24 * HOUR);
  });

  it('jumlah hari ini memakai tanggal lokal: 00.00 sampai sekarang', () => {
    expect(countToday(list, now)).toBe(3); // c, d, e (a & b kemarin)
    expect(countToday(list, wib('2026-12-04T23:59'))).toBe(2);
    expect(countToday(list, wib('2026-12-05T00:00'))).toBe(0); // tepat tengah malam: hari baru
    expect(countToday(list, wib('2026-12-05T05:00'))).toBe(1); // catatan "masa depan" relatif now tidak dihitung
  });

  it('jeda antarcatatan berurutan, termasuk melewati tengah malam', () => {
    expect(gaps(list).map((g) => g.ms / MINUTE)).toEqual([150, 165, 225, 210]);
    const byId = gapsById(list);
    expect(byId.get('a')).toBeNull();
    expect(byId.get('c')).toBe(165 * MINUTE);
  });

  it('rata-rata jeda hanya dari jeda valid; rentang waktu dipertimbangkan', () => {
    expect(averageGapMs(list).avg).toBe(((150 + 165 + 225 + 210) / 4) * MINUTE);
    expect(averageGapMs(list, wib('2026-12-05T00:00'), now)).toEqual({ avg: ((165 + 225 + 210) / 3) * MINUTE, count: 3 });
    expect(averageGapMs([]).avg).toBeNull();
    expect(averageGapMs([list[0]]).avg).toBeNull();
    // jeda > 24 jam (lupa mencatat) dan duplikat (0) tidak ikut rata-rata
    const withHole = [...list, rec('f', '2026-12-07T09:30'), rec('g', '2026-12-07T09:30', 'sedang', '2026-12-07T02:31:00.000Z')];
    expect(averageGapMs(withHole)).toEqual({ avg: ((150 + 165 + 225 + 210) / 4) * MINUTE, count: 4 });
  });

  it('distribusi empat tingkat pipis (jumlah & persentase)', () => {
    const d = urineDistribution(list);
    expect(d.map((x) => [x.level, x.count, x.percent])).toEqual([
      ['tidak_ada', 1, 20],
      ['sedikit', 1, 20],
      ['sedang', 2, 40],
      ['banyak', 1, 20],
    ]);
    expect(urineDistribution([]).every((x) => x.count === 0 && x.percent === 0)).toBe(true);
  });

  it('jumlah harian 14 hari & mingguan memakai tanggal lokal', () => {
    const daily = dailyCounts(list, now, 14);
    expect(daily).toHaveLength(14);
    expect(daily.at(-1)).toMatchObject({ key: '2026-12-05', count: 3 });
    expect(daily.at(-2)).toMatchObject({ key: '2026-12-04', count: 2 });
    expect(daily.slice(0, -2).every((x) => x.count === 0)).toBe(true);
    const weekly = weeklyCounts(list, now, 2); // 5 Des 2026 = Sabtu; minggu dimulai Senin 30 Nov
    expect(weekly.at(-1)).toMatchObject({ key: '2026-11-30', count: 5 });
    expect(weekly.at(-1)!.perDay).toBeCloseTo(5 / 6);
  });

  it('timestamp sama: urutan stabil, jeda 0, tidak negatif', () => {
    const same = [rec('y', '2026-12-05T08:00', 'sedikit', '2026-12-05T01:01:00.000Z'), rec('x', '2026-12-05T08:00', 'banyak', '2026-12-05T01:00:00.000Z')];
    expect(sortDiapersAsc(same).map((r) => r.id)).toEqual(['x', 'y']); // dibuat lebih dulu = lebih awal
    expect(sortDiapersDesc(same).map((r) => r.id)).toEqual(['y', 'x']);
    expect(latestChange(same)!.id).toBe('y');
    expect(gaps(same)[0].ms).toBe(0);
    expect(averageGapMs(same).avg).toBeNull();
  });

  it('riwayat diurutkan terbaru dulu dan dikelompokkan per tanggal lokal', () => {
    const shuffled = [list[3], list[0], list[4], list[2], list[1]];
    expect(sortDiapersDesc(shuffled).map((r) => r.id)).toEqual(['e', 'd', 'c', 'b', 'a']);
    const g = groupByDay(shuffled);
    expect(g.map(([k, v]) => [k, v.map((r) => r.id)])).toEqual([
      ['2026-12-05', ['e', 'd', 'c']],
      ['2026-12-04', ['b', 'a']],
    ]);
  });

  it('peringatan urutan untuk catatan manual', () => {
    expect(orderWarnings(list, { changedAt: new Date(wib('2026-12-05T10:30')).toISOString() })).toEqual([]);
    expect(orderWarnings(list, { changedAt: new Date(wib('2026-12-05T09:30')).toISOString() }).map((w) => w.kind)).toEqual(['same-time']);
    expect(orderWarnings(list, { changedAt: new Date(wib('2026-12-05T09:33')).toISOString() }).map((w) => w.kind)).toEqual(['close']);
    expect(orderWarnings(list, { changedAt: new Date(wib('2026-12-05T04:00')).toISOString() }).map((w) => w.kind)).toEqual(['inserted']);
    // saat edit, catatan itu sendiri tidak dibandingkan dengan dirinya
    expect(orderWarnings(list, { id: 'e', changedAt: list[4].changedAt })).toEqual([]);
  });

  it('format jeda', () => {
    expect(fmtGap(45 * MINUTE)).toBe('45 m');
    expect(fmtGap(2 * HOUR + 15 * MINUTE)).toBe('2 j 15 m');
    expect(fmtGap(26 * HOUR)).toBe('1 hr 2 j');
    expect(fmtGap(-5)).toBe('0 m');
    expect(fmtGap(null)).toBe('–');
  });
});

describe('penyimpanan Jurnal Popok (IndexedDB)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('simpan, edit, hapus', async () => {
    const now = wib('2026-12-05T12:00');
    const saved = await saveDiaper({ changedAt: new Date(wib('2026-12-05T11:58:31')).toISOString(), urine: 'banyak' }, now);
    expect(await db.diapers.get(saved.id)).toMatchObject({ urine: 'banyak', changedAt: '2026-12-05T04:58:31.000Z' }); // detik asli tersimpan
    const edited = await saveDiaper({ id: saved.id, createdAt: saved.createdAt, changedAt: saved.changedAt, urine: 'sedikit', notes: 'koreksi' }, now);
    expect(edited.createdAt).toBe(saved.createdAt);
    expect(await db.diapers.count()).toBe(1);
    expect(await db.diapers.get(saved.id)).toMatchObject({ urine: 'sedikit', notes: 'koreksi' });
    await deleteDiaper(saved.id);
    expect(await db.diapers.count()).toBe(0);
  });

  it('catatan manual di masa lalu (mis. kemarin) tersimpan; masa depan ditolak secara ketat', async () => {
    const now = wib('2026-12-05T12:00');
    await saveDiaper({ changedAt: new Date(wib('2026-12-04T22:10')).toISOString(), urine: 'tidak_ada' }, now);
    expect(await db.diapers.count()).toBe(1);
    await expect(saveDiaper({ changedAt: new Date(now + MINUTE).toISOString(), urine: 'sedang' }, now)).rejects.toBeInstanceOf(ValidationError);
    await expect(saveDiaper({ changedAt: new Date(now + HOUR).toISOString(), urine: 'sedang' }, now)).rejects.toThrow(/masa depan/);
    expect(await db.diapers.count()).toBe(1);
  });

  it('tanpa tingkat pipis tidak tersimpan', async () => {
    await expect(saveDiaper({ changedAt: new Date().toISOString(), urine: '' })).rejects.toThrow(/tingkat pipis/i);
    expect(await db.diapers.count()).toBe(0);
  });

  it('timestamp sama boleh disimpan (dua catatan terpisah)', async () => {
    const at = new Date(Date.now() - HOUR).toISOString();
    await saveDiaper({ changedAt: at, urine: 'sedikit' });
    await saveDiaper({ changedAt: at, urine: 'banyak' });
    expect(await db.diapers.count()).toBe(2);
  });

  it('tidak membuat atau mengubah catatan Jurnal BAB', async () => {
    await saveDiaper({ changedAt: new Date(Date.now() - HOUR).toISOString(), urine: 'banyak', notes: 'ada BAB juga' });
    expect(await db.stools.count()).toBe(0);
  });
});
