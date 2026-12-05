import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Sex } from '../../types';
import { fmtNum } from '../../lib/format';
import { useTheme } from '../../hooks/useTheme';
import { curvePoints, INDICATORS, type Indicator, type WhoData } from './who/zscore';

export interface ChartPoint {
  x: number;
  y: number;
  label: string;
  z?: number | null;
}

/*
 * Warna grafik mengikuti design system (src/styles/index.css), terang & gelap.
 * Data anak = Terracotta (paling menonjol); kurva acuan WHO memakai Deep Forest & Warm Sand.
 * Terang: clay-500 #B4503B di paper = 4,7:1. Gelap: #F0A08C di paper gelap = 6,7:1.
 */
const PALETTES = {
  light: {
    data: '#b4503b', paper: '#fbf7f0', median: '#3f6f69', sd2: '#8e7250', sd3: '#bc9c72',
    band: '#3f6f69', bandOpacity: 0.14, grid: '#e8d6be', axis: '#d8be9b', tick: '#55665f',
  },
  dark: {
    data: '#f0a08c', paper: '#12332f', median: '#8db3ac', sd2: '#b9a68a', sd3: '#7f8f85',
    band: '#8db3ac', bandOpacity: 0.12, grid: '#244743', axis: '#3b5d58', tick: '#a9bab3',
  },
} as const;
const CURVE_DEFS = [
  { key: 'sd3', name: '+3 SD', tone: 'sd3', dash: '2 4' },
  { key: 'sd2', name: '+2 SD', tone: 'sd2', dash: '6 4' },
  { key: 'sd0', name: 'Median', tone: 'median', dash: undefined },
  { key: 'sd-2', name: '−2 SD', tone: 'sd2', dash: '6 4' },
  { key: 'sd-3', name: '−3 SD', tone: 'sd3', dash: '2 4' },
] as const;

export function GrowthChart({
  points,
  indicator,
  who,
  sex,
  xDomain,
  useHeight = false,
  height = 300,
  compact = false,
}: {
  points: ChartPoint[];
  indicator: Indicator;
  who: WhoData | null;
  sex: Sex;
  xDomain: [number, number];
  useHeight?: boolean;
  height?: number;
  compact?: boolean;
}) {
  const ind = INDICATORS.find((i) => i.value === indicator)!;
  const C = PALETTES[useTheme().resolved];
  const DATA_COLOR = C.data;
  const PAPER = C.paper;
  const GRID = C.grid;
  const AXIS = C.axis;
  const TICK = C.tick;
  const MEDIAN_COLOR = C.median;
  const SD2_COLOR = C.sd2;
  const SD3_COLOR = C.sd3;
  const BAND_COLOR = C.band;
  const curves = useMemo(
    () => (who ? curvePoints(who, indicator, sex, { from: xDomain[0], to: xDomain[1] }, { useHeight }) : []),
    [who, indicator, sex, xDomain, useHeight],
  );
  // Pita −2..+2 SD hanya untuk tampilan; nilai kurva WHO tidak diubah.
  const band = useMemo(() => curves.map((c) => ({ x: c.x, band: [c['sd-2'], c.sd2] as [number, number] })), [curves]);
  const isLength = indicator === 'wflh';
  const xLabel = isLength ? (useHeight ? 'Tinggi badan (cm)' : 'Panjang badan (cm)') : 'Usia (bulan)';

  const yDomain = useMemo<[number, number]>(() => {
    const ys = [...points.map((p) => p.y)];
    for (const c of curves) ys.push(c['sd-3'], c.sd3);
    if (!ys.length) return [0, 1];
    const min = Math.min(...ys);
    const max = Math.max(...ys);
    const pad = (max - min) * 0.05 || 1;
    return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
  }, [points, curves]);

  return (
    <div role="img" aria-label={`Grafik ${ind.label}`}>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart margin={{ top: 8, right: compact ? 8 : 44, bottom: compact ? 0 : 16, left: -8 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="0" vertical={false} />
          <XAxis
            type="number"
            dataKey="x"
            domain={xDomain}
            allowDataOverflow
            tickCount={7}
            tick={{ fontSize: 11, fill: TICK }}
            tickFormatter={(v: number) => fmtNum(v, isLength ? 0 : 1)}
            stroke={AXIS}
            label={compact ? undefined : { value: xLabel, position: 'insideBottom', offset: -10, fontSize: 11, fill: TICK }}
          />
          <YAxis
            type="number"
            domain={yDomain}
            tick={{ fontSize: 11, fill: TICK }}
            tickFormatter={(v: number) => fmtNum(v, 1)}
            stroke={AXIS}
            width={44}
            unit={compact ? '' : ''}
          />
          {band.length > 0 && (
            <Area
              data={band}
              dataKey="band"
              name="Rentang ±2 SD"
              stroke="none"
              fill={BAND_COLOR}
              fillOpacity={C.bandOpacity}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
          {curves.length > 0 &&
            CURVE_DEFS.map((c) => (
              <Line
                key={c.key}
                data={curves}
                dataKey={c.key}
                name={c.name}
                stroke={C[c.tone]}
                strokeWidth={c.key === 'sd0' ? 1.75 : 1.25}
                strokeDasharray={c.dash}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                label={
                  compact
                    ? undefined
                    : ({ index, x, y }: { index?: number; x?: number | string; y?: number | string }) =>
                        index === curves.length - 1 ? (
                          <text key={c.key} x={Number(x) + 4} y={Number(y) + 3} fontSize={10} fill={TICK}>
                            {c.name}
                          </text>
                        ) : null
                }
              />
            ))}
          <Line
            data={points}
            dataKey="y"
            name="Anak"
            stroke={DATA_COLOR}
            strokeWidth={2}
            dot={{ r: 4, fill: DATA_COLOR, stroke: PAPER, strokeWidth: 2 }}
            activeDot={{ r: 6, fill: DATA_COLOR, stroke: PAPER, strokeWidth: 2 }}
            isAnimationActive={false}
          />
          <Tooltip content={(p) => <ChartTooltip {...p} unit={ind.unit} isLength={isLength} />} cursor={{ stroke: AXIS }} />
        </ComposedChart>
      </ResponsiveContainer>
      {!compact && (
        <ul className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legenda">
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-5 rounded" style={{ background: DATA_COLOR }} />
            <span className="h-2 w-2 rounded-full" style={{ background: DATA_COLOR }} />
            Pengukuran anak
          </li>
          {who && (
            <>
              <li className="flex items-center gap-1.5">
                <svg width="20" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="20" y2="2" stroke={MEDIAN_COLOR} strokeWidth="2" />
                </svg>
                Median WHO
              </li>
              <li className="flex items-center gap-1.5">
                <svg width="20" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="20" y2="2" stroke={SD2_COLOR} strokeWidth="1.5" strokeDasharray="6 4" />
                </svg>
                ±2 SD
              </li>
              <li className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-5 rounded-sm" style={{ background: BAND_COLOR, opacity: 0.22 }} />
                Rentang −2 s.d. +2 SD
              </li>
              <li className="flex items-center gap-1.5">
                <svg width="20" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="20" y2="2" stroke={SD3_COLOR} strokeWidth="1.5" strokeDasharray="2 4" />
                </svg>
                ±3 SD
              </li>
            </>
          )}
        </ul>
      )}
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  unit,
  isLength,
}: { active?: boolean; payload?: ReadonlyArray<{ name?: unknown; payload?: unknown }>; unit: string; isLength: boolean }) {
  if (!active || !payload?.length) return null;
  const child = payload.find((p) => p.name === 'Anak');
  const pt = child?.payload as ChartPoint | undefined;
  if (!pt || !('label' in pt)) return null;
  return (
    <div className="rounded-2xl border border-sand-200 bg-paper px-3 py-2 text-xs shadow-lg">
      <p className="font-bold text-clay-600">{pt.label}</p>
      <p className="text-ink/80">
        {fmtNum(pt.y, 2)} {unit} · {isLength ? `${fmtNum(pt.x, 1)} cm` : `usia ${fmtNum(pt.x, 1)} bl`}
      </p>
      {pt.z !== undefined && pt.z !== null && <p className="text-muted">z-score: {fmtNum(pt.z, 2)}</p>}
    </div>
  );
}
