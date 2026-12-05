import { CloudOff, RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-gold-100 px-4 py-1.5 text-xs font-semibold text-gold-700">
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
    <div className="fixed inset-x-3 bottom-28 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-strong px-4 py-3 text-sm text-on-strong shadow-lg ring-1 ring-line">
      <RefreshCw size={18} className="shrink-0 text-gold-400" />
      <span className="flex-1">Versi baru aplikasi tersedia.</span>
      <button type="button" className="font-bold text-on-strong-muted" onClick={() => setNeedRefresh(false)}>
        Nanti
      </button>
      <button type="button" className="rounded-full bg-gold-400 px-3.5 py-1.5 font-bold text-on-gold" onClick={() => updateServiceWorker(true)}>
        Muat ulang
      </button>
    </div>
  );
}
