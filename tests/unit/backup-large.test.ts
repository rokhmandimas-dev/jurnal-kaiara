// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { db } from '../../src/db';
import { applyBackup, BackupError, createBackup, estimateBackup, LARGE_BACKUP_BYTES, readBackup } from '../../src/features/backup/backup';
import { digestBlob, ZipIndex } from '../../src/features/backup/zip';
import type { MediaRecord } from '../../src/types';

const now = '2026-12-01T00:00:00.000Z';
const MB = 1024 * 1024;

function rand(n: number, seed: number): Uint8Array {
  const a = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    a[i] = x >>> 24;
  }
  return a;
}
function mediaRec(id: string, kind: 'image' | 'video', bytes: Uint8Array): MediaRecord {
  const mime = kind === 'video' ? 'video/mp4' : 'image/jpeg';
  return { id, kind, mime, name: `${id}.${kind === 'video' ? 'mp4' : 'jpg'}`, size: bytes.byteLength, createdAt: now, blob: new Blob([bytes as BlobPart], { type: mime }) };
}
const sha = async (b: Blob) => (await digestBlob(b)).sha256;

// Video 20 MB (> ambang 16 MB → jalur hash bertahap) + 2 foto
const VIDEO = rand(20 * MB + 777, 11);
const PHOTO1 = rand(3 * MB, 12);
const PHOTO2 = rand(150_000, 13);

async function seed() {
  await db.delete();
  await db.open();
  await db.media.bulkAdd([mediaRec('v1', 'video', VIDEO), mediaRec('p1', 'image', PHOTO1), mediaRec('p2', 'image', PHOTO2)]);
  await db.documents.bulkAdd([
    { id: 'd1', date: '2026-12-01', category: 'Keseharian', mediaId: 'v1', createdAt: now, updatedAt: now },
    { id: 'd2', date: '2026-12-02', category: 'Keseharian', mediaId: 'p2', createdAt: now, updatedAt: now },
  ]);
  await db.meals.add({ id: 'meal1', date: '2026-12-01', mealType: 'Makan pagi', menu: 'Bubur', ingredients: [], mediaIds: ['p1'], createdAt: now, updatedAt: now });
  await db.sleep.add({ id: 's1', startAt: '2026-12-01T13:00:00.000Z', endAt: '2026-12-01T14:30:00.000Z', type: 'malam', createdAt: now, updatedAt: now });
}

/** Bangun ulang arsip persis seperti penulis lama (JSZip, streamFiles, JSON DEFLATE, media STORE). */
async function asOldJszipBackup(blob: Blob): Promise<Blob> {
  const src = await JSZip.loadAsync(await blob.arrayBuffer());
  const out = new JSZip();
  for (const name of Object.keys(src.files)) {
    const bytes = await src.file(name)!.async('uint8array');
    out.file(name, bytes, name.startsWith('media/') ? { compression: 'STORE', binary: true } : { compression: 'DEFLATE' });
  }
  return new Blob([(await out.generateAsync({ type: 'uint8array', streamFiles: true })) as BlobPart], { type: 'application/zip' });
}

/** Ubah 1 byte di tengah data media (STORE) tanpa memperbarui CRC/manifest. */
async function flipMediaByte(blob: Blob, path: string): Promise<Blob> {
  const idx = await ZipIndex.open(blob);
  const e = idx.entry(path)!;
  const u8 = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(u8.buffer);
  const start = e.localOffset + 30 + dv.getUint16(e.localOffset + 26, true) + dv.getUint16(e.localOffset + 28, true);
  u8[start + Math.floor(e.csize / 2)] ^= 0xff;
  return new Blob([u8 as BlobPart]);
}

describe('B4: estimasi ukuran backup', () => {
  beforeEach(seed);

  it('menghitung foto, video, dan data; dekat dengan ukuran file sebenarnya', async () => {
    const est = await estimateBackup();
    expect(est).toMatchObject({ photoCount: 2, videoCount: 1, photoBytes: PHOTO1.length + PHOTO2.length, videoBytes: VIDEO.length });
    expect(est.dataBytes).toBeGreaterThan(0);
    const { blob } = await createBackup();
    // perkiraan: tidak lebih kecil dari file sebenarnya dan selisihnya kecil (< 1%)
    expect(est.totalBytes).toBeGreaterThanOrEqual(blob.size);
    expect(est.totalBytes - blob.size).toBeLessThan(blob.size * 0.01);
    expect(est.totalBytes).toBeLessThan(LARGE_BACKUP_BYTES);
  }, 60_000);

  it('ambang peringatan 400 MB', () => {
    expect(LARGE_BACKUP_BYTES).toBe(400 * MB);
  });
});

describe('B4: backup besar dengan foto & video', () => {
  beforeEach(seed);

  it('round-trip "Ganti semua": byte video & foto identik, referensi utuh', async () => {
    const { blob, manifest } = await createBackup();
    expect(manifest.formatVersion).toBe(2);
    expect(manifest.counts).toMatchObject({ media: 3, documents: 2, meals: 1, sleep: 1 });
    // media disimpan apa adanya (STORE), JSON dikompres
    const idx = await ZipIndex.open(blob);
    expect(idx.entry('media/v1.mp4')!.method).toBe(0);
    expect(idx.entry('data/documents.json')!.method).toBe(8);

    const parsed = await readBackup(blob);
    expect(parsed.totalMediaBytes).toBe(VIDEO.length + PHOTO1.length + PHOTO2.length);

    await db.documents.clear();
    await db.media.clear();
    await db.meals.add({ id: 'meal2', date: '2026-12-03', mealType: 'Makan siang', menu: 'Tim', ingredients: [], mediaIds: [], createdAt: now, updatedAt: now });
    await applyBackup(parsed, 'replace');

    expect(await db.meals.get('meal2')).toBeUndefined();
    expect(await db.documents.count()).toBe(2);
    const v = await db.media.get('v1');
    expect(v!.blob.size).toBe(VIDEO.length);
    expect(v!.blob.type).toBe('video/mp4');
    expect(await sha(v!.blob)).toBe(await sha(new Blob([VIDEO as BlobPart])));
    expect(await sha((await db.media.get('p1'))!.blob)).toBe(await sha(new Blob([PHOTO1 as BlobPart])));
  }, 120_000);

  it('"Gabungkan": hanya menambah yang belum ada, data saat ini dipertahankan', async () => {
    const parsed = await readBackup((await createBackup()).blob);
    await db.documents.delete('d1');
    await db.media.delete('v1');
    await db.meals.add({ id: 'meal2', date: '2026-12-03', mealType: 'Makan siang', menu: 'Tim', ingredients: [], mediaIds: [], createdAt: now, updatedAt: now });
    const res = await applyBackup(parsed, 'merge');
    expect(res.added).toBeGreaterThanOrEqual(2); // d1 + v1
    expect(await db.meals.get('meal2')).toBeDefined();
    expect(await sha((await db.media.get('v1'))!.blob)).toBe(await sha(new Blob([VIDEO as BlobPart])));
  }, 120_000);

  it('backup v2 lama buatan JSZip (streamFiles) tetap dapat dipulihkan', async () => {
    const old = await asOldJszipBackup((await createBackup()).blob);
    const parsed = await readBackup(old);
    expect(parsed.media).toHaveLength(3);
    await db.media.clear();
    await db.documents.clear();
    await applyBackup(parsed, 'replace');
    expect(await sha((await db.media.get('v1'))!.blob)).toBe(await sha(new Blob([VIDEO as BlobPart])));
  }, 120_000);

  it('browser tanpa DecompressionStream → jalur cadangan JSZip tetap memvalidasi & memulihkan', async () => {
    const { blob } = await createBackup();
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      const parsed = await readBackup(blob);
      expect(parsed.media).toHaveLength(3);
      await applyBackup(parsed, 'replace');
      expect(await sha((await db.media.get('v1'))!.blob)).toBe(await sha(new Blob([VIDEO as BlobPart])));
    } finally {
      vi.unstubAllGlobals();
    }
  }, 120_000);
});

describe('B4: backup rusak tetap ditolak dan data tidak berubah', () => {
  beforeEach(seed);
  afterEach(() => vi.unstubAllGlobals());

  async function snapshot() {
    return { docs: await db.documents.count(), media: await db.media.count(), meals: await db.meals.count() };
  }

  it('1 byte video berubah (CRC tidak cocok) → ditolak', async () => {
    const bad = await flipMediaByte((await createBackup()).blob, 'media/v1.mp4');
    const before = await snapshot();
    await expect(readBackup(bad)).rejects.toThrow(/rusak/);
    expect(await snapshot()).toEqual(before);
  }, 120_000);

  it('1 byte foto berubah pada backup lama (JSZip) → ditolak', async () => {
    const old = await asOldJszipBackup((await createBackup()).blob);
    await expect(readBackup(await flipMediaByte(old, 'media/p1.jpg'))).rejects.toThrow(/rusak/);
  }, 120_000);

  it('isi video diganti dengan CRC dihitung ulang → checksum manifest tidak cocok', async () => {
    const { blob } = await createBackup();
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    z.file('media/v1.mp4', rand(1000, 99), { compression: 'STORE', binary: true });
    const tampered = new Blob([(await z.generateAsync({ type: 'uint8array' })) as BlobPart]);
    await expect(readBackup(tampered)).rejects.toThrow(/checksum/);
  }, 120_000);

  it('file terpotong (unduhan tidak selesai) → ditolak dengan BackupError', async () => {
    const { blob } = await createBackup();
    const cut = blob.slice(0, Math.floor(blob.size * 0.6));
    await expect(readBackup(cut)).rejects.toBeInstanceOf(BackupError);
  }, 120_000);

  it('JSON data rusak di dalam ZIP → ditolak', async () => {
    const { blob } = await createBackup();
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    z.file('data/documents.json', '{rusak', { compression: 'DEFLATE' });
    const bad = new Blob([(await z.generateAsync({ type: 'uint8array' })) as BlobPart]);
    await expect(readBackup(bad)).rejects.toBeInstanceOf(BackupError);
  }, 120_000);
});
