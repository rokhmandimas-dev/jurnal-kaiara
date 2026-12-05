import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

const styles: Record<Variant, string> = {
  primary: 'bg-sage-500 text-white hover:bg-sage-600 active:bg-sage-700 shadow-sm',
  secondary: 'bg-white text-ink border border-line hover:bg-beige-50',
  soft: 'bg-sage-100 text-sage-700 hover:bg-sage-200',
  ghost: 'bg-transparent text-ink/80 hover:bg-beige-100',
  danger: 'bg-rose-500 text-white hover:bg-rose-600',
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
}) {
  const sz = size === 'sm' ? 'px-3 py-1.5 text-sm' : size === 'lg' ? 'px-5 py-3 text-base' : 'px-4 py-2.5 text-[15px]';
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sz} ${styles[variant]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-ink/70 hover:bg-beige-100 active:bg-beige-200 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
