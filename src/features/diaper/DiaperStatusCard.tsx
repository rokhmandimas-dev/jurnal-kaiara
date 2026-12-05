import { Link } from 'react-router-dom';
import { Baby, ChevronRight, RefreshCw } from 'lucide-react';
import { format, isSameDay, subDays } from 'date-fns';
import type { DiaperChange } from '../../types';
import { urineLabel } from '../../lib/constants';
import { countToday, fmtClock, fmtGap, latestChange, timeSinceLast } from './logic';

/** "Hari ini" / "Kemarin" / "3 Des" untuk tanggal lokal pergantian terakhir. */
function dayWord(iso: string, now: number): string {
  const d = new Date(iso);
  if (isSameDay(d, new Date(now))) return 'Hari ini';
  if (isSameDay(d, subDays(new Date(now), 1))) return 'Kemarin';
  return format(d, 'd/M');
}

/**
 * Ringkasan pergantian popok. Semua angka dihitung dari timestamp tersimpan dan `now`
 * (diperbarui saat aplikasi kembali aktif), bukan dari timer.
 * - Halaman Jurnal Popok: dengan tombol "Ganti Popok Sekarang".
 * - Dashboard (`compact`): hanya ringkasan + tautan ke Jurnal Popok.
 */
export function DiaperStatusCard({ list, now, onChangeNow, compact = false }: { list: DiaperChange[]; now: number; onChangeNow?: () => void; compact?: boolean }) {
  const last = latestChange(list);
  const since = timeSinceLast(list, now);
  const today = countToday(list, now);

  return (
    <section className="card p-5" aria-live="polite" data-testid={compact ? 'diaper-summary' : 'diaper-status'}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-clay-600">{compact ? 'Jurnal Popok' : 'Pergantian terakhir'}</p>
          <h2 className="display mt-1 text-2xl text-ink">{last ? `${fmtGap(since)} lalu` : 'Belum ada catatan'}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {last ? `${dayWord(last.changedAt, now)} pukul ${fmtClock(last.changedAt)} · pipis ${urineLabel(last.urine).toLowerCase()}` : 'Catat setiap kali popok diganti.'}
          </p>
        </div>
        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-tile-strong text-forest-500">
          <Baby size={24} />
        </span>
      </div>

      {onChangeNow && (
        <button
          type="button"
          onClick={onChangeNow}
          className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-full bg-primary py-4 text-lg font-bold text-on-primary shadow-[0_8px_20px_-10px_rgb(15_61_58/0.7)] transition-all hover:bg-primary-hover active:scale-[0.98]"
        >
          <RefreshCw size={22} />
          Ganti Popok Sekarang
        </button>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Mini label="Terakhir" value={last ? fmtClock(last.changedAt) : '–'} />
        <Mini label="Sejak itu" value={last ? fmtGap(since) : '–'} />
        <Mini label="Hari ini" value={`${today}×`} />
      </dl>

      {compact && (
        <Link to="/popok" className="mt-3 flex items-center justify-between rounded-2xl bg-tile px-3.5 py-2.5 text-sm text-ink">
          <span>Buka Jurnal Popok</span>
          <ChevronRight size={16} className="text-clay-600" />
        </Link>
      )}
    </section>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-tile px-2 py-2">
      <dt className="text-[10px] font-bold uppercase tracking-wider text-clay-600">{label}</dt>
      <dd className="mt-0.5 font-display text-lg font-semibold text-ink">{value}</dd>
    </div>
  );
}
