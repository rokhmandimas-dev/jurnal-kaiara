import type { StoolColor, StoolTexture } from '../../types';
import { stoolColorInfo } from '../../lib/constants';

/** Lingkaran warna tinja (visual, bukan hanya nama). */
export function ColorSwatch({ color, size = 28, className = '' }: { color: StoolColor | string; size?: number; className?: string }) {
  const info = stoolColorInfo(color);
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-full ring-1 ring-black/15 ${className}`}
      style={{ width: size, height: size, background: info.swatch }}
    />
  );
}

/** Ilustrasi sederhana tekstur (inline SVG, mengikuti warna teks). */
export function TextureIcon({ texture, size = 36 }: { texture: StoolTexture | string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 40 40', fill: 'none', 'aria-hidden': true } as const;
  switch (texture) {
    case 'cair':
      return (
        <svg {...common}>
          <path d="M14 8c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12Z" fill="currentColor" opacity=".85" />
          <path d="M28 16c2 3 4 5 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8Z" fill="currentColor" opacity=".55" />
          <path d="M6 33h28" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".5" />
        </svg>
      );
    case 'lembek':
      return (
        <svg {...common}>
          <path d="M5 30c2-6 7-8 11-7 3-4 10-4 13 0 4 0 7 3 6 7H5Z" fill="currentColor" opacity=".8" />
          <circle cx="31" cy="19" r="2" fill="currentColor" opacity=".5" />
        </svg>
      );
    case 'pasta':
      return (
        <svg {...common}>
          <path d="M8 31h24c1-5-3-7-6-7 1-4-2-7-6-7-4 0-7 3-6 7-3 0-7 2-6 7Z" fill="currentColor" opacity=".8" />
          <path d="M20 12c-2 0-3 2-2 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'lunak_berbentuk':
      return (
        <svg {...common}>
          <rect x="5" y="17" width="30" height="11" rx="5.5" fill="currentColor" opacity=".8" />
          <path d="M14 19v7M22 19v7" stroke="white" strokeOpacity=".35" strokeWidth="1.5" />
        </svg>
      );
    case 'padat':
      return (
        <svg {...common}>
          <rect x="5" y="16" width="30" height="12" rx="4" fill="currentColor" />
          <path d="M11 20h6M20 24h7" stroke="white" strokeOpacity=".35" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'keras':
      return (
        <svg {...common}>
          <circle cx="11" cy="24" r="5" fill="currentColor" />
          <circle cx="21" cy="20" r="4.5" fill="currentColor" />
          <circle cx="30" cy="25" r="4" fill="currentColor" />
          <circle cx="20" cy="30" r="3.5" fill="currentColor" opacity=".8" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="13" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
          <path d="M16.5 16.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3M20 26.5v.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
}
