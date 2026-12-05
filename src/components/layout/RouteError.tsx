import { Link } from 'react-router-dom';
import { EmptyState } from '../ui/EmptyState';
import { AlertTriangle } from 'lucide-react';

export function RouteError({ notFound = false }: { notFound?: boolean }) {
  return (
    <div className="mx-auto max-w-md p-6">
      <EmptyState
        icon={<AlertTriangle />}
        title={notFound ? 'Halaman tidak ditemukan' : 'Terjadi kesalahan pada halaman ini'}
        description={notFound ? undefined : 'Data Anda tetap aman di perangkat. Coba muat ulang aplikasi.'}
        action={
          <Link to="/" className="rounded-full bg-forest-500 px-5 py-2.5 font-semibold text-sand-50">
            Ke Dashboard
          </Link>
        }
      />
    </div>
  );
}
