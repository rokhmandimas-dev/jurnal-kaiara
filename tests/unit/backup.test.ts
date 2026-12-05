// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { db } from '../../src/db';
import { applyBackup, createBackup, findOrphanMedia, readBackup, BackupError } from '../../src/features/backup/backup';
import type { MediaRecord } from '../../src/types';

const now = '2026-12-01T00:00:00.000Z';
const media = (id: string, text: string): MediaRecord => ({
  id,
  kind: 'image',
  mime: 'image/png',
  name: `${id}.png`,
  size: new TextEncoder().encode(text).byteLength,
  createdAt: now,
  blob: new Blob([text], { type: 'image/png' }),
});

async function seed() {
  await db.delete();
  await db.open(); // populate -> profil awal
  await db.growth.add({ id: 'g1', date: '2026-12-01', weightKg: 7.1, lengthCm: 65.5, lengthMethod: 'recumbent', createdAt: now, updatedAt: now });
  await db.media.bulkAdd([media('m1', 'foto-makan'), media('m2', 'foto-dok')]);
  await db.meals.add({ id: 'meal1', date: '2026-12-01', mealType: 'Makan pagi', menu: 'Bubur', ingredients: [{ name: 'Beras', category: 'karbohidrat' }], mediaIds: ['m1'], createdAt: now, updatedAt: now });
  await db.documents.add({ id: 'd1', date: '2026-12-01', category: 'Keseharian', mediaId: 'm2', createdAt: now, updatedAt: now });
}

async function zipWith(mut: (z: JSZip) => Promise<void> | void): Promise<Blob> {
  const { blob } = await createBackup();
  const z = await JSZip.loadAsync(await blob.arrayBuffer());
  await mut(z);
  return new Blob([await z.generateAsync({ type: 'uint8array' }) as BlobPart]);
}

describe('backup & restore', () => {
  beforeEach(seed);

  it('profil awal dibuat otomatis saat database baru', async () => {
    const p = await db.profile.get('main');
    expect(p).toMatchObject({ fullName: 'KAIARA AGSAINALA HUMAIRA', sex: 'female', birthDate: '2026-06-03', birthTime: '06:27', birthWeightKg: 2.9 });
    expect(p?.birthLengthCm).toBeUndefined();
  });

  it('round-trip: ekspor lalu ganti semua data', async () => {
    const { blob, manifest } = await createBackup();
    expect(manifest.counts).toMatchObject({ profile: 1, growth: 1, meals: 1, documents: 1, media: 2 });
    const parsed = await readBackup(blob);
    expect(parsed.media).toHaveLength(2);

    // ubah database setelah backup
    await db.growth.clear();
    await db.meals.add({ id: 'meal2', date: '2026-12-02', mealType: 'Makan siang', menu: 'Tim', ingredients: [], mediaIds: [], createdAt: now, updatedAt: now });

    await applyBackup(parsed, 'replace');
    expect(await db.growth.count()).toBe(1);
    expect(await db.meals.get('meal2')).toBeUndefined();
    const m1 = await db.media.get('m1');
    expect(await new Response(m1!.blob).text()).toBe('foto-makan');
  });

  it('gabung hanya menambah record baru dan mempertahankan yang ada', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    await db.growth.update('g1', { weightKg: 7.5 });
    await db.meals.delete('meal1');
    await db.media.delete('m1');
    const res = await applyBackup(parsed, 'merge');
    expect((await db.growth.get('g1'))?.weightKg).toBe(7.5); // tidak ditimpa
    expect(await db.meals.get('meal1')).toBeDefined(); // ditambahkan kembali
    expect(await db.media.get('m1')).toBeDefined();
    expect(res.added).toBe(2);
    expect((await findOrphanMedia()).ids).toHaveLength(0);
  });

  it('menolak file bukan ZIP', async () => {
    await expect(readBackup(new Blob(['bukan zip']))).rejects.toThrow(BackupError);
  });

  it('menolak ZIP tanpa manifest', async () => {
    const z = new JSZip();
    z.file('a.txt', 'x');
    await expect(readBackup(new Blob([await z.generateAsync({ type: 'uint8array' }) as BlobPart]))).rejects.toThrow(/manifest/);
  });

  it('menolak versi format yang lebih baru', async () => {
    const blob = await zipWith(async (z) => {
      const m = JSON.parse(await z.file('manifest.json')!.async('string'));
      m.formatVersion = 99;
      z.file('manifest.json', JSON.stringify(m));
    });
    await expect(readBackup(blob)).rejects.toThrow(/lebih baru/);
  });

  it('mendeteksi data yang diubah (checksum)', async () => {
    const blob = await zipWith(async (z) => {
      const g = JSON.parse(await z.file('data/growth.json')!.async('string'));
      g[0].weightKg = 70;
      z.file('data/growth.json', JSON.stringify(g));
    });
    await expect(readBackup(blob)).rejects.toThrow(/checksum/);
  });

  it('mendeteksi media hilang', async () => {
    const blob = await zipWith((z) => {
      z.remove('media/m1.png');
    });
    await expect(readBackup(blob)).rejects.toThrow(/hilang/);
  });

  it('restore gagal tidak mengubah database (validasi sebelum menulis)', async () => {
    const before = await db.growth.toArray();
    const bad = await zipWith((z) => {
      z.remove('data/meals.json');
    });
    await expect(readBackup(bad)).rejects.toThrow();
    expect(await db.growth.toArray()).toEqual(before);
  });
});
