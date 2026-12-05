import type { ReactNode } from 'react';

export function Badge({ children, className = 'bg-tile-strong text-sand-700' }: { children: ReactNode; className?: string }) {
  return <span className={`chip ${className}`}>{children}</span>;
}
