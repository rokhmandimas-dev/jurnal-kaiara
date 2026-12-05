import { AlertTriangle } from 'lucide-react';

export function DatabaseErrorScreen({ message }: { message: string }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 rounded-full bg-danger-soft text-on-danger-soft p-4">
        <AlertTriangle size={32} />
      </div>
      <h1 className="display text-2xl">Database lokal tidak dapat dibuka</h1>
      <p className="mt-2 text-sm text-muted">{message}</p>
      <p className="mt-4 text-xs text-muted">
        Data Anda tidak dihapus. Jangan hapus data situs/browser sebelum memastikan Anda memiliki file backup.
      </p>
      <button type="button" className="mt-6 rounded-full bg-primary px-5 py-2.5 font-semibold text-on-primary" onClick={() => location.reload()}>
        Coba lagi
      </button>
    </div>
  );
}
