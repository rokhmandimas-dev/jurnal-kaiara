import { Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { BottomNav } from './BottomNav';
import { OfflineBanner, UpdatePrompt } from './StatusBanners';
import { SyncBadge } from './SyncBadge';

export function AppShell() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="safe-top safe-x min-h-dvh">
      <OfflineBanner />
      <SyncBadge />
      <main className="mx-auto max-w-2xl px-4 pb-32">
        <Outlet />
      </main>
      <UpdatePrompt />
      <BottomNav />
    </div>
  );
}
