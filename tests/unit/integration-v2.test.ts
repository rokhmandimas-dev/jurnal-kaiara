// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import JSZip from 'jszip';
import { db } from '../../src/db';
import { DB_VERSION, JurnalDB } from '../../src/db/schema';
import { applyBackup, createBackup, readBackup } from '../../src/features/backup/backup';
import { saveSleep, SleepError, startSleep, wakeUp } from '../../src/features/sleep/repo';
import { SETTING_KEYS } from '../../src/db/settings';
import type { MediaRecord, SleepSession, StoolRecord } from '../../src/types';

const stamp = '2026-12-01T00:00:00.000Z';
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
  id: 'st1',
  date: '2026-12-01',
  time: '07:30',
  color: 'cokelat',
  texture: 'pasta',
  volume: 'sedang',
  hasMucus: true,
  hasBlood: false,
  unusualOdor: false,
  straining: true,
  difficulty: false,
  notes: 'catatan uji',
  mediaIds: ['bp1'],
  createdAt: stamp,
  updatedAt: stamp,
};
const sleep = (id: string, startAt: string, endAt?: string): SleepSession => ({
  id,
  startAt,
  endAt,
  type: 'malam',
  createdAt: stamp,
  updatedAt: stamp,
});

async function seed() {
  await db.delete();
  await db.open();
  await db.media.add(photo('bp1', 'foto-bab-1'));
  await db.stools.add(stool);
  await db.sleep.bulkAdd([sleep('sl1', '2026-11-30T13:00:00.000Z', '2026-11-30T22:00:00.000Z'), sleep('sl2', '2026-12-01T04:00:00.000Z')]);
  await db.settings.bulkPut([
    { key: SETTING_KEYS.sleepTargetHours, value: 13 },
    { key: SETTING_KEYS.sleepUseAgeRecommendation, value: false },
  ]);
}

async function rezip(blob: Blob, mut: (z: JSZip, manifest: Record<string, unknown>) => Promise<void> | void): Promise<Blob> {
  const z = await JSZip.loadAsync(await blob.arrayBuffer());
  const manifest = JSON.parse(await z.file('manifest.json')!.async('string'));
  await mut(z, manifest);
  z.file('manifest.json', JSON.stringify(manifest));
  return new Blob([(await z.generateAsync({ type: 'uint8array' })) as BlobPart]);
}

describe('backup & restore data baru (format v2)', () => {
  beforeEach(seed);

  it('backup memuat sesi tidur, pengaturan tidur, catatan BAB, dan foto BAB', async () => {
    const { blob, manifest } = await createBackup();
    expect(manifest.formatVersion).toBe(2);
    expect(manifest.counts).toMatchObject({ sleep: 2, stools: 1, media: 1 });
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(z.file('data/sleep.json')).toBeTruthy();
    expect(z.file('data/stools.json')).toBeTruthy();
    expect(Object.keys(manifest.files).some((p) => p.startsWith('media/bp1.'))).toBe(true);
  });

  it('restore "ganti semua" mengembalikan data baru termasuk foto (Blob)', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    await db.sleep.clear();
    await db.stools.clear();
    await db.media.clear();
    await db.settings.clear();
    await applyBackup(parsed, 'replace');
    expect(await db.sleep.count()).toBe(2);
    expect(await db.stools.get('st1')).toEqual(stool);
    const m = await db.media.get('bp1');
    expect(await new Response(m!.blob).text()).toBe('foto-bab-1');
    expect((await db.settings.get(SETTING_KEYS.sleepTargetHours))?.value).toBe(13);
    expect((await db.settings.get(SETTING_KEYS.sleepUseAgeRecommendation))?.value).toBe(false);
  });

  it('restore "gabungkan" tidak membuat dua sesi tidur aktif', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    await db.sleep.clear();
    await db.sleep.add(sleep('lokal', '2026-12-01T05:00:00.000Z')); // sesi aktif di perangkat
    await applyBackup(parsed, 'merge');
    const active = (await db.sleep.toArray()).filter((s) => !s.endAt);
    expect(active.map((s) => s.id)).toEqual(['lokal']);
    expect(await db.sleep.get('sl1')).toBeDefined();
  });

  it('menolak backup dengan catatan BAB rusak tanpa mengubah database', async () => {
    const blob = await rezip((await createBackup()).blob, async (z, man) => {
      const bytes = new TextEncoder().encode(JSON.stringify([{ ...stool, color: 'ungu' }]));
      z.file('data/stools.json', bytes);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      (man.files as Record<string, string>)['data/stools.json'] = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    });
    await expect(readBackup(blob)).rejects.toThrow(/Jurnal BAB baris ke-1/);
    expect(await db.stools.count()).toBe(1);
  });

  it('menolak backup jika file data tidur diubah (checksum) atau foto BAB hilang', async () => {
    const tampered = await rezip((await createBackup()).blob, (z) => {
      z.file('data/sleep.json', '[]');
    });
    await expect(readBackup(tampered)).rejects.toThrow(/checksum/);

    const missingPhoto = await rezip((await createBackup()).blob, (z, man) => {
      const path = Object.keys(man.files as object).find((p) => p.startsWith('media/'))!;
      z.remove(path);
    });
    await expect(readBackup(missingPhoto)).rejects.toThrow(/hilang/);
  });

  it('menolak backup dengan dua sesi tidur aktif', async () => {
    await db.sleep.add(sleep('sl3', '2026-12-01T06:00:00.000Z'));
    await expect(readBackup((await createBackup()).blob)).rejects.toThrow(/lebih dari satu sesi tidur/);
  });

  it('backup versi lama (format v1, tanpa tabel tidur/BAB) tetap bisa dipulihkan', async () => {
    await db.stools.clear();
    await db.media.clear();
    await db.sleep.clear();
    await db.growth.add({ id: 'g1', date: '2026-12-01', weightKg: 7.1, lengthCm: 65.5, lengthMethod: 'recumbent', createdAt: stamp, updatedAt: stamp });
    const v1 = await rezip((await createBackup()).blob, (z, man) => {
      man.formatVersion = 1;
      man.dbVersion = 1;
      man.appVersion = '1.0.0';
      z.remove('data/sleep.json');
      z.remove('data/stools.json');
      const files = man.files as Record<string, string>;
      delete files['data/sleep.json'];
      delete files['data/stools.json'];
      delete (man.counts as Record<string, number>).sleep;
      delete (man.counts as Record<string, number>).stools;
    });
    const parsed = await readBackup(v1);
    expect(parsed.data.sleep).toEqual([]);
    expect(parsed.data.stools).toEqual([]);
    await db.sleep.add(sleep('baru', '2026-11-29T13:00:00.000Z', '2026-11-29T20:00:00.000Z'));
    await applyBackup(parsed, 'merge');
    expect(await db.growth.get('g1')).toBeDefined();
    expect(await db.sleep.get('baru')).toBeDefined(); // data baru di perangkat tidak hilang
  });
});

describe('migrasi database lama (v1 → v2)', () => {
  it('data lama tetap utuh dan tabel baru tersedia', async () => {
    const name = 'jurnal-kaiara-migrasi-uji';
    await Dexie.delete(name);
    // Buat database persis seperti versi aplikasi sebelumnya (skema v1).
    const old = new Dexie(name);
    old.version(1).stores({
      profile: 'id',
      growth: 'id, date',
      meals: 'id, date, recipeId',
      recipes: 'id, name',
      health: 'id, date',
      vaccines: 'id, status, scheduledDate, givenDate, nextDoseDate',
      milestones: 'id, category, achievedDate',
      documents: 'id, date, category, mediaId',
      media: 'id, kind, createdAt',
      settings: 'key',
    });
    await old.open();
    await old.table('profile').add({ id: 'main', fullName: 'NAMA LAMA', sex: 'female', birthDate: '2026-06-03', updatedAt: stamp });
    await old.table('growth').add({ id: 'g-old', date: '2026-11-01', weightKg: 6.5, createdAt: stamp, updatedAt: stamp });
    await old.table('media').add(photo('m-old', 'foto-lama'));
    await old.table('settings').add({ key: SETTING_KEYS.lastBackupAt, value: stamp });
    expect(old.verno).toBe(1);
    old.close();

    const fresh = new JurnalDB(name);
    await fresh.open();
    expect(fresh.verno).toBe(DB_VERSION); // v1 → versi terbaru (v3: + Jurnal Popok)
    // populate TIDAK dijalankan ulang: profil lama tidak tertimpa
    expect((await fresh.profile.get('main'))?.fullName).toBe('NAMA LAMA');
    expect(await fresh.growth.get('g-old')).toMatchObject({ weightKg: 6.5 });
    expect(await new Response((await fresh.media.get('m-old'))!.blob).text()).toBe('foto-lama');
    expect((await fresh.settings.get(SETTING_KEYS.lastBackupAt))?.value).toBe(stamp);
    expect(await fresh.sleep.count()).toBe(0);
    expect(await fresh.stools.count()).toBe(0);
    expect(await fresh.diapers.count()).toBe(0);
    await fresh.stools.add(stool);
    expect(await fresh.stools.count()).toBe(1);
    fresh.close();
    await Dexie.delete(name);
  });
});

describe('tombol Mulai Tidur / Bangun (IndexedDB)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  const T0 = Date.parse('2026-12-04T13:00:00.000Z');

  it('mulai → bangun memakai timestamp nyata dan tahan "aplikasi ditutup"', async () => {
    const s = await startSleep(T0);
    expect(s.endAt).toBeUndefined();
    // simulasi aplikasi ditutup: buka koneksi database baru
    db.close();
    await db.open();
    const w = await wakeUp(T0 + 9.5 * 3600_000);
    expect(w.id).toBe(s.id);
    expect(Date.parse(w.endAt!) - Date.parse(w.startAt)).toBe(9.5 * 3600_000);
  });

  it('mencegah dua sesi aktif dan bangun tanpa sesi', async () => {
    await startSleep(T0);
    await expect(startSleep(T0 + 60_000)).rejects.toBeInstanceOf(SleepError);
    expect(await db.sleep.count()).toBe(1);
    await wakeUp(T0 + 3600_000);
    await expect(wakeUp(T0 + 7200_000)).rejects.toBeInstanceOf(SleepError);
  });

  it('bangun > 24 jam ditolak dengan arahan memperbaiki', async () => {
    await startSleep(T0);
    await expect(wakeUp(T0 + 30 * 3600_000)).rejects.toThrow(/Perbaiki/);
  });

  it('koreksi manual menolak sesi yang bertabrakan dan sesi aktif kedua', async () => {
    const now = T0 + 12 * 3600_000;
    await saveSleep({ startAt: '2026-12-04T13:00:00.000Z', endAt: '2026-12-04T20:00:00.000Z', type: 'malam' }, now);
    await expect(saveSleep({ startAt: '2026-12-04T19:00:00.000Z', endAt: '2026-12-04T21:00:00.000Z', type: 'malam' }, now)).rejects.toThrow(/Bertabrakan/);
    await saveSleep({ startAt: '2026-12-04T23:00:00.000Z', type: 'siang' }, now);
    await expect(saveSleep({ startAt: '2026-12-04T22:00:00.000Z', type: 'siang' }, now)).rejects.toThrow();
    // mengedit sesi itu sendiri tidak dianggap bertabrakan
    const [first] = await db.sleep.orderBy('startAt').toArray();
    await saveSleep({ ...first, endAt: '2026-12-04T20:30:00.000Z' }, now);
    expect((await db.sleep.get(first.id))?.endAt).toBe('2026-12-04T20:30:00.000Z');
  });
});
