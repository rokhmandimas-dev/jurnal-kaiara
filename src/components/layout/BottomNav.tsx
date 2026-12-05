import { NavLink, useLocation } from 'react-router-dom';
import { HeartPulse, Home, LayoutGrid, Soup, TrendingUp } from 'lucide-react';

const ITEMS = [
  { to: '/', label: 'Dashboard', icon: Home, match: ['/'] },
  { to: '/pertumbuhan', label: 'Pertumbuhan', icon: TrendingUp, match: ['/pertumbuhan'] },
  { to: '/mpasi', label: 'MPASI', icon: Soup, match: ['/mpasi'] },
  { to: '/kesehatan', label: 'Kesehatan', icon: HeartPulse, match: ['/kesehatan'] },
  {
    to: '/lainnya',
    label: 'Lainnya',
    icon: LayoutGrid,
    match: ['/lainnya', '/profil', '/vaksinasi', '/milestone', '/dokumentasi', '/pengaturan'],
  },
];

export function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Navigasi utama"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur"
    >
      <ul className="mx-auto flex max-w-2xl">
        {ITEMS.map(({ to, label, icon: Icon, match }) => {
          const active = match.some((m) => (m === '/' ? pathname === '/' : pathname.startsWith(m)));
          return (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors ${
                  active ? 'text-sage-600' : 'text-muted hover:text-ink'
                }`}
              >
                <span className={`flex h-8 w-14 items-center justify-center rounded-full ${active ? 'bg-sage-100' : ''}`}>
                  <Icon size={21} strokeWidth={active ? 2.4 : 2} />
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
