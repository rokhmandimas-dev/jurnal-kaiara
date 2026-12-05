import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card p-4 ${className}`}>{children}</section>;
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
      <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
        {icon}
        {title}
      </h2>
      {action}
      {to && (
        <Link to={to} className="flex items-center text-sm font-semibold text-sage-600 hover:underline">
          {linkLabel}
          <ChevronRight size={16} />
        </Link>
      )}
    </div>
  );
}
