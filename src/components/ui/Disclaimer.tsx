import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

export function Disclaimer({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-2xl border border-sand-200 bg-sand-50 p-3 text-xs leading-relaxed text-sand-700">
      <Info size={16} className="mt-0.5 shrink-0 text-clay-500" />
      <div>{children}</div>
    </div>
  );
}
