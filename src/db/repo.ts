import type { Table } from 'dexie';
import { db } from '.';
import { newId, nowISO } from '../lib/id';
import { firstError, type Result } from '../lib/validation';
import type { ChildProfile, DocumentationItem, MediaRecord } from '../types';

export class ValidationError extends Error {
  constructor(public errors: Record<string, string>) {
    super(firstError(errors));
  }
}

export interface MediaChanges {
  /** Media baru yang sudah disiapkan (belum tersimpan) */
  added: MediaRecord[];
  /** ID media lama yang dihapus pengguna */
  removed: string[];
}

export const noMediaChanges: MediaChanges = { added: [], removed: [] };

type WithMedia = { id: string; mediaIds: string[]; createdAt: string; updatedAt: string };

/**
 * Menyimpan record yang memiliki lampiran media secara atomik:
 * record, media baru, dan penghapusan media lama dilakukan dalam satu transaksi.
 */
export async function saveRecord<T extends WithMedia>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: Table<T, string, any>,
  draft: Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'mediaIds'> & Partial<WithMedia>,
  validate: (input: unknown) => Result<T>,
  media: MediaChanges = noMediaChanges,
): Promise<T> {
  const now = nowISO();
  const kept = (draft.mediaIds ?? []).filter((id) => !media.removed.includes(id));
  const candidate = {
    ...draft,
    id: draft.id ?? newId(),
    createdAt: draft.createdAt ?? now,
    updatedAt: now,
    mediaIds: [...kept, ...media.added.map((m) => m.id)],
  };
  const res = validate(candidate);
  if (!res.ok) throw new ValidationError(res.errors);
  await db.transaction('rw', table, db.media, async () => {
    if (media.added.length) await db.media.bulkAdd(media.added);
    await table.put(res.value);
    if (media.removed.length) await db.media.bulkDelete(media.removed);
  });
  return res.value;
}

export async function deleteRecord<T extends WithMedia>(// eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: Table<T, string, any>, id: string): Promise<void> {
  await db.transaction('rw', table, db.media, async () => {
    const rec = await table.get(id);
    if (!rec) return;
    if (rec.mediaIds?.length) await db.media.bulkDelete(rec.mediaIds);
    await table.delete(id);
  });
}

/** Simpan record tanpa media (mis. pertumbuhan). */
export async function saveSimple<T extends { id: string; createdAt: string; updatedAt: string }>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: Table<T, string, any>,
  draft: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<T, 'id' | 'createdAt'>>,
  validate: (input: unknown) => Result<T>,
): Promise<T> {
  const now = nowISO();
  const res = validate({ ...draft, id: draft.id ?? newId(), createdAt: draft.createdAt ?? now, updatedAt: now });
  if (!res.ok) throw new ValidationError(res.errors);
  await table.put(res.value);
  return res.value;
}

export async function saveProfile(
  profile: ChildProfile,
  validate: (input: unknown) => Result<ChildProfile>,
  newPhoto: MediaRecord | null,
  removePhoto: boolean,
): Promise<ChildProfile> {
  const oldId = profile.photoMediaId;
  const photoMediaId = newPhoto ? newPhoto.id : removePhoto ? undefined : oldId;
  const res = validate({ ...profile, photoMediaId, updatedAt: nowISO() });
  if (!res.ok) throw new ValidationError(res.errors);
  await db.transaction('rw', db.profile, db.media, async () => {
    if (newPhoto) await db.media.add(newPhoto);
    await db.profile.put(res.value);
    if (oldId && oldId !== photoMediaId) await db.media.delete(oldId);
  });
  return res.value;
}

export async function addDocumentation(
  items: { media: MediaRecord; date: string; category: string; description?: string }[],
  validate: (input: unknown) => Result<DocumentationItem>,
): Promise<number> {
  const now = nowISO();
  const docs = items.map((it) => {
    const res = validate({
      id: newId(),
      date: it.date,
      category: it.category,
      description: it.description,
      mediaId: it.media.id,
      createdAt: now,
      updatedAt: now,
    });
    if (!res.ok) throw new ValidationError(res.errors);
    return res.value;
  });
  await db.transaction('rw', db.documents, db.media, async () => {
    await db.media.bulkAdd(items.map((i) => i.media));
    await db.documents.bulkAdd(docs);
  });
  return docs.length;
}

export async function deleteDocumentation(id: string): Promise<void> {
  await db.transaction('rw', db.documents, db.media, async () => {
    const d = await db.documents.get(id);
    if (!d) return;
    await db.media.delete(d.mediaId);
    await db.documents.delete(id);
  });
}
