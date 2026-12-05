/**
 * Penulis & pembaca ZIP hemat memori untuk backup.
 *
 * Mengapa tidak memakai JSZip untuk media?
 * - JSZip membaca SEMUA isi file ke memori saat `zip.file()` dipanggil, lalu saat `generateAsync`
 *   menggabungkan seluruh potongan output menjadi satu array besar (juga untuk `type: 'blob'`).
 *   Puncak memori ≈ 2–3× ukuran backup — berbahaya untuk backup ratusan MB di iPhone.
 *
 * Di sini:
 * - Menulis: ZIP disusun sebagai Blob gabungan [header, Blob media asli, header, …, central directory].
 *   Isi media tidak pernah disalin ke memori JavaScript; checksum & CRC dihitung per potongan.
 * - Membaca: hanya central directory (kecil) yang dibaca; setiap file diambil sebagai `Blob.slice()`
 *   dari file backup, lalu diverifikasi per potongan.
 *
 * Hasilnya tetap ZIP standar (STORE / DEFLATE, tanpa ZIP64) yang dapat dibaca JSZip & aplikasi versi lama.
 */

// ---------- CRC-32 (ZIP) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export class Crc32 {
  private c = 0xffffffff;
  update(buf: Uint8Array): this {
    let c = this.c;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    this.c = c;
    return this;
  }
  digest(): number {
    return (this.c ^ 0xffffffff) >>> 0;
  }
}

// ---------- SHA-256 bertahap (untuk file besar yang dibaca per potongan) ----------
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export class Sha256 {
  private h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  private w = new Uint32Array(64);
  private block = new Uint8Array(64);
  private blockLen = 0;
  private total = 0;

  update(data: Uint8Array): this {
    let i = 0;
    this.total += data.length;
    if (this.blockLen) {
      const take = Math.min(64 - this.blockLen, data.length);
      this.block.set(data.subarray(0, take), this.blockLen);
      this.blockLen += take;
      i = take;
      if (this.blockLen === 64) {
        this.compress(this.block, 0);
        this.blockLen = 0;
      }
    }
    for (; i + 64 <= data.length; i += 64) this.compress(data, i);
    if (i < data.length) {
      this.block.set(data.subarray(i), 0);
      this.blockLen = data.length - i;
    }
    return this;
  }

  hex(): string {
    const bits = this.total * 8;
    const pad = new Uint8Array((this.blockLen < 56 ? 56 : 120) - this.blockLen + 8);
    pad[0] = 0x80;
    const dv = new DataView(pad.buffer);
    dv.setUint32(pad.length - 8, Math.floor(bits / 0x100000000));
    dv.setUint32(pad.length - 4, bits >>> 0);
    this.total -= pad.length; // padding tidak dihitung sebagai data
    this.update(pad);
    return Array.from(this.h, (x) => x.toString(16).padStart(8, '0')).join('');
  }

  private compress(d: Uint8Array, o: number) {
    const w = this.w;
    for (let i = 0; i < 16; i++) w[i] = (d[o + i * 4] << 24) | (d[o + i * 4 + 1] << 16) | (d[o + i * 4 + 2] << 8) | d[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    const h = this.h;
    let a = h[0], b = h[1], c = h[2], e = h[4], f = h[5], g = h[6], dd = h[3], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (dd + t1) | 0; dd = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += dd; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
}

// ---------- Utilitas Blob ----------
/** Ukuran potongan saat membaca file besar (membatasi puncak memori). */
export const CHUNK_BYTES = 4 * 1024 * 1024;
/** File sampai ukuran ini di-hash sekaligus dengan WebCrypto (lebih cepat); di atasnya bertahap. */
const ONE_SHOT_BYTES = 16 * 1024 * 1024;

export async function readBlobBytes(b: Blob): Promise<Uint8Array> {
  if (typeof b.arrayBuffer === 'function') return new Uint8Array(await b.arrayBuffer());
  return new Uint8Array(await new Response(b).arrayBuffer());
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface BlobDigest {
  sha256: string;
  crc32: number;
  size: number;
}

/** SHA-256 + CRC-32 sebuah Blob. File besar dibaca per potongan sehingga memori tetap kecil. */
export async function digestBlob(blob: Blob, onProgress?: (done: number, total: number) => void): Promise<BlobDigest> {
  const crc = new Crc32();
  if (blob.size <= ONE_SHOT_BYTES) {
    const bytes = await readBlobBytes(blob);
    return { sha256: await sha256Hex(bytes), crc32: crc.update(bytes).digest(), size: bytes.byteLength };
  }
  const sha = new Sha256();
  let size = 0;
  for (let pos = 0; pos < blob.size; pos += CHUNK_BYTES) {
    const part = await readBlobBytes(blob.slice(pos, Math.min(pos + CHUNK_BYTES, blob.size)));
    sha.update(part);
    crc.update(part);
    size += part.byteLength;
    onProgress?.(size, blob.size);
  }
  return { sha256: sha.hex(), crc32: crc.digest(), size };
}

async function pipeBytes(bytes: Uint8Array, stream: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
  return new Uint8Array(await out.arrayBuffer());
}

/** DEFLATE mentah (untuk file JSON). null bila browser tidak mendukung CompressionStream. */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await pipeBytes(bytes, new CompressionStream('deflate-raw' as CompressionFormat));
  } catch {
    return null;
  }
}

// ---------- Penulis ZIP ----------
const LIMIT_32 = 0xffffffff;
const enc = new TextEncoder();

interface WriterEntry {
  name: Uint8Array;
  method: 0 | 8;
  crc: number;
  csize: number;
  usize: number;
  offset: number;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export class ZipTooLargeError extends Error {}

/**
 * Menyusun ZIP sebagai Blob gabungan. Data media tidak disalin: Blob aslinya menjadi bagian dari hasil.
 * Header ditulis dengan CRC & ukuran yang sudah dihitung, tanpa data descriptor.
 */
export class ZipWriter {
  private parts: BlobPart[] = [];
  private entries: WriterEntry[] = [];
  private offset = 0;
  private stamp = dosDateTime(new Date());

  private header(e: WriterEntry): Uint8Array {
    const h = new Uint8Array(30 + e.name.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // nama UTF-8
    v.setUint16(8, e.method, true);
    v.setUint16(10, this.stamp.time, true);
    v.setUint16(12, this.stamp.date, true);
    v.setUint32(14, e.crc, true);
    v.setUint32(18, e.csize, true);
    v.setUint32(22, e.usize, true);
    v.setUint16(26, e.name.length, true);
    v.setUint16(28, 0, true);
    h.set(e.name, 30);
    return h;
  }

  private push(name: string, method: 0 | 8, crc: number, csize: number, usize: number, data: BlobPart) {
    const e: WriterEntry = { name: enc.encode(name), method, crc, csize, usize, offset: this.offset };
    const h = this.header(e);
    if (this.offset + h.length + csize > LIMIT_32) throw new ZipTooLargeError('Backup melebihi 4 GB.');
    this.parts.push(h as BlobPart, data);
    this.offset += h.length + csize;
    this.entries.push(e);
  }

  /** File kecil (JSON). Dikompres DEFLATE bila browser mendukung, selain itu disimpan apa adanya. */
  async addBytes(name: string, bytes: Uint8Array, compress = true): Promise<void> {
    const crc = new Crc32().update(bytes).digest();
    const deflated = compress ? await deflateRaw(bytes) : null;
    if (deflated && deflated.byteLength < bytes.byteLength) this.push(name, 8, crc, deflated.byteLength, bytes.byteLength, deflated as BlobPart);
    else this.push(name, 0, crc, bytes.byteLength, bytes.byteLength, bytes as BlobPart);
  }

  /** File besar (media) tanpa kompresi; Blob aslinya dipakai langsung. */
  addBlob(name: string, blob: Blob, crc: number): void {
    this.push(name, 0, crc, blob.size, blob.size, blob);
  }

  finish(mime = 'application/zip'): Blob {
    const cdParts: Uint8Array[] = [];
    let cdSize = 0;
    for (const e of this.entries) {
      const c = new Uint8Array(46 + e.name.length);
      const v = new DataView(c.buffer);
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, 20, true);
      v.setUint16(8, 0x0800, true);
      v.setUint16(10, e.method, true);
      v.setUint16(12, this.stamp.time, true);
      v.setUint16(14, this.stamp.date, true);
      v.setUint32(16, e.crc, true);
      v.setUint32(20, e.csize, true);
      v.setUint32(24, e.usize, true);
      v.setUint16(28, e.name.length, true);
      v.setUint32(42, e.offset, true);
      c.set(e.name, 46);
      cdParts.push(c);
      cdSize += c.length;
    }
    if (this.entries.length > 0xffff || this.offset + cdSize > LIMIT_32) throw new ZipTooLargeError('Backup melebihi batas format ZIP standar.');
    const eocd = new Uint8Array(22);
    const v = new DataView(eocd.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, this.entries.length, true);
    v.setUint16(10, this.entries.length, true);
    v.setUint32(12, cdSize, true);
    v.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...(cdParts as BlobPart[]), eocd as BlobPart], { type: mime });
  }
}

// ---------- Pembaca ZIP (hanya central directory di memori) ----------
/** ZIP yang tidak dapat dibaca dengan cara hemat memori (mis. ZIP64, terenkripsi, metode lain). */
export class ZipUnsupportedError extends Error {}

export interface ZipEntryInfo {
  name: string;
  method: number;
  crc: number;
  csize: number;
  usize: number;
  localOffset: number;
}

export class ZipIndex {
  private constructor(private file: Blob, readonly entries: Map<string, ZipEntryInfo>) {}

  static async open(file: Blob): Promise<ZipIndex> {
    const tailLen = Math.min(file.size, 22 + 0xffff);
    if (tailLen < 22) throw new ZipUnsupportedError('Terlalu kecil untuk ZIP');
    const tail = await readBlobBytes(file.slice(file.size - tailLen));
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipUnsupportedError('End of central directory tidak ditemukan');
    const ev = new DataView(tail.buffer, tail.byteOffset + eocd, 22);
    const count = ev.getUint16(10, true);
    const cdSize = ev.getUint32(12, true);
    const cdOffset = ev.getUint32(16, true);
    if (ev.getUint16(4, true) !== 0 || ev.getUint16(6, true) !== 0) throw new ZipUnsupportedError('ZIP multi-bagian');
    if (count === 0xffff || cdSize === LIMIT_32 || cdOffset === LIMIT_32) throw new ZipUnsupportedError('ZIP64');
    if (cdOffset + cdSize > file.size) throw new ZipUnsupportedError('Central directory di luar file');

    const cd = await readBlobBytes(file.slice(cdOffset, cdOffset + cdSize));
    const v = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
    const dec = new TextDecoder();
    const entries = new Map<string, ZipEntryInfo>();
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || v.getUint32(p, true) !== 0x02014b50) throw new ZipUnsupportedError('Central directory rusak');
      const flags = v.getUint16(p + 8, true);
      const nameLen = v.getUint16(p + 28, true);
      const extraLen = v.getUint16(p + 30, true);
      const commentLen = v.getUint16(p + 32, true);
      const info: ZipEntryInfo = {
        name: dec.decode(cd.subarray(p + 46, p + 46 + nameLen)),
        method: v.getUint16(p + 10, true),
        crc: v.getUint32(p + 16, true),
        csize: v.getUint32(p + 20, true),
        usize: v.getUint32(p + 24, true),
        localOffset: v.getUint32(p + 42, true),
      };
      if (flags & 0x1) throw new ZipUnsupportedError('ZIP terenkripsi');
      if (info.csize === LIMIT_32 || info.usize === LIMIT_32 || info.localOffset === LIMIT_32) throw new ZipUnsupportedError('ZIP64');
      if (info.method !== 0 && info.method !== 8) throw new ZipUnsupportedError(`Metode kompresi ${info.method}`);
      if (info.method === 0 && info.csize !== info.usize) throw new ZipUnsupportedError('Ukuran entri tidak konsisten');
      if (entries.has(info.name)) throw new ZipUnsupportedError('Nama file ganda');
      if (!info.name.endsWith('/')) entries.set(info.name, info);
      p += 46 + nameLen + extraLen + commentLen;
    }
    return new ZipIndex(file, entries);
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  private async dataStart(e: ZipEntryInfo): Promise<number> {
    const h = await readBlobBytes(this.file.slice(e.localOffset, e.localOffset + 30));
    const v = new DataView(h.buffer, h.byteOffset, h.byteLength);
    if (h.length < 30 || v.getUint32(0, true) !== 0x04034b50) throw new ZipUnsupportedError('Header lokal rusak');
    const start = e.localOffset + 30 + v.getUint16(26, true) + v.getUint16(28, true);
    if (start + e.csize > this.file.size) throw new ZipUnsupportedError('Data entri di luar file');
    return start;
  }

  /**
   * Isi entri sebagai Blob. Untuk STORE: potongan langsung dari file backup (tanpa salinan).
   * Untuk DEFLATE: didekompres dengan DecompressionStream.
   */
  async blob(name: string, type = ''): Promise<Blob> {
    const e = this.entries.get(name);
    if (!e) throw new Error(`Entri ${name} tidak ada`);
    const start = await this.dataStart(e);
    const raw = this.file.slice(start, start + e.csize, type);
    if (e.method === 0) return raw;
    if (typeof DecompressionStream === 'undefined') throw new ZipUnsupportedError('DecompressionStream tidak tersedia');
    const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))).blob();
    return type ? new Blob([out], { type }) : out;
  }

  entry(name: string): ZipEntryInfo | undefined {
    return this.entries.get(name);
  }
}
