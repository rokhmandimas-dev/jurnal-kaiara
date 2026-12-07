/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages menyajikan aplikasi di subpath (/jurnal-kaiara/). Workflow deploy mengisi BASE_PATH;
// build lokal memakai path relatif ('./') agar tetap bisa dibuka dari mana saja.
const base = process.env.BASE_PATH || './';

/** Default sama dengan src/lib/cloud/config.ts (project STAGING). */
const DEFAULT_SUPABASE_URL = 'https://qndvbiwooqaqbsfixrqi.supabase.co';

/**
 * CSP mengizinkan koneksi keluar HANYA ke origin Supabase yang dikonfigurasi (HTTPS + WSS),
 * selain 'self'. Tanpa ini klien sinkronisasi diblokir oleh `connect-src 'self'`.
 */
function cspConnectSrc(supabaseUrl: string): Plugin {
  const u = new URL(supabaseUrl);
  const allowed = `'self' ${u.origin} wss://${u.host}`;
  return {
    name: 'kaiara-csp-connect-src',
    transformIndexHtml(html) {
      if (!html.includes("connect-src 'self';")) throw new Error('CSP connect-src tidak ditemukan di index.html');
      return html.replace("connect-src 'self';", `connect-src ${allowed};`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    cspConnectSrc(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Jurnal Kaiara',
        short_name: 'Jurnal Kaiara',
        description: 'Jurnal pribadi tumbuh kembang anak. Data tersimpan hanya di perangkat.',
        lang: 'id',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f2e6d6',
        theme_color: '#f2e6d6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Hanya aset aplikasi (kode, gaya, ikon, tabel WHO) yang di-cache.
        // Data pribadi anak berada di IndexedDB dan tidak pernah melewati service worker.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        navigateFallback: 'index.html',
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
  },
}));
