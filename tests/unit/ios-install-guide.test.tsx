import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { IOS_STORAGE_WARNING, IosInstallGuide } from '../../src/components/install/IosInstallGuide';
import MorePage from '../../src/features/more/MorePage';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

let standaloneMq = false;
let mqListeners: (() => void)[] = [];

function setDevice(ua: string, { touch = 5, standalone = false, platform = '' } = {}) {
  const nav = window.navigator as unknown as Record<string, unknown>;
  Object.defineProperty(nav, 'userAgent', { value: ua, configurable: true });
  Object.defineProperty(nav, 'maxTouchPoints', { value: touch, configurable: true });
  Object.defineProperty(nav, 'platform', { value: platform, configurable: true });
  Object.defineProperty(nav, 'standalone', { value: standalone, configurable: true });
  standaloneMq = standalone;
}

beforeEach(() => {
  localStorage.clear();
  mqListeners = [];
  window.matchMedia = vi.fn((q: string) => ({
    matches: q === '(display-mode: standalone)' ? standaloneMq : false,
    media: q,
    onchange: null,
    addEventListener: (_: string, l: () => void) => mqListeners.push(l),
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

const renderGuide = (variant: 'dashboard' | 'full') => render(<MemoryRouter><IosInstallGuide variant={variant} /></MemoryRouter>);

describe('panduan instalasi iOS', () => {
  it('iPhone Safari belum terpasang: peringatan & 4 langkah tampil', () => {
    setDevice(UA.iphone);
    renderGuide('full');
    expect(screen.getByText(IOS_STORAGE_WARNING)).toBeTruthy();
    expect(screen.getByText('Khusus iPhone')).toBeTruthy();
    const steps = screen.getByRole('list', { name: 'Langkah memasang ke Layar Utama' }).querySelectorAll('li');
    expect(steps).toHaveLength(4);
    expect(steps[0].textContent).toContain('Safari');
    expect(steps[1].textContent).toContain('Bagikan');
    expect(steps[1].textContent).toContain('bawah layar');
    expect(steps[2].textContent).toContain('Tambahkan ke Layar Utama');
    expect(steps[3].textContent).toContain('Tambahkan');
    expect(screen.queryByText(/Saat ini Anda memakai/)).toBeNull();
  });

  it('iPhone standalone: tidak ada panduan sama sekali', () => {
    setDevice(UA.iphone, { standalone: true });
    const { container } = renderGuide('full');
    expect(container.innerHTML).toBe('');
  });

  it('iPadOS (UA desktop + layar sentuh): panduan untuk iPad, tombol Bagikan di kanan atas', () => {
    setDevice(UA.ipadDesktop, { platform: 'MacIntel', touch: 5 });
    renderGuide('full');
    expect(screen.getByText('Khusus iPad')).toBeTruthy();
    expect(screen.getByText(/kanan atas Safari/)).toBeTruthy();
  });

  it('Chrome di iPhone: diarahkan membuka di Safari', () => {
    setDevice(UA.iphoneChrome);
    renderGuide('full');
    expect(screen.getByText(/Saat ini Anda memakai Chrome/)).toBeTruthy();
  });

  it('Android dan desktop: tidak ditampilkan', () => {
    for (const [ua, touch, platform] of [[UA.android, 5, 'Linux armv8l'], [UA.windows, 10, 'Win32'], [UA.ipadDesktop, 0, 'MacIntel']] as const) {
      setDevice(ua, { touch, platform });
      const { container, unmount } = renderGuide('dashboard');
      expect(container.innerHTML).toBe('');
      unmount();
    }
  });

  it('panduan hilang begitu aplikasi berjalan standalone (display-mode berubah)', () => {
    setDevice(UA.iphone);
    renderGuide('full');
    expect(screen.getByTestId('ios-install-guide-full')).toBeTruthy();
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    standaloneMq = true;
    act(() => mqListeners.forEach((l) => l()));
    expect(screen.queryByTestId('ios-install-guide-full')).toBeNull();
  });

  it('Dashboard: ringkas, dapat disembunyikan, dan tetap tersedia di Lainnya', () => {
    setDevice(UA.iphone);
    renderGuide('dashboard');
    expect(screen.getByText(IOS_STORAGE_WARNING)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Langkah memasang ke Layar Utama' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lihat cara memasang' }));
    expect(screen.getByRole('list', { name: 'Langkah memasang ke Layar Utama' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan panduan' }));
    expect(screen.queryByTestId('ios-install-guide-dashboard')).toBeNull();
    cleanup();
    renderGuide('dashboard'); // tetap tersembunyi setelah dibuka ulang
    expect(screen.queryByTestId('ios-install-guide-dashboard')).toBeNull();
    renderGuide('full'); // menu Lainnya tidak bisa disembunyikan
    expect(screen.getByTestId('ios-install-guide-full')).toBeTruthy();
  });
});

describe('menu Lainnya', () => {
  it('iPhone: panduan iOS tampil, tombol "Pasang" Android tidak', () => {
    setDevice(UA.iphone);
    render(<MemoryRouter><MorePage /></MemoryRouter>);
    expect(screen.getByTestId('ios-install-guide-full')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pasang' })).toBeNull();
  });

  it('Android: tombol "Pasang" muncul dari beforeinstallprompt seperti sebelumnya, tanpa panduan iOS', async () => {
    setDevice(UA.android, { platform: 'Linux armv8l' });
    render(<MemoryRouter><MorePage /></MemoryRouter>);
    expect(screen.queryByTestId('ios-install-guide-full')).toBeNull();
    const evt = Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: 'accepted' }) });
    act(() => {
      window.dispatchEvent(evt);
    });
    expect(await screen.findByRole('button', { name: 'Pasang' })).toBeTruthy();
    expect(screen.queryByTestId('ios-install-guide-full')).toBeNull();
  });
});
