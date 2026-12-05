import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'py-4' : 'py-10'}`}>
      {icon && (
        <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-tile-strong text-forest-500">
          <span aria-hidden className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-clay-300" />
          {icon}
        </div>
      )}
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-xs text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
