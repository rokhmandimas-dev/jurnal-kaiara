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
          <Link to="/" className="rounded-xl bg-sage-500 px-4 py-2 font-semibold text-white">
            Ke Dashboard
          </Link>
        }
      />
    </div>
  );
}
