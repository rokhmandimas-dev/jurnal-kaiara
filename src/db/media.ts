import { db } from '.';
import { newId, nowISO } from '../lib/id';
import { maybeCompressImage } from '../lib/image';
import { hasRoomFor } from '../lib/storage';
import { fmtBytes } from '../lib/format';
import { getSetting, SETTING_KEYS } from './settings';
import type { MediaKind, MediaMeta, MediaRecord } from '../types';

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export class MediaError extends Error {}

export function mediaKindOf(mime: string): MediaKind | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

/** Menyiapkan file (validasi + kompresi opsional) tanpa menyimpan. */
export async function prepareMedia(file: File, allowVideo = true): Promise<MediaRecord> {
  const kind = mediaKindOf(file.type);
  if (!kind) throw new MediaError(`"${file.name}" bukan foto atau video.`);
  if (kind === 'video' && !allowVideo) throw new MediaError('Bagian ini hanya menerima foto.');
  const max = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > max) throw new MediaError(`"${file.name}" terlalu besar (maks. ${fmtBytes(max)}).`);

  let blob: Blob = file;
  if (kind === 'image' && (await getSetting(SETTING_KEYS.compressPhotos, true))) {
    blob = await maybeCompressImage(file);
  }
  const room = await hasRoomFor(blob.size);
  if (!room.ok) {
    throw new MediaError('Ruang penyimpanan browser tidak cukup. Buat backup lalu hapus media yang tidak diperlukan.');
  }
  return {
    id: newId(),
    kind,
    mime: blob.type || file.type,
    name: file.name.slice(0, 200),
    size: blob.size,
    createdAt: nowISO(),
    blob,
  };
}

export async function getMediaMeta(ids: string[]): Promise<MediaMeta[]> {
  const rows = await db.media.bulkGet(ids);
  return rows.filter((r): r is MediaRecord => !!r).map(({ blob: _b, ...meta }) => meta);
}

export async function deleteMedia(ids: string[]): Promise<void> {
  if (ids.length) await db.media.bulkDelete(ids);
}
