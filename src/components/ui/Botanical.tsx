/** Ornamen daun dekoratif (SVG inline, tanpa aset eksternal). */
export function Botanical({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" fill="none" aria-hidden="true" className={`pointer-events-none ${className}`}>
      <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <path d="M30 190 C70 140 100 100 150 20" />
        <path d="M58 152 C38 140 28 118 32 96 C52 104 64 126 58 152Z" fill="currentColor" fillOpacity="0.12" />
        <path d="M78 124 C96 112 122 112 140 124 C120 138 96 138 78 124Z" fill="currentColor" fillOpacity="0.12" />
        <path d="M95 98 C80 82 76 58 86 38 C102 54 106 78 95 98Z" fill="currentColor" fillOpacity="0.12" />
        <path d="M116 70 C132 62 154 64 168 76 C150 86 130 84 116 70Z" fill="currentColor" fillOpacity="0.12" />
        <path d="M132 44 C126 30 128 14 138 4 C146 18 144 34 132 44Z" fill="currentColor" fillOpacity="0.12" />
      </g>
    </svg>
  );
}
