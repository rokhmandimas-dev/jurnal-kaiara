import { NavLink, useLocation } from 'react-router-dom';
import { HeartPulse, Home, LayoutGrid, Soup, TrendingUp } from 'lucide-react';

const ITEMS = [
  { to: '/', label: 'Dashboard', icon: Home, match: ['/'] },
  { to: '/pertumbuhan', label: 'Pertumbuhan', icon: TrendingUp, match: ['/pertumbuhan'] },
  { to: '/mpasi', label: 'MPASI', icon: Soup, match: ['/mpasi'] },
  { to: '/kesehatan', label: 'Kesehatan', icon: HeartPulse, match: ['/kesehatan', '/bab'] },
  {
    to: '/lainnya',
    label: 'Lainnya',
    icon: LayoutGrid,
    match: ['/lainnya', '/tidur', '/popok', '/profil', '/vaksinasi', '/milestone', '/dokumentasi', '/pengaturan'],
  },
];

export function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Navigasi utama" className="safe-bottom-nav safe-x fixed inset-x-0 bottom-0 z-40 px-3">
      <ul className="mx-auto flex max-w-2xl rounded-[1.75rem] bg-strong px-1.5 py-1.5 shadow-[0_12px_32px_-12px_rgb(15_61_58/0.65)] ring-1 ring-black/10">
        {ITEMS.map(({ to, label, icon: Icon, match }) => {
          const active = match.some((m) => (m === '/' ? pathname === '/' : pathname.startsWith(m)));
          return (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-[1.35rem] py-1.5 text-[10.5px] font-semibold tracking-wide transition-colors ${
                  active ? 'text-gold-300' : 'text-on-strong-muted hover:text-on-strong'
                }`}
              >
                <span
                  className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-gold-400 text-on-gold shadow-[0_4px_12px_-4px_rgb(244_177_59/0.7)]' : ''
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                </span>
                {label}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
