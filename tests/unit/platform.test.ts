import { describe, expect, it } from 'vitest';
import { iosBrowser, isAppleMobile, isIPad, isStandalone, shouldShowIosInstallGuide, type PlatformNavigator } from '../../src/lib/platform';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101',
  // Home Screen web app iOS: UA tanpa "Safari/" & "Version/"
  iphoneHomeScreen: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  ipadLegacy: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const browserMode = (q: string) => ({ matches: q === '(display-mode: browser)' });
const standaloneMode = (q: string) => ({ matches: q === '(display-mode: standalone)' });
const n = (userAgent: string, extra: Partial<PlatformNavigator> = {}): PlatformNavigator => ({ userAgent, maxTouchPoints: 0, ...extra });

describe('deteksi iOS / iPadOS', () => {
  it('iPhone & iPad (UA lama) terdeteksi', () => {
    expect(isAppleMobile(n(UA.iphoneSafari, { maxTouchPoints: 5 }))).toBe(true);
    expect(isAppleMobile(n(UA.iphoneChrome, { maxTouchPoints: 5 }))).toBe(true);
    expect(isAppleMobile(n(UA.ipadLegacy, { maxTouchPoints: 5 }))).toBe(true);
    expect(isIPad(n(UA.ipadLegacy, { maxTouchPoints: 5 }))).toBe(true);
    expect(isIPad(n(UA.iphoneSafari, { maxTouchPoints: 5 }))).toBe(false);
  });

  it('iPadOS dengan UA desktop (Macintosh) dikenali dari layar sentuh', () => {
    const ipad = n(UA.ipadDesktop, { platform: 'MacIntel', maxTouchPoints: 5 });
    expect(isAppleMobile(ipad)).toBe(true);
    expect(isIPad(ipad)).toBe(true);
  });

  it('Mac, Android, dan Windows bukan iOS', () => {
    expect(isAppleMobile(n(UA.macSafari, { platform: 'MacIntel', maxTouchPoints: 0 }))).toBe(false);
    expect(isAppleMobile(n(UA.androidChrome, { platform: 'Linux armv8l', maxTouchPoints: 5 }))).toBe(false);
    expect(isAppleMobile(n(UA.windowsChrome, { platform: 'Win32', maxTouchPoints: 10 }))).toBe(false); // laptop layar sentuh
    expect(isAppleMobile(undefined)).toBe(false);
  });

  it('mengenali browser di iOS', () => {
    expect(iosBrowser(n(UA.iphoneSafari))).toBe('safari');
    expect(iosBrowser(n(UA.ipadDesktop))).toBe('safari');
    expect(iosBrowser(n(UA.iphoneChrome))).toBe('chrome');
    expect(iosBrowser(n(UA.iphoneInstagram))).toBe('in-app');
  });
});

describe('mode standalone (Home Screen)', () => {
  it('navigator.standalone (Safari iOS) atau display-mode standalone', () => {
    expect(isStandalone(n(UA.iphoneHomeScreen, { standalone: true }), browserMode)).toBe(true);
    expect(isStandalone(n(UA.iphoneSafari, { standalone: false }), standaloneMode)).toBe(true);
    expect(isStandalone(n(UA.iphoneSafari, { standalone: false }), browserMode)).toBe(false);
    expect(isStandalone(n(UA.iphoneSafari), undefined)).toBe(false);
  });
});

describe('kapan panduan iOS ditampilkan', () => {
  it('iPhone Safari belum terpasang → tampil', () => {
    expect(shouldShowIosInstallGuide(n(UA.iphoneSafari, { maxTouchPoints: 5, standalone: false }), browserMode)).toBe(true);
  });
  it('iPhone standalone → tidak tampil', () => {
    expect(shouldShowIosInstallGuide(n(UA.iphoneHomeScreen, { maxTouchPoints: 5, standalone: true }), standaloneMode)).toBe(false);
    expect(shouldShowIosInstallGuide(n(UA.iphoneHomeScreen, { maxTouchPoints: 5, standalone: true }), browserMode)).toBe(false);
  });
  it('iPadOS (UA desktop) belum terpasang → tampil; terpasang → tidak', () => {
    const ipad = { platform: 'MacIntel', maxTouchPoints: 5 };
    expect(shouldShowIosInstallGuide(n(UA.ipadDesktop, { ...ipad, standalone: false }), browserMode)).toBe(true);
    expect(shouldShowIosInstallGuide(n(UA.ipadDesktop, { ...ipad, standalone: true }), standaloneMode)).toBe(false);
  });
  it('iPhone di Chrome/Instagram tetap tampil (panduan mengarahkan ke Safari)', () => {
    expect(shouldShowIosInstallGuide(n(UA.iphoneChrome, { maxTouchPoints: 5 }), browserMode)).toBe(true);
    expect(shouldShowIosInstallGuide(n(UA.iphoneInstagram, { maxTouchPoints: 5 }), browserMode)).toBe(true);
  });
  it('Android, desktop, dan Mac → tidak pernah tampil', () => {
    expect(shouldShowIosInstallGuide(n(UA.androidChrome, { maxTouchPoints: 5 }), browserMode)).toBe(false);
    expect(shouldShowIosInstallGuide(n(UA.windowsChrome, { maxTouchPoints: 10 }), browserMode)).toBe(false);
    expect(shouldShowIosInstallGuide(n(UA.macSafari, { platform: 'MacIntel' }), browserMode)).toBe(false);
  });
});
