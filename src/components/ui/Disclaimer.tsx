import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

export function Disclaimer({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-2xl bg-beige-50 p-3 text-xs leading-relaxed text-beige-600">
      <Info size={16} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
