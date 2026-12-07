import { useEffect, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { openDatabase, type DbStatus } from './db';
import { routes } from './routes';
import { ToastProvider } from './components/ui/Toast';
import { Spinner } from './components/ui/Spinner';
import { DatabaseErrorScreen } from './components/layout/DatabaseErrorScreen';
import { requestPersistentStorage } from './lib/storage';
import { isStandalone } from './hooks/useInstallPrompt';
import { startAutoSync } from './lib/cloud/service';

const router = createHashRouter(routes);

export function App() {
  const [status, setStatus] = useState<DbStatus | null>(null);
  useEffect(() => {
    openDatabase().then((s) => {
      setStatus(s);
      if (s.ok) startAutoSync();
      // Saat dipasang sebagai aplikasi, minta agar data tidak dihapus otomatis oleh browser.
      if (s.ok && isStandalone()) requestPersistentStorage().catch(() => {});
    });
  }, []);

  if (!status) return <Spinner label="Membuka jurnal…" />;
  if (!status.ok) return <DatabaseErrorScreen message={status.message} />;
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
