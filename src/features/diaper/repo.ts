/**
 * Operasi database Jurnal Popok. Tabel `diapers` berdiri sendiri: tidak membaca, membuat,
 * atau mengubah catatan Jurnal BAB.
 */
import { db } from '../../db';
import { ValidationError } from '../../db/repo';
import { newId, nowISO } from '../../lib/id';
import { validateDiaper } from '../../lib/validation';
import type { DiaperChange, UrineLevel } from '../../types';

export interface DiaperDraft {
  id?: string;
  createdAt?: string;
  /** ISO timestamp lengkap (tanggal + jam) */
  changedAt: string;
  /** Wajib dipilih pengguna; '' = belum dipilih → ditolak */
  urine: UrineLevel | '';
  notes?: string;
}

/**
 * Tambah atau edit pergantian popok. Waktu di masa depan ditolak (pemeriksaan ketat terhadap `now`
 * untuk input pengguna; validator umum memberi toleransi kecil hanya untuk data restore).
 */
export async function saveDiaper(draft: DiaperDraft, now: number = Date.now()): Promise<DiaperChange> {
  const stamp = nowISO();
  const res = validateDiaper(
    { id: draft.id ?? newId(), changedAt: draft.changedAt, urine: draft.urine, notes: draft.notes, createdAt: draft.createdAt ?? stamp, updatedAt: stamp },
    now,
  );
  if (res.ok && Date.parse(res.value.changedAt) > now) throw new ValidationError({ changedAt: 'Waktu pergantian tidak boleh di masa depan' });
  if (!res.ok) throw new ValidationError(res.errors);
  await db.diapers.put(res.value);
  return res.value;
}

export async function deleteDiaper(id: string): Promise<void> {
  await db.diapers.delete(id);
}
