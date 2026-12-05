import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { IconButton } from '../ui/Button';

export function PageHeader({
  title,
  subtitle,
  back,
  action,
  eyebrow = 'Jurnal Kaiara',
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  action?: ReactNode;
  eyebrow?: string;
}) {
  const navigate = useNavigate();
  return (
    <header className="mb-5 flex items-end gap-2 pt-5">
      {back && (
        <IconButton label="Kembali" onClick={() => navigate(-1)} className="-ml-2 mb-0.5 self-end">
          <ArrowLeft size={22} />
        </IconButton>
      )}
      <div className="min-w-0 flex-1">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display mt-0.5 truncate text-[28px] leading-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
