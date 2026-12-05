import { useEffect, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { openDatabase, type DbStatus } from './db';
import { routes } from './routes';
import { ToastProvider } from './components/ui/Toast';
import { Spinner } from './components/ui/Spinner';
import { DatabaseErrorScreen } from './components/layout/DatabaseErrorScreen';

const router = createHashRouter(routes);

export function App() {
  const [status, setStatus] = useState<DbStatus | null>(null);
  useEffect(() => {
    openDatabase().then(setStatus);
  }, []);

  if (!status) return <Spinner label="Membuka jurnal…" />;
  if (!status.ok) return <DatabaseErrorScreen message={status.message} />;
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
