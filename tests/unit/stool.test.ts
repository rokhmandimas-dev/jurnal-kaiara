// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db';
import { deleteRecord, saveRecord } from '../../src/db/repo';
import { validateStool } from '../../src/lib/validation';
import { concernReasons, dailyFrequency, foodObservations, weeklyFrequency } from '../../src/features/stool/logic';
import type { MealEntry, MediaRecord, StoolRecord } from '../../src/types';

const stamp = '2026-12-01T00:00:00.000Z';
const base = {
  id: 'st1',
  date: '2026-12-01',
  time: '08:15',
  color: 'kuning',
  texture: 'lembek',
  hasMucus: false,
  hasBlood: false,
  unusualOdor: false,
  straining: false,
  difficulty: false,
  mediaIds: [],
  createdAt: stamp,
  updatedAt: stamp,
};
const rec = (over: Partial<StoolRecord>): StoolRecord => ({ ...(base as StoolRecord), ...over });
const photo = (id: string, text: string): MediaRecord => ({
  id,
  kind: 'image',
  mime: 'image/jpeg',
  name: `${id}.jpg`,
  size: text.length,
  createdAt: stamp,
  blob: new Blob([text], { type: 'image/jpeg' }),
});

describe('validasi Jurnal BAB', () => {
  it('menerima catatan valid', () => {
    const r = validateStool(base);
    expect(r.ok).toBe(true);
  });
  it('warna & tekstur wajib dan harus dari daftar', () => {
    expect(validateStool({ ...base, color: '' }).ok).toBe(false);
    expect(validateStool({ ...base, color: 'ungu' }).ok).toBe(false);
    expect(validateStool({ ...base, texture: undefined }).ok).toBe(false);
    expect(validateStool({ ...base, texture: 'berbusa' }).ok).toBe(false);
    for (const c of ['kuning', 'cokelat', 'hijau', 'oranye', 'merah', 'hitam', 'putih_pucat', 'lainnya'])
      expect(validateStool({ ...base, color: c }).ok).toBe(true);
    for (const t of ['cair', 'lembek', 'pasta', 'lunak_berbentuk', 'padat', 'keras', 'lainnya'])
      expect(validateStool({ ...base, texture: t }).ok).toBe(true);
  });
  it('keterangan hanya disimpan untuk pilihan "lainnya"', () => {
    const a = validateStool({ ...base, color: 'lainnya', colorNote: 'kehijauan' });
    expect(a.ok && a.value.colorNote).toBe('kehijauan');
    const b = validateStool({ ...base, color: 'kuning', colorNote: 'abaikan' });
    expect(b.ok && b.value.colorNote).toBeUndefined();
  });
  it('tanggal wajib, valid, dan bukan masa depan; volume & boolean divalidasi', () => {
    expect(validateStool({ ...base, date: '' }).ok).toBe(false);
    expect(validateStool({ ...base, date: '2026-13-40' }).ok).toBe(false);
    expect(validateStool({ ...base, date: '2999-01-01' }).ok).toBe(false);
    expect(validateStool({ ...base, time: '25:00' }).ok).toBe(false);
    expect(validateStool({ ...base, volume: 'raksasa' }).ok).toBe(false);
    expect(validateStool({ ...base, volume: 'banyak' }).ok).toBe(true);
    expect(validateStool({ ...base, hasBlood: 'ya' }).ok).toBe(false);
  });
  it('peringatan netral untuk putih/pucat, hitam, merah, dan darah', () => {
    expect(concernReasons({ color: 'kuning', hasBlood: false })).toEqual([]);
    expect(concernReasons({ color: 'putih_pucat', hasBlood: false })).toHaveLength(1);
    expect(concernReasons({ color: 'hitam', hasBlood: false })).toHaveLength(1);
    expect(concernReasons({ color: 'cokelat', hasBlood: true })).toHaveLength(1);
  });
});

describe('penyimpanan BAB + foto (IndexedDB)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('menyimpan foto sebagai Blob dan merelasikannya ke catatan', async () => {
    const saved = await saveRecord(db.stools, { ...base, id: undefined, mediaIds: [] } as never, validateStool, {
      added: [photo('p1', 'foto-bab')],
      removed: [],
    });
    expect(saved.mediaIds).toEqual(['p1']);
    const m = await db.media.get('p1');
    expect(m?.blob).toBeInstanceOf(Blob);
    expect(await new Response(m!.blob).text()).toBe('foto-bab');
    expect((await db.stools.get(saved.id))?.mediaIds).toEqual(['p1']);
  });

  it('edit: ganti foto menghapus foto lama; data lain ikut berubah', async () => {
    const s = await saveRecord(db.stools, { ...base, id: undefined } as never, validateStool, { added: [photo('p1', 'a')], removed: [] });
    const e = await saveRecord(db.stools, { ...s, color: 'hijau' }, validateStool, { added: [photo('p2', 'b')], removed: ['p1'] });
    expect(e.color).toBe('hijau');
    expect(e.mediaIds).toEqual(['p2']);
    expect(e.createdAt).toBe(s.createdAt);
    expect(await db.media.get('p1')).toBeUndefined();
    expect(await db.media.get('p2')).toBeDefined();
  });

  it('data tidak valid tidak tersimpan sama sekali (termasuk fotonya)', async () => {
    await expect(
      saveRecord(db.stools, { ...base, id: undefined, color: '' } as never, validateStool, { added: [photo('p9', 'x')], removed: [] }),
    ).rejects.toThrow();
    expect(await db.stools.count()).toBe(0);
    expect(await db.media.get('p9')).toBeUndefined();
  });

  it('hapus catatan ikut menghapus fotonya', async () => {
    const s = await saveRecord(db.stools, { ...base, id: undefined } as never, validateStool, { added: [photo('p1', 'a')], removed: [] });
    await deleteRecord(db.stools, s.id);
    expect(await db.stools.get(s.id)).toBeUndefined();
    expect(await db.media.count()).toBe(0);
  });
});

describe('statistik frekuensi', () => {
  const list = [
    rec({ id: 'a', date: '2026-12-01' }),
    rec({ id: 'b', date: '2026-12-01' }),
    rec({ id: 'c', date: '2026-12-03' }),
    rec({ id: 'd', date: '2026-11-25' }),
  ];
  it('per hari', () => {
    const f = dailyFrequency(list, '2026-12-03', 3);
    expect(f.map((x) => [x.key, x.count])).toEqual([
      ['2026-12-01', 2],
      ['2026-12-02', 0],
      ['2026-12-03', 1],
    ]);
  });
  it('per minggu (Senin–Minggu), minggu berjalan dibagi hari yang sudah lewat', () => {
    // 3 Des 2026 = Kamis → minggu ini 30 Nov–3 Des (4 hari)
    const w = weeklyFrequency(list, '2026-12-03', 2);
    expect(w[1]).toMatchObject({ key: '2026-11-30', count: 3 });
    expect(w[1].perDay).toBeCloseTo(0.75);
    expect(w[0]).toMatchObject({ key: '2026-11-23', count: 1 });
    expect(w[0].perDay).toBeCloseTo(1 / 7);
  });
});

describe('integrasi MPASI (korelasi waktu, bukan sebab-akibat)', () => {
  const meal = (id: string, date: string, names: string[], reaction?: string): MealEntry => ({
    id,
    date,
    mealType: 'Makan pagi',
    menu: names.join(' '),
    ingredients: names.map((name) => ({ name, category: 'buah' as const })),
    reaction,
    mediaIds: [],
    createdAt: stamp,
    updatedAt: stamp,
  });
  it('membandingkan BAB sebelum dan sesudah makanan baru pertama kali', () => {
    const meals = [meal('m1', '2026-11-20', ['Pisang']), meal('m2', '2026-11-25', ['Alpukat'], 'ruam ringan')];
    const stools = [
      rec({ id: 's1', date: '2026-11-23', color: 'kuning' }),
      rec({ id: 's2', date: '2026-11-24', color: 'kuning' }),
      rec({ id: 's3', date: '2026-11-25', color: 'hijau', hasMucus: true }),
      rec({ id: 's4', date: '2026-11-26', color: 'hijau' }),
    ];
    const obs = foodObservations(meals, stools);
    const alpukat = obs.find((o) => o.food === 'Alpukat')!;
    expect(alpukat.firstDate).toBe('2026-11-25');
    expect(alpukat.reactionDates).toEqual(['2026-11-25']);
    expect(alpukat.before.count).toBe(2);
    expect(alpukat.after.count).toBe(2);
    expect(alpukat.comparable).toBe(true);
    expect(alpukat.changes).toContain('warna baru tercatat');
    expect(alpukat.changes).toContain('catatan lendir');
    const pisang = obs.find((o) => o.food === 'Pisang')!;
    expect(pisang.comparable).toBe(false); // tidak ada catatan BAB di sekitar tanggal itu
    expect(pisang.changes).toEqual([]);
  });
});
