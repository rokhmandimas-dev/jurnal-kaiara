// @vitest-environment node
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { Crc32, digestBlob, Sha256, sha256Hex, ZipIndex, ZipUnsupportedError, ZipWriter, CHUNK_BYTES } from '../../src/features/backup/zip';

function rand(n: number, seed = 1): Uint8Array {
  const a = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    a[i] = x >>> 24;
  }
  return a;
}
const text = (b: Blob) => b.text();

describe('SHA-256 & CRC-32 bertahap', () => {
  it('SHA-256 sama dengan WebCrypto untuk berbagai ukuran & batas potongan', async () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 4097, 100_003]) {
      const data = rand(n, n + 7);
      const s = new Sha256();
      for (let i = 0; i < n; i += 37) s.update(data.subarray(i, i + 37)); // potongan tidak sejajar blok
      expect(s.hex()).toBe(await sha256Hex(data));
    }
  });

  it('CRC-32 sama dengan JSZip', async () => {
    const data = rand(70_000, 3);
    const z = new JSZip();
    z.file('x', data, { compression: 'STORE' });
    const parsed = await JSZip.loadAsync(await z.generateAsync({ type: 'uint8array' }));
    const crc = (parsed.file('x') as unknown as { _data: { crc32: number } })._data.crc32;
    expect(new Crc32().update(data).digest()).toBe(crc >>> 0); // JSZip menyimpan CRC sebagai int bertanda
  });

  it('digestBlob: file besar dibaca per potongan, hasil sama dengan sekali baca', async () => {
    const data = rand(CHUNK_BYTES * 4 + 12_345, 9); // > ambang 16 MB → jalur bertahap
    const chunks: number[] = [];
    const d = await digestBlob(new Blob([data as BlobPart]), (done) => chunks.push(done));
    expect(chunks.length).toBe(5);
    expect(d.size).toBe(data.length);
    expect(d.sha256).toBe(await sha256Hex(data));
    expect(d.crc32).toBe(new Crc32().update(data).digest());
  }, 30_000);
});

describe('ZipWriter', () => {
  async function sample() {
    const w = new ZipWriter();
    const json = new TextEncoder().encode(JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, catatan: 'berulang '.repeat(5) }))));
    await w.addBytes('data/growth.json', json);
    const media = new Blob([rand(300_000, 5) as BlobPart], { type: 'video/mp4' });
    const d = await digestBlob(media);
    w.addBlob('media/v1.mp4', media, d.crc32);
    await w.addBytes('manifest.json', new TextEncoder().encode('{"ok":true}'), false);
    return { zip: w.finish(), json, media };
  }

  it('hasil dapat dibaca JSZip (dengan cek CRC) — kompatibel dengan aplikasi versi lama', async () => {
    const { zip, json, media } = await sample();
    const z = await JSZip.loadAsync(await zip.arrayBuffer(), { checkCRC32: true });
    expect(await z.file('data/growth.json')!.async('string')).toBe(new TextDecoder().decode(json));
    expect(await sha256Hex(await z.file('media/v1.mp4')!.async('uint8array'))).toBe(await sha256Hex(new Uint8Array(await media.arrayBuffer())));
    expect(await z.file('manifest.json')!.async('string')).toBe('{"ok":true}');
    // JSON dikompres, media disimpan apa adanya
    expect(zip.size).toBeLessThan(json.length + media.size);
  });

  it('dibaca ulang oleh ZipIndex: media berupa potongan file, JSON didekompres', async () => {
    const { zip, json, media } = await sample();
    const idx = await ZipIndex.open(zip);
    expect([...idx.entries.keys()]).toEqual(['data/growth.json', 'media/v1.mp4', 'manifest.json']);
    expect(idx.entry('media/v1.mp4')!.method).toBe(0);
    expect(idx.entry('data/growth.json')!.method).toBe(8);
    expect(await text(await idx.blob('data/growth.json'))).toBe(new TextDecoder().decode(json));
    const v = await idx.blob('media/v1.mp4', 'video/mp4');
    expect(v.type).toBe('video/mp4');
    expect((await digestBlob(v)).sha256).toBe((await digestBlob(media)).sha256);
  });
});

describe('ZipIndex membaca backup lama buatan JSZip', () => {
  it('streamFiles (data descriptor) + DEFLATE + STORE', async () => {
    const z = new JSZip();
    z.file('data/a.json', '[{"id":"x"}]', { compression: 'DEFLATE' });
    z.file('media/m.png', rand(5000, 2), { compression: 'STORE', binary: true });
    z.file('manifest.json', '{}', { compression: 'DEFLATE' });
    const blob = new Blob([(await z.generateAsync({ type: 'uint8array', streamFiles: true })) as BlobPart]);
    const idx = await ZipIndex.open(blob);
    expect(await text(await idx.blob('data/a.json'))).toBe('[{"id":"x"}]');
    expect(new Uint8Array(await (await idx.blob('media/m.png')).arrayBuffer())).toEqual(rand(5000, 2));
    expect(idx.entry('media/m.png')!.crc).toBe(new Crc32().update(rand(5000, 2)).digest());
  });

  it('bukan ZIP / ZIP tak lazim → ZipUnsupportedError (jalur cadangan JSZip)', async () => {
    await expect(ZipIndex.open(new Blob(['bukan zip sama sekali']))).rejects.toBeInstanceOf(ZipUnsupportedError);
    await expect(ZipIndex.open(new Blob([]))).rejects.toBeInstanceOf(ZipUnsupportedError);
  });
});
