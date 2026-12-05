import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

const styles: Record<Variant, string> = {
  // Deep Forest dominan untuk aksi utama; teks sand-50 (kontras 9,4:1)
  primary: 'bg-forest-500 text-sand-50 hover:bg-forest-600 active:bg-forest-700 shadow-[0_6px_16px_-8px_rgb(15_61_58/0.6)]',
  secondary: 'bg-paper text-ink border border-sand-300/70 hover:border-gold-400 hover:bg-gold-50',
  // Golden Hour: teks selalu Deep Forest (6,4:1), tidak pernah putih
  soft: 'bg-gold-100 text-forest-600 hover:bg-gold-200',
  ghost: 'bg-transparent text-ink/80 hover:bg-sand-200/60',
  danger: 'bg-clay-500 text-white hover:bg-clay-600',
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
  const sz = size === 'sm' ? 'px-3 py-1.5 text-sm' : size === 'lg' ? 'px-5 py-3 text-base' : 'px-5 py-2.5 text-[15px]';
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[0.01em] transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${sz} ${styles[variant]} ${className}`}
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
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-ink/75 hover:bg-sand-200/60 hover:text-ink active:bg-sand-200 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
