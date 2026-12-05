import type { ReactNode } from 'react';

export function Badge({ children, className = 'bg-beige-100 text-beige-600' }: { children: ReactNode; className?: string }) {
  return <span className={`chip ${className}`}>{children}</span>;
}
