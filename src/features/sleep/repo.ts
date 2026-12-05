/**
 * Operasi database modul tidur. Setiap operasi berjalan dalam transaksi IndexedDB sehingga
 * pemeriksaan "hanya satu sesi aktif" dan "tidak bertabrakan" tidak bisa dilewati oleh
 * klik ganda atau dua tab yang terbuka bersamaan.
 */
import { db } from '../../db';
import { ValidationError } from '../../db/repo';
import { newId, nowISO } from '../../lib/id';
import { validateSleep } from '../../lib/validation';
import type { SleepSession, SleepType } from '../../types';
import { fmtClock, guessSleepType, sessionInterval } from './logic';

export class SleepError extends Error {}

/** Tombol "Mulai Tidur": membuat sesi baru dari timestamp sekarang. */
export async function startSleep(now: number = Date.now()): Promise<SleepSession> {
  return db.transaction('rw', db.sleep, async () => {
    const active = await db.sleep.filter((s) => !s.endAt).first();
    if (active) throw new SleepError('Masih ada sesi tidur yang berjalan. Tekan "Bangun" atau perbaiki catatan terlebih dahulu.');
    const latest = await db.sleep.orderBy('startAt').last();
    if (latest?.endAt && Date.parse(latest.endAt) > now)
      throw new SleepError('Jam perangkat lebih awal dari waktu bangun terakhir. Periksa pengaturan jam perangkat.');
    const iso = new Date(now).toISOString();
    const res = validateSleep({ id: newId(), startAt: iso, type: guessSleepType(new Date(now)), createdAt: iso, updatedAt: iso }, now);
    if (!res.ok) throw new ValidationError(res.errors);
    await db.sleep.add(res.value);
    return res.value;
  });
}

/** Tombol "Bangun": menutup sesi aktif dengan timestamp sekarang. */
export async function wakeUp(now: number = Date.now()): Promise<SleepSession> {
  return db.transaction('rw', db.sleep, async () => {
    const active = await db.sleep.filter((s) => !s.endAt).first();
    if (!active) throw new SleepError('Tidak ada sesi tidur yang sedang berjalan.');
    const res = validateSleep({ ...active, endAt: new Date(now).toISOString(), updatedAt: nowISO() }, now);
    if (!res.ok) {
      throw new SleepError(
        `${Object.values(res.errors)[0]} Sesi dimulai pukul ${fmtClock(active.startAt)} — gunakan "Perbaiki" untuk mengisi waktu bangun yang benar.`,
      );
    }
    await db.sleep.put(res.value);
    return res.value;
  });
}

export interface SleepDraft {
  id?: string;
  createdAt?: string;
  startAt: string;
  endAt?: string;
  type: SleepType;
  notes?: string;
}

/** Tambah/edit sesi (koreksi catatan yang lupa). Menolak sesi yang bertabrakan atau aktif ganda. */
export async function saveSleep(draft: SleepDraft, now: number = Date.now()): Promise<SleepSession> {
  const stamp = new Date(now).toISOString();
  const res = validateSleep({ ...draft, id: draft.id ?? newId(), createdAt: draft.createdAt ?? stamp, updatedAt: stamp }, now);
  if (!res.ok) throw new ValidationError(res.errors);
  const rec = res.value;
  await db.transaction('rw', db.sleep, async () => {
    const others = (await db.sleep.toArray()).filter((s) => s.id !== rec.id);
    if (!rec.endAt && others.some((s) => !s.endAt))
      throw new ValidationError({ endAt: 'Sudah ada sesi tidur lain yang sedang berjalan. Isi waktu bangun untuk sesi ini.' });
    const mine = sessionInterval(rec, now);
    const clash = others.find((s) => {
      const o = sessionInterval(s, now);
      return mine.start < o.end && o.start < mine.end;
    });
    if (clash)
      throw new ValidationError({
        startAt: `Bertabrakan dengan sesi lain (${fmtClock(clash.startAt)}–${clash.endAt ? fmtClock(clash.endAt) : 'sekarang'}). Ubah waktunya atau edit sesi tersebut.`,
      });
    await db.sleep.put(rec);
  });
  return rec;
}

export async function deleteSleep(id: string): Promise<void> {
  await db.sleep.delete(id);
}
