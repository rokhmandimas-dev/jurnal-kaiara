// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import JSZip from 'jszip';
import { db } from '../../src/db';
import { DB_VERSION, JurnalDB } from '../../src/db/schema';
import { SETTING_KEYS } from '../../src/db/settings';
import { applyBackup, createBackup, estimateBackup, readBackup } from '../../src/features/backup/backup';
import type { DiaperChange, MediaRecord, SleepSession, StoolRecord } from '../../src/types';

const stamp = '2026-12-01T00:00:00.000Z';
const diaper = (id: string, changedAt: string, urine: DiaperChange['urine'] = 'sedang', notes?: string): DiaperChange => ({
  id,
  changedAt,
  urine,
  ...(notes ? { notes } : {}),
  createdAt: stamp,
  updatedAt: stamp,
});
const photo = (id: string, text: string): MediaRecord => ({
  id,
  kind: 'image',
  mime: 'image/jpeg',
  name: `${id}.jpg`,
  size: new TextEncoder().encode(text).byteLength,
  createdAt: stamp,
  blob: new Blob([text], { type: 'image/jpeg' }),
});
const stool: StoolRecord = {
  id: 'st1', date: '2026-12-01', time: '07:30', color: 'kuning', texture: 'lembek', hasMucus: false, hasBlood: false,
  unusualOdor: false, straining: false, difficulty: false, mediaIds: [], createdAt: stamp, updatedAt: stamp,
};
const sleep: SleepSession = { id: 'sl1', startAt: '2026-11-30T13:00:00.000Z', endAt: '2026-11-30T21:00:00.000Z', type: 'malam', createdAt: stamp, updatedAt: stamp };
const D = [
  diaper('dp1', '2026-12-01T01:00:00.000Z', 'banyak', 'pagi'),
  diaper('dp2', '2026-12-01T04:30:00.000Z', 'sedikit'),
  diaper('dp3', '2026-12-01T04:30:00.000Z', 'tidak_ada'), // timestamp sama
];

async function seed() {
  await db.delete();
  await db.open();
  await db.diapers.bulkAdd(D);
  await db.stools.add(stool);
  await db.sleep.add(sleep);
}

const hex = async (bytes: Uint8Array) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), (b) => b.toString(16).padStart(2, '0')).join('');

async function rezip(blob: Blob, mut: (z: JSZip, manifest: Record<string, unknown>) => Promise<void> | void): Promise<Blob> {
  const z = await JSZip.loadAsync(await blob.arrayBuffer());
  const manifest = JSON.parse(await z.file('manifest.json')!.async('string'));
  await mut(z, manifest);
  z.file('manifest.json', JSON.stringify(manifest));
  return new Blob([(await z.generateAsync({ type: 'uint8array' })) as BlobPart]);
}

/** Backup v2 persis seperti dibuat aplikasi sebelum Jurnal Popok ada (tanpa data/diapers.json). */
const asPreDiaperV2 = (blob: Blob) =>
  rezip(blob, (z, man) => {
    z.remove('data/diapers.json');
    delete (man.files as Record<string, string>)['data/diapers.json'];
    delete (man.counts as Record<string, number>).diapers;
    man.appVersion = '1.2.0';
    man.dbVersion = 2;
  });

async function withDiapersJson(blob: Blob, rows: unknown): Promise<Blob> {
  return rezip(blob, async (z, man) => {
    const bytes = new TextEncoder().encode(JSON.stringify(rows));
    z.file('data/diapers.json', bytes);
    (man.files as Record<string, string>)['data/diapers.json'] = await hex(bytes);
  });
}

describe('migrasi database v2 → v3 (Jurnal Popok)', () => {
  it('semua data lama (termasuk tidur & BAB) tetap utuh; profil tidak ditimpa; tabel popok baru kosong', async () => {
    const name = 'jurnal-kaiara-migrasi-v3';
    await Dexie.delete(name);
    // Skema persis seperti aplikasi sebelum Jurnal Popok (v1 + v2).
    const old = new Dexie(name);
    old.version(1).stores({
      profile: 'id', growth: 'id, date', meals: 'id, date, recipeId', recipes: 'id, name', health: 'id, date',
      vaccines: 'id, status, scheduledDate, givenDate, nextDoseDate', milestones: 'id, category, achievedDate',
      documents: 'id, date, category, mediaId', media: 'id, kind, createdAt', settings: 'key',
    });
    old.version(2).stores({ sleep: 'id, startAt, endAt', stools: 'id, date' });
    await old.open();
    await old.table('profile').add({ id: 'main', fullName: 'PROFIL LAMA', sex: 'female', birthDate: '2026-06-03', updatedAt: stamp });
    await old.table('growth').add({ id: 'g1', date: '2026-11-01', weightKg: 6.5, createdAt: stamp, updatedAt: stamp });
    await old.table('meals').add({ id: 'm1', date: '2026-11-02', mealType: 'Makan pagi', menu: 'Bubur', ingredients: [], mediaIds: ['p1'], createdAt: stamp, updatedAt: stamp });
    await old.table('health').add({ id: 'h1', date: '2026-11-03', type: 'Demam', medications: [], mediaIds: [], createdAt: stamp, updatedAt: stamp });
    await old.table('media').add(photo('p1', 'foto-lama'));
    await old.table('sleep').add(sleep);
    await old.table('stools').add(stool);
    await old.table('settings').add({ key: SETTING_KEYS.sleepTargetHours, value: 13 });
    expect(old.verno).toBe(2);
    old.close();

    const fresh = new JurnalDB(name);
    await fresh.open();
    // v4 menambah tabel sinkronisasi; migrasi dari v2 tetap mempertahankan semua data.
    expect(DB_VERSION).toBe(5);
    expect(fresh.verno).toBe(5);
    expect((await fresh.profile.get('main'))?.fullName).toBe('PROFIL LAMA');
    expect(await fresh.profile.count()).toBe(1);
    expect(await fresh.growth.get('g1')).toMatchObject({ weightKg: 6.5 });
    expect(await fresh.meals.get('m1')).toMatchObject({ menu: 'Bubur' });
    expect(await fresh.health.get('h1')).toMatchObject({ type: 'Demam' });
    expect(await fresh.sleep.get('sl1')).toEqual(sleep);
    expect(await fresh.stools.get('st1')).toEqual(stool);
    expect(await new Response((await fresh.media.get('p1'))!.blob).text()).toBe('foto-lama');
    expect((await fresh.settings.get(SETTING_KEYS.sleepTargetHours))?.value).toBe(13);
    expect(await fresh.diapers.count()).toBe(0);
    await fresh.diapers.add(D[0]);
    expect(await fresh.diapers.where('changedAt').above('2026-12-01').count()).toBe(1); // indeks changedAt tersedia
    fresh.close();
    await Dexie.delete(name);
  });
});

describe('backup & restore Jurnal Popok', () => {
  beforeEach(seed);

  it('backup memuat data/diapers.json dengan checksum; format tetap v2', async () => {
    const { blob, manifest } = await createBackup();
    expect(manifest.formatVersion).toBe(2);
    expect(manifest.dbVersion).toBe(5); // v4: + tabel sinkron (tidak ikut backup)
    expect(manifest.counts.diapers).toBe(3);
    expect(manifest.files['data/diapers.json']).toMatch(/^[0-9a-f]{64}$/);
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(JSON.parse(await z.file('data/diapers.json')!.async('string'))).toHaveLength(3);
  });

  it('"Ganti semua" memulihkan semua catatan popok persis (termasuk timestamp sama & catatan)', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    expect(parsed.data.diapers).toHaveLength(3);
    await db.diapers.clear();
    await db.diapers.add(diaper('lokal', '2026-12-02T00:00:00.000Z'));
    await applyBackup(parsed, 'replace');
    expect((await db.diapers.toArray()).sort((a, b) => a.id.localeCompare(b.id))).toEqual(D);
    expect(await db.diapers.get('lokal')).toBeUndefined();
    expect(await db.stools.get('st1')).toEqual(stool); // modul lain ikut pulih, tidak tercampur
  });

  it('"Gabungkan": menambah yang belum ada, mempertahankan catatan perangkat, tidak menggandakan ID sama', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    await db.diapers.delete('dp2');
    await db.diapers.update('dp1', { notes: 'diubah di perangkat' });
    await db.diapers.add(diaper('lokal', '2026-12-02T00:00:00.000Z'));
    const res = await applyBackup(parsed, 'merge');
    expect(await db.diapers.count()).toBe(4);
    expect((await db.diapers.get('dp1'))?.notes).toBe('diubah di perangkat'); // yang sudah ada tidak ditimpa
    expect(await db.diapers.get('dp2')).toEqual(D[1]);
    expect(await db.diapers.get('lokal')).toBeDefined();
    expect(res.added).toBeGreaterThanOrEqual(1);
    expect(await db.stools.count()).toBe(1); // tidak ada catatan BAB tambahan
  });

  it('backup v2 lama (sebelum Jurnal Popok) tetap bisa dipulihkan; "Gabungkan" tidak menghapus data popok', async () => {
    const old = await asPreDiaperV2((await createBackup()).blob);
    const parsed = await readBackup(old);
    expect(parsed.data.diapers).toEqual([]);
    expect(parsed.data.stools).toHaveLength(1);
    await applyBackup(parsed, 'merge');
    expect(await db.diapers.count()).toBe(3);
  });

  it('backup v2 lama dengan "Ganti semua" mengikuti isi backup (popok kosong) — data lama dilindungi backup pengaman', async () => {
    const parsed = await readBackup(await asPreDiaperV2((await createBackup()).blob));
    await applyBackup(parsed, 'replace');
    expect(await db.diapers.count()).toBe(0);
    expect(await db.stools.get('st1')).toEqual(stool);
  });

  it('backup v1 lama tetap bisa dipulihkan', async () => {
    const v1 = await rezip((await createBackup()).blob, (z, man) => {
      man.formatVersion = 1;
      man.dbVersion = 1;
      for (const f of ['data/sleep.json', 'data/stools.json', 'data/diapers.json']) {
        z.remove(f);
        delete (man.files as Record<string, string>)[f];
      }
    });
    const parsed = await readBackup(v1);
    expect([parsed.data.sleep, parsed.data.stools, parsed.data.diapers]).toEqual([[], [], []]);
    await applyBackup(parsed, 'merge');
    expect(await db.diapers.count()).toBe(3);
  });

  it('menolak data popok rusak, checksum tidak cocok, file hilang, dan ID ganda — database tidak berubah', async () => {
    const good = (await createBackup()).blob;
    const before = await db.diapers.toArray();

    await expect(readBackup(await withDiapersJson(good, [{ ...D[0], urine: 'basah' }]))).rejects.toThrow(/Jurnal Popok baris ke-1/);
    await expect(readBackup(await withDiapersJson(good, [{ ...D[0], changedAt: '2099-01-01T00:00:00.000Z' }]))).rejects.toThrow(/masa depan/);
    await expect(readBackup(await withDiapersJson(good, [{ ...D[0], urine: undefined }]))).rejects.toThrow(/tingkat pipis/i);
    await expect(readBackup(await withDiapersJson(good, [D[0], D[0]]))).rejects.toThrow(/ID ganda/);
    await expect(readBackup(await withDiapersJson(good, { bukan: 'array' }))).rejects.toThrow(/Jurnal Popok tidak valid/);

    const tampered = await rezip(good, (z) => {
      z.file('data/diapers.json', '[]'); // tanpa memperbarui checksum
    });
    await expect(readBackup(tampered)).rejects.toThrow(/checksum/);

    const missing = await rezip(good, (z) => {
      z.remove('data/diapers.json'); // masih tercantum di manifest
    });
    await expect(readBackup(missing)).rejects.toThrow(/hilang/);

    expect(await db.diapers.toArray()).toEqual(before);
  });

  it('perkiraan ukuran backup memperhitungkan data popok', async () => {
    const withData = (await estimateBackup()).dataBytes;
    await db.diapers.clear();
    const without = (await estimateBackup()).dataBytes;
    expect(withData).toBeGreaterThan(without);
  });
});
