import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShareFile, downloadBlob, isAppleMobile, prefersShare, shareFile, textFile, toFile, type ShareCapableNavigator } from '../../src/lib/download';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

const file = () => toFile(new Blob(['PK-zip'], { type: 'application/zip' }), 'backup.zip', 'application/zip');
const iosNav = (share: ShareCapableNavigator['share'], canShare: ShareCapableNavigator['canShare'] = () => true): ShareCapableNavigator => ({
  userAgent: IPHONE,
  maxTouchPoints: 5,
  share,
  canShare,
});
const domErr = (name: string) => Object.assign(new Error(name), { name });

afterEach(() => vi.restoreAllMocks());

describe('deteksi perangkat & dukungan Web Share', () => {
  it('mengenali iPhone dan iPadOS (UA desktop + layar sentuh)', () => {
    expect(isAppleMobile({ userAgent: IPHONE })).toBe(true);
    expect(isAppleMobile({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 0 })).toBe(false); // Mac biasa
    expect(isAppleMobile({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(false);
  });

  it('canShare({ files }) diperiksa sebelum share dipakai', () => {
    const canShare = vi.fn(() => true);
    expect(canShareFile(file(), iosNav(vi.fn(), canShare))).toBe(true);
    expect(canShare).toHaveBeenCalledWith({ files: [expect.any(File)] });
    expect(canShareFile(file(), iosNav(vi.fn(), () => false))).toBe(false);
    expect(canShareFile(file(), iosNav(vi.fn(), () => { throw new TypeError('x'); }))).toBe(false);
  });

  it('Web Share API tidak tersedia → tidak memilih share', () => {
    expect(canShareFile(file(), { userAgent: IPHONE })).toBe(false); // iOS lama tanpa share files
    expect(canShareFile(file(), { userAgent: IPHONE, share: vi.fn() })).toBe(false); // tanpa canShare
    expect(prefersShare(file(), { userAgent: IPHONE })).toBe(false);
  });

  it('share hanya diutamakan di iOS, bukan di Android meski didukung', () => {
    expect(prefersShare(file(), iosNav(vi.fn()))).toBe(true);
    expect(prefersShare(file(), { userAgent: ANDROID, share: vi.fn(), canShare: () => true })).toBe(false);
  });
});

describe('shareFile', () => {
  it('share berhasil → "shared", file dikirim ke Share Sheet', async () => {
    const share = vi.fn(async () => {});
    const f = file();
    await expect(shareFile(f, iosNav(share))).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ files: [f], title: 'backup.zip' });
  });

  it('share dibatalkan (AbortError) → "cancelled"', async () => {
    await expect(shareFile(file(), iosNav(vi.fn(async () => { throw domErr('AbortError'); })))).resolves.toBe('cancelled');
  });

  it('galat lain (mis. NotAllowedError) diteruskan agar pemanggil menawarkan unduhan', async () => {
    await expect(shareFile(file(), iosNav(vi.fn(async () => { throw domErr('NotAllowedError'); })))).rejects.toThrow('NotAllowedError');
    await expect(shareFile(file(), { userAgent: IPHONE })).rejects.toThrow(/tidak tersedia/);
  });

  it('navigator.share dipanggil sinkron (masih dalam aktivasi klik pengguna)', () => {
    const share = vi.fn(async () => {});
    void shareFile(file(), iosNav(share));
    expect(share).toHaveBeenCalledTimes(1); // sebelum ada microtask/await apa pun
  });
});

describe('fallback unduhan', () => {
  it('membuat <a download> dengan Blob URL lalu mencabutnya kemudian', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:mock-1');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('laporan.pdf');
      expect(this.getAttribute('href')).toBe('blob:mock-1');
      expect(document.body.contains(this)).toBe(true);
    });
    downloadBlob(new Blob(['%PDF']), 'laporan.pdf');
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith('blob:mock-1');
    vi.useRealTimers();
  });

  it('file teks: nama, tipe MIME, dan isi UTF-8 benar', async () => {
    const f = textFile('﻿nama;berat\nKaiara;7,1', 'data.csv', 'text/csv');
    expect(f.name).toBe('data.csv');
    expect(f.type).toBe('text/csv');
    expect(await f.text()).toContain('7,1');
  });
});
