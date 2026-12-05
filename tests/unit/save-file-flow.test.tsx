import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '../../src/db';
import { SETTING_KEYS } from '../../src/db/settings';
import { ToastProvider } from '../../src/components/ui/Toast';
import { BackupSection } from '../../src/features/settings/BackupSection';
import { ExportSection } from '../../src/features/settings/ExportSection';

// Isi ZIP tidak relevan untuk alur simpan (pembuatan & validasi backup diuji di backup.test.ts).
vi.mock('../../src/features/backup/backup', async (orig) => ({
  ...(await orig<typeof import('../../src/features/backup/backup')>()),
  createBackup: vi.fn(async () => ({ blob: new Blob(['PK-isi-backup'], { type: 'application/zip' }), manifest: {} })),
}));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const domErr = (name: string) => Object.assign(new Error(name), { name });

function setNavigator(ua: string, share?: (d: ShareData) => Promise<void>, canShare?: (d: ShareData) => boolean) {
  const n = window.navigator as unknown as Record<string, unknown>;
  Object.defineProperty(n, 'userAgent', { value: ua, configurable: true });
  Object.defineProperty(n, 'maxTouchPoints', { value: 5, configurable: true });
  Object.defineProperty(n, 'share', { value: share, configurable: true, writable: true });
  Object.defineProperty(n, 'canShare', { value: canShare, configurable: true, writable: true });
}

let anchorClicks: { name: string; href: string }[] = [];
const lastBackup = async () => (await db.settings.get(SETTING_KEYS.lastBackupAt))?.value;

beforeEach(async () => {
  await db.delete();
  await db.open();
  anchorClicks = [];
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:uji'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    anchorClicks.push({ name: this.download, href: this.href });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderBackup = () => render(<ToastProvider><BackupSection /></ToastProvider>);
const renderExport = () => render(<ToastProvider><ExportSection /></ToastProvider>);

async function buildBackup() {
  fireEvent.click(await screen.findByRole('button', { name: /Buat backup ZIP/ }));
  await screen.findByRole('dialog', { name: 'Simpan file backup' });
}

describe('backup di iPhone (Web Share API dengan file)', () => {
  it('membuat file dulu; share TIDAK dipanggil otomatis; status backup belum berubah', async () => {
    const share = vi.fn(async () => {});
    setNavigator(IPHONE, share, () => true);
    renderBackup();
    await buildBackup();
    expect(screen.getByTestId('file-name').textContent).toMatch(/^jurnal-kaiara-backup-\d{8}-\d{4}\.zip$/);
    expect(share).not.toHaveBeenCalled();
    expect(anchorClicks).toHaveLength(0);
    expect(await lastBackup()).toBeUndefined();
  });

  it('share berhasil → status baru berubah setelah pengguna mengonfirmasi', async () => {
    const share = vi.fn(async (_: ShareData) => {});
    setNavigator(IPHONE, share, () => true);
    renderBackup();
    await buildBackup();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan / Bagikan' }));
    expect(share).toHaveBeenCalledTimes(1);
    const sent = share.mock.calls[0][0].files![0];
    expect(sent.type).toBe('application/zip');
    expect(await sent.text()).toBe('PK-isi-backup');

    const confirm = await screen.findByRole('button', { name: 'Ya, file backup sudah tersimpan' });
    expect(await lastBackup()).toBeUndefined(); // selesainya Share Sheet bukan bukti tersimpan
    await act(async () => fireEvent.click(confirm));
    await waitFor(async () => expect(typeof (await lastBackup())).toBe('string'));
  });

  it('share dibatalkan (AbortError) → tidak ada konfirmasi, status tidak berubah', async () => {
    setNavigator(IPHONE, vi.fn(async () => { throw domErr('AbortError'); }), () => true);
    renderBackup();
    await buildBackup();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan / Bagikan' }));
    await screen.findByText(/File belum disimpan/);
    expect(screen.queryByRole('button', { name: /sudah tersimpan/ })).toBeNull();
    expect(await lastBackup()).toBeUndefined();
  });

  it('Share Sheet gagal dibuka → menawarkan unduhan langsung sebagai alternatif', async () => {
    setNavigator(IPHONE, vi.fn(async () => { throw domErr('NotAllowedError'); }), () => true);
    renderBackup();
    await buildBackup();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan / Bagikan' }));
    await screen.findByText(/tidak dapat dibuka/);
    fireEvent.click(screen.getByRole('button', { name: 'Unduh langsung (alternatif)' }));
    expect(anchorClicks).toHaveLength(1);
    expect(anchorClicks[0].name).toMatch(/\.zip$/);
    expect(await lastBackup()).toBeUndefined();
  });

  it('iOS tanpa dukungan share file (canShare false) → hanya tombol unduh', async () => {
    setNavigator(IPHONE, vi.fn(), () => false);
    renderBackup();
    await buildBackup();
    expect(screen.queryByRole('button', { name: 'Simpan / Bagikan' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Unduh file' })).toBeTruthy();
  });
});

describe('backup di browser tanpa Web Share API (Android/desktop)', () => {
  it('fallback unduhan; status berubah hanya setelah konfirmasi', async () => {
    setNavigator(ANDROID, undefined, undefined);
    renderBackup();
    await buildBackup();
    expect(screen.queryByRole('button', { name: 'Simpan / Bagikan' })).toBeNull();
    expect(screen.queryByRole('button', { name: /sudah tersimpan/ })).toBeNull(); // belum ada aksi simpan
    fireEvent.click(screen.getByRole('button', { name: 'Unduh file' }));
    expect(anchorClicks).toHaveLength(1);
    expect(anchorClicks[0].href).toBe('blob:uji');
    expect(await lastBackup()).toBeUndefined();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tutup' })[0]); // menutup tanpa konfirmasi
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await lastBackup()).toBeUndefined();
  });

  it('konfirmasi setelah unduhan memperbarui status "Backup terakhir"', async () => {
    setNavigator(ANDROID, undefined, undefined);
    renderBackup();
    await screen.findByText('belum pernah');
    await buildBackup();
    fireEvent.click(screen.getByRole('button', { name: 'Unduh file' }));
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Ya, file backup sudah tersimpan' })));
    await waitFor(() => expect(screen.queryByText('belum pernah')).toBeNull());
    expect(typeof (await lastBackup())).toBe('string');
  });
});

describe('ekspor JSON/CSV/PDF', () => {
  it('non-iOS: langsung diunduh seperti sebelumnya, tanpa dialog', async () => {
    setNavigator(ANDROID, undefined, undefined);
    renderExport();
    fireEvent.click(screen.getByRole('button', { name: 'Unduh JSON' }));
    await waitFor(() => expect(anchorClicks).toHaveLength(1));
    expect(anchorClicks[0].name).toMatch(/^jurnal-kaiara-data-\d{8}-\d{4}\.json$/);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('iOS: dialog Simpan/Bagikan, share hanya dipanggil dari klik pengguna', async () => {
    const share = vi.fn(async (_: ShareData) => {});
    setNavigator(IPHONE, share, () => true);
    renderExport();
    fireEvent.click(screen.getByRole('button', { name: 'Unduh JSON' }));
    await screen.findByRole('dialog', { name: 'Simpan file ekspor' });
    expect(share).not.toHaveBeenCalled();
    expect(anchorClicks).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Simpan / Bagikan' }));
    const sent = share.mock.calls[0][0].files![0];
    expect(sent.name).toMatch(/\.json$/);
    expect(sent.type).toBe('application/json');
    expect(JSON.parse(await sent.text())).toBeTypeOf('object');
    // ekspor tidak membutuhkan konfirmasi status
    await screen.findByText(/Lembar Bagikan selesai/);
    expect(screen.queryByRole('button', { name: /sudah tersimpan/ })).toBeNull();
  });

  it('CSV pengukuran: file text/csv dengan nama yang benar', async () => {
    setNavigator(ANDROID, undefined, undefined);
    renderExport();
    fireEvent.click(screen.getByRole('button', { name: 'Unduh CSV pengukuran' }));
    await waitFor(() => expect(anchorClicks).toHaveLength(1));
    expect(anchorClicks[0].name).toMatch(/^jurnal-kaiara-pengukuran-.*\.csv$/);
  });
});
