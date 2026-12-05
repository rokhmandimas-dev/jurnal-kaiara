import { Droplet, DropletOff } from 'lucide-react';
import type { UrineLevel } from '../../types';

/** Ikon tingkat pipis: tanpa tetes / 1 / 2 / 3 tetes. Bentuk + jumlah, tidak hanya warna. */
export function UrineIcon({ level, size = 18 }: { level: UrineLevel; size?: number }) {
  if (level === 'tidak_ada') return <DropletOff size={size} aria-hidden />;
  const n = level === 'sedikit' ? 1 : level === 'sedang' ? 2 : 3;
  return (
    <span className="inline-flex items-end -space-x-1" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <Droplet key={i} size={size - (n - 1 - i) * 2} fill="currentColor" fillOpacity={0.25} />
      ))}
    </span>
  );
}

/** Latar lembut per tingkat (hanya aksen; label teks selalu ditampilkan). */
export const URINE_TONE: Record<UrineLevel, string> = {
  tidak_ada: 'bg-tile text-muted',
  sedikit: 'bg-gold-50 text-gold-700',
  sedang: 'bg-gold-100 text-gold-700',
  banyak: 'bg-forest-50 text-forest-500',
};

/** Warna batang distribusi (terang/gelap) — dari palet yang sudah ada. */
export const URINE_BAR: Record<UrineLevel, string> = {
  tidak_ada: 'bg-sand-300',
  sedikit: 'bg-gold-300',
  sedang: 'bg-gold-400',
  banyak: 'bg-forest-500',
};
