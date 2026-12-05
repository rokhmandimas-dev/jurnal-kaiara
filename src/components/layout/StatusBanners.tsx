import { CloudOff, RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-beige-200 px-4 py-1.5 text-xs font-semibold text-beige-600">
      <CloudOff size={14} />
      Mode offline — semua data tetap tersimpan di perangkat ini.
    </div>
  );
}

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  if (!needRefresh) return null;
  return (
    <div className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
      <RefreshCw size={18} className="shrink-0" />
      <span className="flex-1">Versi baru aplikasi tersedia.</span>
      <button type="button" className="font-bold text-sage-200" onClick={() => setNeedRefresh(false)}>
        Nanti
      </button>
      <button type="button" className="rounded-lg bg-sage-500 px-3 py-1.5 font-bold" onClick={() => updateServiceWorker(true)}>
        Muat ulang
      </button>
    </div>
  );
}
