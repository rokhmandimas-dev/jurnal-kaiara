import type { VaccineRecord, VaccineStatus } from '../../types';
import { todayISO } from '../../lib/dates';

/**
 * Status efektif: "Terjadwal" yang tanggalnya sudah lewat ditampilkan sebagai
 * "Terlewat" (status tersimpan tidak diubah diam-diam).
 */
export function effectiveStatus(v: VaccineRecord, today = todayISO()): VaccineStatus {
  if (v.status === 'terjadwal' && v.scheduledDate && v.scheduledDate < today) return 'terlewat';
  return v.status;
}

/** Tanggal acuan untuk jadwal berikutnya (jadwal, atau dosis berikutnya dari vaksin yang sudah diberikan). */
export interface UpcomingVaccine {
  record: VaccineRecord;
  date: string;
  kind: 'scheduled' | 'nextDose';
}

export function upcomingVaccines(list: VaccineRecord[], today = todayISO()): UpcomingVaccine[] {
  const out: UpcomingVaccine[] = [];
  for (const v of list) {
    if (v.status === 'terjadwal' && v.scheduledDate && v.scheduledDate >= today) out.push({ record: v, date: v.scheduledDate, kind: 'scheduled' });
    if (v.status === 'sudah' && v.nextDoseDate && v.nextDoseDate >= today) out.push({ record: v, date: v.nextDoseDate, kind: 'nextDose' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
