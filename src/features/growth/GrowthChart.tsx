import { useMemo } from 'react';
import {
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
import { curvePoints, INDICATORS, type Indicator, type WhoData } from './who/zscore';

export interface ChartPoint {
  x: number;
  y: number;
  label: string;
  z?: number | null;
}

const DATA_COLOR = '#b8696c';
const CURVES = [
  { key: 'sd3', name: '+3 SD', color: '#b9b3a8', dash: '2 4' },
  { key: 'sd2', name: '+2 SD', color: '#9a948a', dash: '6 4' },
  { key: 'sd0', name: 'Median', color: '#6f6a61', dash: undefined },
  { key: 'sd-2', name: '−2 SD', color: '#9a948a', dash: '6 4' },
  { key: 'sd-3', name: '−3 SD', color: '#b9b3a8', dash: '2 4' },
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
  const curves = useMemo(
    () => (who ? curvePoints(who, indicator, sex, { from: xDomain[0], to: xDomain[1] }, { useHeight }) : []),
    [who, indicator, sex, xDomain, useHeight],
  );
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
          <CartesianGrid stroke="#ebe5da" strokeDasharray="0" vertical={false} />
          <XAxis
            type="number"
            dataKey="x"
            domain={xDomain}
            allowDataOverflow
            tickCount={7}
            tick={{ fontSize: 11, fill: '#7a766d' }}
            tickFormatter={(v: number) => fmtNum(v, isLength ? 0 : 1)}
            stroke="#d6cfc2"
            label={compact ? undefined : { value: xLabel, position: 'insideBottom', offset: -10, fontSize: 11, fill: '#7a766d' }}
          />
          <YAxis
            type="number"
            domain={yDomain}
            tick={{ fontSize: 11, fill: '#7a766d' }}
            tickFormatter={(v: number) => fmtNum(v, 1)}
            stroke="#d6cfc2"
            width={44}
            unit={compact ? '' : ''}
          />
          {curves.length > 0 &&
            CURVES.map((c) => (
              <Line
                key={c.key}
                data={curves}
                dataKey={c.key}
                name={c.name}
                stroke={c.color}
                strokeWidth={c.key === 'sd0' ? 2 : 1.5}
                strokeDasharray={c.dash}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                label={
                  compact
                    ? undefined
                    : ({ index, x, y }: { index?: number; x?: number | string; y?: number | string }) =>
                        index === curves.length - 1 ? (
                          <text key={c.key} x={Number(x) + 4} y={Number(y) + 3} fontSize={10} fill="#7a766d">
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
            dot={{ r: 4, fill: DATA_COLOR, stroke: '#fffdf9', strokeWidth: 2 }}
            activeDot={{ r: 6, fill: DATA_COLOR, stroke: '#fffdf9', strokeWidth: 2 }}
            isAnimationActive={false}
          />
          <Tooltip content={(p) => <ChartTooltip {...p} unit={ind.unit} isLength={isLength} />} cursor={{ stroke: '#d6cfc2' }} />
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
                  <line x1="0" y1="2" x2="20" y2="2" stroke="#6f6a61" strokeWidth="2" />
                </svg>
                Median WHO
              </li>
              <li className="flex items-center gap-1.5">
                <svg width="20" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="20" y2="2" stroke="#9a948a" strokeWidth="1.5" strokeDasharray="6 4" />
                </svg>
                ±2 SD
              </li>
              <li className="flex items-center gap-1.5">
                <svg width="20" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="20" y2="2" stroke="#b9b3a8" strokeWidth="1.5" strokeDasharray="2 4" />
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
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-bold text-ink">{pt.label}</p>
      <p className="text-ink/80">
        {fmtNum(pt.y, 2)} {unit} · {isLength ? `${fmtNum(pt.x, 1)} cm` : `usia ${fmtNum(pt.x, 1)} bl`}
      </p>
      {pt.z !== undefined && pt.z !== null && <p className="text-muted">z-score: {fmtNum(pt.z, 2)}</p>}
    </div>
  );
}
