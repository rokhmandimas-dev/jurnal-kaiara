import { fmtNum } from '../../lib/format';
import { describeZ } from './who/zscore';

const TONES = {
  ok: 'bg-forest-50 text-forest-500',
  watch: 'bg-gold-100 text-gold-700',
  alert: 'bg-danger-soft text-on-danger-soft',
};

export function ZScoreBadge({ label, z }: { label: string; z: number | null | undefined }) {
  if (z === null || z === undefined) return null;
  const band = describeZ(z);
  return (
    <span className={`chip ${TONES[band.tone]}`} title={band.label}>
      {label} z {fmtNum(z, 2)}
    </span>
  );
}

export function ZScoreDetail({ z }: { z: number | null | undefined }) {
  if (z === null || z === undefined) return <p className="text-sm text-muted">Z-score tidak tersedia untuk data ini.</p>;
  const band = describeZ(z);
  return (
    <div className={`rounded-2xl px-3.5 py-2.5 text-sm ${TONES[band.tone]}`}>
      <p className="font-bold">
        z-score {fmtNum(z, 2)} · {band.label}
      </p>
      {band.advice && <p className="mt-0.5 text-xs">{band.advice}</p>}
    </div>
  );
}
