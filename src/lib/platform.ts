/**
 * Deteksi platform untuk instalasi PWA. Hanya membaca informasi browser di perangkat;
 * tidak ada yang disimpan atau dikirim ke mana pun.
 *
 * iOS/iPadOS tidak mengenal event `beforeinstallprompt`: pemasangan dilakukan manual
 * lewat menu Bagikan → "Tambahkan ke Layar Utama". Karena itu deteksinya terpisah.
 */

export interface PlatformNavigator {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  /** Non-standar, khusus Safari iOS: true bila dibuka dari ikon Home Screen. */
  standalone?: boolean;
}

type MatchMedia = (query: string) => { matches: boolean };

const nav = (): PlatformNavigator | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as PlatformNavigator));
const mm = (): MatchMedia | undefined => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : undefined);

/** iPhone, iPod, atau iPad — termasuk iPadOS 13+ yang mengaku "Macintosh" tetapi punya layar sentuh. */
export function isAppleMobile(n: PlatformNavigator | undefined = nav()): boolean {
  if (!n) return false;
  if (/iPhone|iPad|iPod/i.test(n.userAgent)) return true;
  // iPadOS "desktop-class browsing": UA & platform seperti Mac, tetapi Mac tidak punya layar sentuh multi-titik.
  const macLike = /Macintosh/i.test(n.userAgent) || n.platform === 'MacIntel';
  return macLike && (n.maxTouchPoints ?? 0) > 1;
}

/** iPad (termasuk iPadOS dengan UA desktop) — untuk menyesuaikan letak tombol Bagikan. */
export function isIPad(n: PlatformNavigator | undefined = nav()): boolean {
  if (!n || !isAppleMobile(n)) return false;
  return /iPad/i.test(n.userAgent) || !/iPhone|iPod/i.test(n.userAgent);
}

export type IosBrowser = 'safari' | 'chrome' | 'firefox' | 'edge' | 'in-app' | 'other';

/**
 * Browser di iOS. Semua memakai WebKit, tetapi panduan "Tambahkan ke Layar Utama" ditulis untuk Safari.
 * Browser dalam aplikasi (Instagram, Facebook, LINE, dll.) umumnya tidak bisa memasang PWA sama sekali.
 */
export function iosBrowser(n: PlatformNavigator | undefined = nav()): IosBrowser {
  const ua = n?.userAgent ?? '';
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|LinkedInApp|GSA\/|MicroMessenger|TikTok|musical_ly|WhatsApp/i.test(ua)) return 'in-app';
  if (/CriOS/i.test(ua)) return 'chrome';
  if (/FxiOS/i.test(ua)) return 'firefox';
  if (/EdgiOS/i.test(ua)) return 'edge';
  if (/Safari\//i.test(ua) && /Version\//i.test(ua)) return 'safari';
  return 'other';
}

/** Sedang berjalan sebagai aplikasi terpasang (Home Screen / jendela PWA). */
export function isStandalone(n: PlatformNavigator | undefined = nav(), matchMedia: MatchMedia | undefined = mm()): boolean {
  if (n?.standalone === true) return true; // Safari iOS
  if (!matchMedia) return false;
  return ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
}

/** Panduan instalasi iOS hanya untuk iPhone/iPad yang BELUM membuka aplikasi dari Home Screen. */
export function shouldShowIosInstallGuide(n: PlatformNavigator | undefined = nav(), matchMedia: MatchMedia | undefined = mm()): boolean {
  return isAppleMobile(n) && !isStandalone(n, matchMedia);
}
