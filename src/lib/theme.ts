/**
 * Mode tampilan (terang / gelap / ikuti sistem).
 * Preferensi hanya disimpan di localStorage perangkat ini (bukan data pribadi,
 * tidak ikut database/backup). Diterapkan sebelum render pertama agar tidak berkedip.
 */
export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const KEY = 'jurnal-kaiara:theme';
const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#f2e6d6', dark: '#0b2624' };
const listeners = new Set<() => void>();
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(pref: ThemePref = getThemePref()): ResolvedTheme {
  if (pref === 'system') return media?.matches ? 'dark' : 'light';
  return pref;
}

function apply() {
  const resolved = resolveTheme();
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  // index.html punya dua meta theme-color (terang/gelap via media query) untuk tampilan sebelum JS.
  // Keduanya diisi warna tema yang dipilih agar pilihan manual (mis. Terang saat sistem Gelap) tidak tertimpa.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', THEME_COLOR[resolved]));
  listeners.forEach((l) => l());
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* penyimpanan tidak tersedia: tetap terapkan untuk sesi ini */
  }
  apply();
}

export function subscribeTheme(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

let started = false;
export function initTheme() {
  if (started) return;
  started = true;
  apply();
  media?.addEventListener('change', () => {
    if (getThemePref() === 'system') apply();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) apply();
  });
}
