import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Segmented } from '../../components/ui/Segmented';
import { useTheme } from '../../hooks/useTheme';
import { fmtNum } from '../../lib/format';
import type { SleepSession } from '../../types';
import { dailySeries, fmtDuration, HOUR, weeklySeries, type DayPoint } from './logic';

/*
 * Warna data: tidur malam = Deep Forest, tidur siang = Terracotta, garis target = Golden Hour gelap.
 * Kontras elemen grafis ≥ 3:1 terhadap permukaan kartu di kedua mode.
 */
const PALETTE = {
  light: { malam: '#3f6f69', siang: '#b4503b', wake: '#3f6f69', target: '#a86f0c', grid: '#e8d6be', tick: '#4e5f58' },
  dark: { malam: '#8db3ac', siang: '#f0a08c', wake: '#8db3ac', target: '#f7c566', grid: '#244743', tick: '#a9bab3' },
} as const;

type Mode = 'tidur' | 'wake';
type Span = 'harian' | 'mingguan';

export function SleepCharts({ sessions, now, targetHours }: { sessions: SleepSession[]; now: number; targetHours: number }) {
  const [mode, setMode] = useState<Mode>('tidur');
  const [span, setSpan] = useState<Span>('harian');
  const C = PALETTE[useTheme().resolved];
  // Dibulatkan ke menit agar tidak menghitung ulang setiap render.
  const minute = Math.floor(now / 60_000);
  const data = useMemo(
    () => (span === 'harian' ? dailySeries(sessions, minute * 60_000, 14) : weeklySeries(sessions, minute * 60_000, 8)),
    [sessions, span, minute],
  );
  const hasData = data.some((d) => (mode === 'tidur' ? d.total > 0 : d.wakeAvg !== null));

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Segmented<Mode> ariaLabel="Data grafik" value={mode} onChange={setMode} options={[{ value: 'tidur', label: 'Tidur' }, { value: 'wake', label: 'Wake window' }]} />
        <Segmented<Span> ariaLabel="Rentang grafik" value={span} onChange={setSpan} options={[{ value: 'harian', label: 'Harian' }, { value: 'mingguan', label: 'Mingguan' }]} />
      </div>
      <p className="mb-2 text-xs text-muted">
        {mode === 'tidur'
          ? span === 'harian'
            ? 'Total tidur per hari kalender, 14 hari terakhir (jam).'
            : 'Rata-rata tidur per hari dalam tiap minggu, 8 minggu terakhir (jam).'
          : span === 'harian'
            ? 'Rata-rata wake window yang selesai per hari, 14 hari terakhir (jam).'
            : 'Rata-rata wake window per minggu, 8 minggu terakhir (jam).'}
      </p>
      {!hasData ? (
        <p className="rounded-2xl bg-tile px-3 py-8 text-center text-sm text-muted">Belum ada data untuk grafik ini.</p>
      ) : (
        <div role="img" aria-label={mode === 'tidur' ? 'Grafik durasi tidur' : 'Grafik wake window'}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: C.tick }} stroke={C.grid} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: C.tick }} stroke={C.grid} allowDecimals={false} />
              <Tooltip content={(p) => <ChartTip {...p} mode={mode} />} cursor={{ fill: C.grid, opacity: 0.4 }} />
              {mode === 'tidur' ? (
                <>
                  <Bar dataKey="malam" name="Malam" stackId="t" fill={C.malam} isAnimationActive={false} />
                  <Bar dataKey="siang" name="Siang" stackId="t" fill={C.siang} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <ReferenceLine y={targetHours} stroke={C.target} strokeDasharray="5 4" strokeWidth={1.5} />
                </>
              ) : (
                <Bar dataKey="wakeAvg" name="Wake window" fill={C.wake} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              )}
            </BarChart>
          </ResponsiveContainer>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legenda">
            {mode === 'tidur' ? (
              <>
                <Legend color={C.malam} label="Tidur malam" />
                <Legend color={C.siang} label="Tidur siang" />
                <li className="flex items-center gap-1.5">
                  <svg width="18" height="4" aria-hidden>
                    <line x1="0" y1="2" x2="18" y2="2" stroke={C.target} strokeWidth="2" strokeDasharray="5 3" />
                  </svg>
                  Target {fmtNum(targetHours, 1)} j / 24 jam
                </li>
              </>
            ) : (
              <Legend color={C.wake} label="Rata-rata wake window" />
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </li>
  );
}

function ChartTip({ active, payload, mode }: { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }>; mode: Mode }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload as DayPoint | undefined;
  if (!d) return null;
  return (
    <div className="rounded-2xl border border-sand-200 bg-paper px-3 py-2 text-xs shadow-lg">
      <p className="font-bold text-clay-600">{d.label}</p>
      {mode === 'tidur' ? (
        <>
          <p>Total: {fmtDuration(d.total * HOUR)}</p>
          <p className="text-muted">
            Malam {fmtDuration(d.malam * HOUR)} · Siang {fmtDuration(d.siang * HOUR)}
          </p>
        </>
      ) : (
        <p>Rata-rata: {d.wakeAvg === null ? '–' : fmtDuration(d.wakeAvg * HOUR)}</p>
      )}
    </div>
  );
}
