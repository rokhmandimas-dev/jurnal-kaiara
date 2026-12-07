/**
 * Sinkron berkas foto/video (M9). Berjalan SETELAH sinkron catatan:
 *  1. Unggah: setiap media lokal yang belum ada di cloud → register_media → unggah ke Storage
 *     (path dari server) → confirm_media_upload.
 *  2. Unduh: setiap media yang di server berstatus 'uploaded' tetapi belum ada di HP ini →
 *     unduh berkas dan simpan ke tabel `media` lokal (tampil otomatis di catatan/profil).
 * Dibatasi per putaran supaya hemat kuota & baterai; sisanya dilanjutkan putaran berikutnya.
 * Data lokal tidak pernah dihapus oleh modul ini.
 */
import type { JurnalDB } from '../../db/schema';
import type { MediaRecord } from '../../types';
import type { MediaSyncRow } from './types';

export type MediaRpcResult = { ok: true; storage_path?: string; upload_state?: string } | { ok: false; code: string };

export interface MediaTransport {
  register(args: {
    familyId: string; deviceId: string; mediaId: string; kind: string; mime: string; name: string; size: number; sha256: string; createdAt: string;
  }): Promise<MediaRpcResult>;
  confirm(familyId: string, deviceId: string, mediaId: string): Promise<MediaRpcResult>;
  markNotUploadable(familyId: string, deviceId: string, mediaId: string, reason: 'too_large' | 'empty' | 'unsupported'): Promise<MediaRpcResult>;
  /** Unggah; 'exists' bila objek sudah ada (unggahan sebelumnya berhasil tetapi konfirmasi terputus). */
  upload(path: string, blob: Blob, mime: string): Promise<'ok' | 'exists'>;
  download(path: string): Promise<Blob>;
}

export interface MediaSyncReport {
  uploaded: number;
  downloaded: number;
  /** Masih ada pekerjaan tersisa (batas per putaran tercapai). */
  more: boolean;
}

const MAX_UP = 5;
const MAX_DOWN = 10;
/** Galat yang tidak akan membaik dengan mencoba ulang. */
const PERMANENT = new Set(['invalid_argument', 'media_conflict', 'not_uploadable']);

export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class MediaSyncer {
  constructor(
    private db: JurnalDB,
    private t: MediaTransport,
    private now: () => number = () => Date.now(),
  ) {}

  async runOnce(familyId: string, deviceId: string): Promise<MediaSyncReport> {
    const up = await this.uploadPass(familyId, deviceId);
    const down = await this.downloadPass();
    return { uploaded: up.done, downloaded: down.done, more: up.more || down.more };
  }

  /** Jumlah untuk ditampilkan di UI. */
  async counts(): Promise<{ toUpload: number; toDownload: number; failed: number }> {
    const localIds = new Set((await this.db.media.toCollection().primaryKeys()) as string[]);
    const rows = new Map((await this.db.mediaSync.toArray()).map((r) => [r.id, r]));
    let toUpload = 0;
    let failed = 0;
    for (const id of localIds) {
      const r = rows.get(id);
      if (r?.remote && r.remote.uploadState !== 'pending') continue;
      if (r?.error && PERMANENT.has(r.error)) failed++;
      else toUpload++;
    }
    let toDownload = 0;
    for (const r of rows.values()) if (r.remote?.uploadState === 'uploaded' && !localIds.has(r.id)) toDownload++;
    return { toUpload, toDownload, failed };
  }

  private async uploadPass(familyId: string, deviceId: string) {
    const ids = (await this.db.media.toCollection().primaryKeys()) as string[];
    let done = 0;
    let attempted = 0;
    let more = false;
    for (const id of ids) {
      const row: MediaSyncRow = (await this.db.mediaSync.get(id)) ?? { id };
      if (row.remote && row.remote.uploadState !== 'pending') continue;
      if (row.error && PERMANENT.has(row.error)) continue;
      if (row.nextTryAt && row.nextTryAt > this.now()) continue;
      if (attempted >= MAX_UP) {
        more = true;
        break;
      }
      attempted++;
      const media = await this.db.media.get(id);
      if (!media) continue;
      try {
        if (await this.uploadOne(familyId, deviceId, media, row)) done++;
      } catch (e) {
        // jaringan / server: coba lagi nanti, data lokal tetap aman
        await this.fail(row, e instanceof Error ? e.message : 'network');
        if (e instanceof TypeError) throw e; // offline: hentikan putaran
      }
    }
    return { done, more };
  }

  /** true bila berkas kini tersedia di cloud. */
  private async uploadOne(familyId: string, deviceId: string, m: MediaRecord, row: MediaSyncRow): Promise<boolean> {
    row.localSha ??= await sha256Hex(m.blob);
    const size = m.blob.size;
    const mime = (m.mime || m.blob.type || '').toLowerCase();
    if (!/^(image|video)\/[a-z0-9.+-]+$/.test(mime)) {
      await this.fail(row, 'invalid_argument');
      return false;
    }
    const reg = await this.t.register({
      familyId, deviceId, mediaId: m.id, kind: m.kind, mime, name: (m.name || '').slice(0, 255), size, sha256: row.localSha, createdAt: m.createdAt,
    });
    if (!reg.ok) {
      await this.fail(row, reg.code);
      return false;
    }
    const path = reg.storage_path!;
    row.remote = { kind: m.kind, mime, name: m.name, size, createdAt: m.createdAt, uploadState: reg.upload_state as 'pending', storagePath: path };
    if (reg.upload_state !== 'pending') {
      await this.ok(row);
      return reg.upload_state === 'uploaded';
    }
    await this.t.upload(path, m.blob, mime);
    const conf = await this.t.confirm(familyId, deviceId, m.id);
    if (!conf.ok) {
      await this.fail(row, conf.code);
      return false;
    }
    row.remote.uploadState = 'uploaded';
    await this.ok(row);
    return true;
  }

  private async downloadPass() {
    const local = new Set((await this.db.media.toCollection().primaryKeys()) as string[]);
    const rows = (await this.db.mediaSync.toArray()).filter((r) => r.remote?.uploadState === 'uploaded' && !local.has(r.id));
    let done = 0;
    let attempted = 0;
    for (const row of rows) {
      if (row.nextTryAt && row.nextTryAt > this.now()) continue;
      if (attempted >= MAX_DOWN) return { done, more: true };
      attempted++;
      const r = row.remote!;
      try {
        const blob = await this.t.download(r.storagePath);
        const typed = blob.type ? blob : new Blob([blob], { type: r.mime });
        await this.db.media.put({ id: row.id, kind: r.kind as MediaRecord['kind'], mime: r.mime, name: r.name, size: r.size, createdAt: r.createdAt, blob: typed });
        await this.ok(row);
        done++;
      } catch (e) {
        await this.fail(row, e instanceof Error ? e.message : 'network');
        if (e instanceof TypeError) throw e;
      }
    }
    return { done, more: false };
  }

  private async ok(row: MediaSyncRow) {
    delete row.error;
    delete row.tries;
    delete row.nextTryAt;
    await this.db.mediaSync.put(row);
  }

  private async fail(row: MediaSyncRow, code: string) {
    const tries = (row.tries ?? 0) + 1;
    row.tries = tries;
    row.error = code;
    // 30 dtk, 1 mnt, 2 mnt, … maksimal 30 mnt
    row.nextTryAt = this.now() + Math.min(30_000 * 2 ** (tries - 1), 30 * 60_000);
    await this.db.mediaSync.put(row);
  }
}
