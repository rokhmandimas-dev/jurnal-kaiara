import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { setThemePref } from '../../src/lib/theme';

const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
const count = (re: RegExp) => (html.match(re) ?? []).length;

describe('metadata iOS/PWA di index.html', () => {
  it('judul Home Screen & mode standalone iOS', () => {
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Jurnal Kaiara" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
  });

  it('tanpa duplikat: satu apple-touch-icon, satu viewport, dua theme-color (terang & gelap)', () => {
    expect(count(/rel="apple-touch-icon"/g)).toBe(1);
    expect(count(/name="viewport"/g)).toBe(1);
    expect(count(/name="apple-mobile-web-app-title"/g)).toBe(1);
    expect(count(/name="apple-mobile-web-app-capable"/g)).toBe(1);
    expect(html).toContain('<meta name="theme-color" content="#f2e6d6" media="(prefers-color-scheme: light)" />');
    expect(html).toContain('<meta name="theme-color" content="#0b2624" media="(prefers-color-scheme: dark)" />');
    expect(count(/name="theme-color"/g)).toBe(2);
  });

  it('zoom tetap aktif (tanpa maximum-scale / user-scalable=no)', () => {
    const vp = /name="viewport" content="([^"]+)"/.exec(html)![1];
    expect(vp).toContain('viewport-fit=cover');
    expect(vp).not.toMatch(/maximum-scale|user-scalable/);
  });

  it('tidak ada splash screen khusus iOS', () => {
    expect(html).not.toContain('apple-touch-startup-image');
  });
});

describe('theme.ts menyelaraskan semua meta theme-color', () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#f2e6d6" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#0b2624" media="(prefers-color-scheme: dark)">';
  });
  const metas = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));

  it('pilihan manual menimpa kedua meta (tidak dikalahkan media query sistem)', () => {
    setThemePref('dark');
    expect(metas()).toEqual(['#0b2624', '#0b2624']);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    setThemePref('light');
    expect(metas()).toEqual(['#f2e6d6', '#f2e6d6']);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('atribut media tetap ada (tidak dihapus)', () => {
    setThemePref('system');
    expect([...document.querySelectorAll('meta[name="theme-color"][media]')]).toHaveLength(2);
  });
});
