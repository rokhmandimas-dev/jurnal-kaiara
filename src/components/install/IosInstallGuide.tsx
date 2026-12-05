import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Compass, Copy, Ellipsis, Share, ShieldAlert, Smartphone, SquarePlus, Tablet, X } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { iosBrowser, isIPad, shouldShowIosInstallGuide, type IosBrowser } from '../../lib/platform';

/** Teks peringatan penyimpanan (persis sesuai arahan). */
export const IOS_STORAGE_WARNING =
  'Pasang aplikasi ke Layar Utama sebelum mulai mencatat. Data di Safari dan aplikasi Home Screen tersimpan terpisah. Jika sudah terlanjur mencatat di Safari, buat backup terlebih dahulu lalu pulihkan dari aplikasi Home Screen.';

/** Preferensi tampilan perangkat (localStorage, bukan data pribadi; tidak masuk database/backup). */
const HIDE_KEY = 'jurnal-kaiara:ios-install-guide-hidden';

function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Status panduan iOS: tampil hanya di iPhone/iPad yang belum membuka aplikasi dari Home Screen. */
export function useIosInstallGuide() {
  const [show, setShow] = useState(() => shouldShowIosInstallGuide());
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(display-mode: standalone)');
    const update = () => setShow(shouldShowIosInstallGuide());
    mq.addEventListener?.('change', update);
    window.addEventListener('pageshow', update);
    return () => {
      mq.removeEventListener?.('change', update);
      window.removeEventListener('pageshow', update);
    };
  }, []);
  return { show, ipad: isIPad(), browser: iosBrowser() };
}

const BROWSER_NAME: Record<Exclude<IosBrowser, 'safari'>, string> = {
  chrome: 'Chrome',
  firefox: 'Firefox',
  edge: 'Edge',
  'in-app': 'browser di dalam aplikasi lain',
  other: 'browser selain Safari',
};

function Steps({ ipad, browser }: { ipad: boolean; browser: IosBrowser }) {
  const [copied, setCopied] = useState(false);
  const notSafari = browser !== 'safari';
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href.split('#')[0]);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <ol className="space-y-2.5" aria-label="Langkah memasang ke Layar Utama">
      <Step n={1} icon={<Compass size={18} />}>
        Buka halaman ini melalui <strong>Safari</strong>.
        {notSafari && (
          <span className="mt-1 block text-xs font-medium text-ink">
            Saat ini Anda memakai {BROWSER_NAME[browser as Exclude<IosBrowser, 'safari'>]}. Salin alamat halaman ini, lalu tempel di Safari.
            <button type="button" onClick={copyLink} className="ml-1 inline-flex items-center gap-1 font-semibold text-forest-700 underline underline-offset-2">
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? 'Tersalin' : 'Salin alamat'}
            </button>
          </span>
        )}
      </Step>
      <Step n={2} icon={<Share size={18} />}>
        Tekan tombol <strong>Bagikan</strong> <Share size={14} className="-mt-0.5 inline" aria-label="ikon Bagikan" />{' '}
        {ipad ? 'di kanan atas Safari.' : 'di bilah Safari (bawah layar).'}{' '}
        <span className="text-xs text-muted">
          Jika tidak terlihat, tekan <Ellipsis size={14} className="-mt-0.5 inline" aria-label="ikon tiga titik" /> lalu Bagikan.
        </span>
      </Step>
      <Step n={3} icon={<SquarePlus size={18} />}>
        Gulir ke bawah, pilih <strong>Tambahkan ke Layar Utama</strong> <span className="text-xs text-muted">(Add to Home Screen)</span>.
      </Step>
      <Step n={4} icon={ipad ? <Tablet size={18} /> : <Smartphone size={18} />}>
        Tekan <strong>Tambahkan</strong>, lalu buka Jurnal Kaiara dari ikonnya di Layar Utama.
      </Step>
    </ol>
  );
}

function Step({ n, icon, children }: { n: number; icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest-50 text-forest-600" aria-hidden>
        {icon}
        <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-gold-400 text-[10px] font-bold text-on-gold">{n}</span>
      </span>
      <span className="min-w-0 flex-1 pt-1.5 text-sm leading-snug">{children}</span>
    </li>
  );
}

function Warning() {
  return (
    <div className="flex gap-2 rounded-2xl border border-gold-300 bg-gold-50 p-3 text-sm text-ink" role="note">
      <ShieldAlert size={18} className="mt-0.5 shrink-0 text-gold-700" />
      <p>{IOS_STORAGE_WARNING}</p>
    </div>
  );
}

/**
 * Panduan memasang ke Layar Utama khusus iPhone/iPad.
 * - variant "dashboard": ringkas & dapat disembunyikan (hanya di Dashboard).
 * - variant "full": selalu tampil di menu Lainnya selama aplikasi belum terpasang.
 * Tidak dirender sama sekali di Android, desktop, atau saat sudah berjalan dari Home Screen.
 */
export function IosInstallGuide({ variant }: { variant: 'dashboard' | 'full' }) {
  const { show, ipad, browser } = useIosInstallGuide();
  const [hidden, setHidden] = useState(() => (variant === 'dashboard' ? readHidden() : false));
  const [open, setOpen] = useState(variant === 'full');
  if (!show || hidden) return null;

  const device = ipad ? 'iPad' : 'iPhone';
  function hide() {
    try {
      localStorage.setItem(HIDE_KEY, '1');
    } catch {
      /* mode privat: cukup disembunyikan untuk sesi ini */
    }
    setHidden(true);
  }

  return (
    <section className="card space-y-3 p-4" aria-labelledby={`ios-guide-${variant}`} data-testid={`ios-install-guide-${variant}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-strong text-gold-300" aria-hidden>
          <SquarePlus size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Khusus {device}</p>
          <h2 id={`ios-guide-${variant}`} className="font-display text-lg font-semibold leading-tight tracking-tight">
            Pasang di Layar Utama
          </h2>
        </div>
        {variant === 'dashboard' && (
          <IconButton label="Sembunyikan panduan" onClick={hide}>
            <X size={18} />
          </IconButton>
        )}
      </div>

      <Warning />

      {open ? (
        <Steps ipad={ipad} browser={browser} />
      ) : (
        <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
          Lihat cara memasang
        </Button>
      )}

      <p className="text-xs text-muted">
        Sudah terlanjur mencatat di Safari?{' '}
        <Link to="/pengaturan" className="font-semibold text-forest-700 underline underline-offset-2">
          Buat backup di Pengaturan
        </Link>
        , simpan filenya, lalu pulihkan dari aplikasi di Layar Utama.
        {variant === 'dashboard' && ' Panduan ini juga tersedia di menu Lainnya.'}
      </p>
    </section>
  );
}
