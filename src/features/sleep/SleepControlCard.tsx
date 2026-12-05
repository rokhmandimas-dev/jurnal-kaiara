import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Moon, Sun } from 'lucide-react';
import { useToast } from '../../components/ui/Toast';
import { describeDbError } from '../../db';
import { ValidationError } from '../../db/repo';
import type { SleepSession } from '../../types';
import { achievement, fmtClock, fmtDuration, rollingStats, sessionDurationMs, sleepStatus } from './logic';
import { SleepError, startSleep, wakeUp } from './repo';
import { SleepForm } from './SleepForm';
import type { TargetInfo } from './logic';

/**
 * Kartu status tidur + tombol besar Mulai Tidur / Bangun.
 * Semua angka dihitung dari timestamp tersimpan dan `now`.
 */
export function SleepControlCard({
  sessions,
  now,
  target,
  compact = false,
}: {
  sessions: SleepSession[];
  now: number;
  target: TargetInfo;
  compact?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [fix, setFix] = useState<SleepSession | null>(null);
  const st = sleepStatus(sessions, now);
  const asleep = st.state === 'asleep';
  const r24 = rollingStats(sessions, now);
  const pct = achievement(r24.totalMs, target.hours).percent;

  async function act() {
    setBusy(true);
    try {
      if (asleep) {
        const s = await wakeUp();
        toast(`Bangun pukul ${fmtClock(s.endAt)} · tidur ${fmtDuration(sessionDurationMs(s, Date.now()))}`);
      } else {
        const s = await startSleep();
        toast(`Mulai tidur pukul ${fmtClock(s.startAt)}`);
      }
    } catch (e) {
      toast(e instanceof SleepError || e instanceof ValidationError ? e.message : describeDbError(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`relative overflow-hidden ${asleep ? 'card-forest' : 'card'} p-5`} aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${asleep ? 'text-gold-300' : 'text-clay-600'}`}>
            {compact ? 'Tidur & wake window' : 'Status saat ini'}
          </p>
          <h2 className={`display mt-1 text-2xl ${asleep ? 'text-on-strong' : 'text-ink'}`}>
            {asleep ? 'Sedang tidur' : st.state === 'awake' ? 'Terjaga' : 'Belum ada catatan'}
          </h2>
          <p className={`mt-0.5 text-sm ${asleep ? 'text-on-strong-muted' : 'text-muted'}`}>
            {asleep && st.active
              ? `Sejak ${fmtClock(st.active.startAt)} · ${fmtDuration(st.activeMs)}`
              : st.state === 'awake' && st.last
                ? `Wake window ${fmtDuration(st.currentWakeMs)} · bangun ${fmtClock(st.last.endAt)}`
                : 'Tekan "Mulai Tidur" saat Kaiara tertidur.'}
          </p>
        </div>
        <span
          aria-hidden
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${asleep ? 'bg-white/10 text-gold-300' : 'bg-tile-strong text-forest-500'}`}
        >
          {asleep ? <Moon size={24} /> : <Sun size={24} />}
        </span>
      </div>

      {st.staleActive && st.active && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl bg-danger-soft p-3 text-xs text-on-danger-soft">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            Sesi tidur ini sudah berjalan {fmtDuration(st.activeMs)}. Mungkin lupa menekan "Bangun"?
            <button type="button" className="ml-1 font-bold underline" onClick={() => setFix(st.active!)}>
              Perbaiki catatan
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={act}
        disabled={busy}
        className={`mt-4 flex w-full items-center justify-center gap-2.5 rounded-full py-4 text-lg font-bold transition-all active:scale-[0.98] disabled:opacity-60 ${
          asleep ? 'bg-gold-400 text-on-gold shadow-[0_8px_20px_-8px_rgb(244_177_59/0.8)] hover:bg-gold-300' : 'bg-primary text-on-primary shadow-[0_8px_20px_-10px_rgb(15_61_58/0.7)] hover:bg-primary-hover'
        }`}
      >
        {asleep ? <Sun size={22} /> : <Moon size={22} />}
        {busy ? 'Menyimpan…' : asleep ? 'Bangun' : 'Mulai Tidur'}
      </button>

      <dl className={`mt-4 grid grid-cols-3 gap-2 text-center ${asleep ? '' : ''}`}>
        <Mini label="Tidur terakhir" value={st.last ? fmtClock(st.last.startAt) : '–'} dark={asleep} />
        <Mini label="Bangun terakhir" value={st.last?.endAt ? fmtClock(st.last.endAt) : '–'} dark={asleep} />
        <Mini label="Durasi terakhir" value={st.last ? fmtDuration(sessionDurationMs(st.last, now)) : '–'} dark={asleep} />
      </dl>

      {compact && (
        <Link
          to="/tidur"
          className={`mt-3 flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm ${asleep ? 'bg-white/10 text-on-strong' : 'bg-tile text-ink'}`}
        >
          <span>
            24 jam terakhir: <strong>{fmtDuration(r24.totalMs)}</strong> · {Math.round(pct)}% dari target {target.hours} j
          </span>
          <ChevronRight size={16} className={asleep ? 'text-gold-300' : 'text-clay-600'} />
        </Link>
      )}

      {fix && <SleepForm item={fix} onClose={() => setFix(null)} />}
    </section>
  );
}

function Mini({ label, value, dark }: { label: string; value: string; dark: boolean }) {
  return (
    <div className={`rounded-2xl px-2 py-2 ${dark ? 'bg-white/10' : 'bg-tile'}`}>
      <dt className={`text-[10px] font-bold uppercase tracking-wider ${dark ? 'text-on-strong-muted' : 'text-clay-600'}`}>{label}</dt>
      <dd className={`mt-0.5 font-display text-lg font-semibold ${dark ? 'text-on-strong' : 'text-ink'}`}>{value}</dd>
    </div>
  );
}
