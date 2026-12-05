import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card p-5 ${className}`}>{children}</section>;
}

export function CardHeader({
  title,
  icon,
  to,
  linkLabel = 'Lihat',
  action,
}: {
  title: string;
  icon?: ReactNode;
  to?: string;
  linkLabel?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2.5 font-display text-[17px] font-semibold tracking-tight text-ink">
        {icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tile-strong text-forest-500 [&>svg]:h-[17px] [&>svg]:w-[17px]">{icon}</span>}
        {title}
      </h2>
      {action}
      {to && (
        <Link to={to} className="flex items-center rounded-full px-2 py-1 text-[13px] font-semibold text-clay-600 hover:bg-clay-50">
          {linkLabel}
          <ChevronRight size={16} />
        </Link>
      )}
    </div>
  );
}
