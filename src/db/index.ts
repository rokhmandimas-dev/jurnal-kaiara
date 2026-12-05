import { JurnalDB } from './schema';

export const db = new JurnalDB();

export type DbStatus = { ok: true } | { ok: false; message: string };

/** Membuka database dan menerjemahkan galat IndexedDB menjadi pesan yang dipahami pengguna. */
export async function openDatabase(): Promise<DbStatus> {
  if (typeof indexedDB === 'undefined') {
    return { ok: false, message: 'Browser ini tidak mendukung IndexedDB, sehingga data tidak dapat disimpan.' };
  }
  try {
    await db.open();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: describeDbError(e) };
  }
}

export function describeDbError(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  const inner = (e as { inner?: { name?: string } })?.inner?.name ?? '';
  const n = `${name} ${inner}`;
  if (/QuotaExceeded/i.test(n)) return 'Ruang penyimpanan perangkat penuh. Hapus beberapa media atau buat backup lalu kosongkan ruang.';
  if (/VersionError/i.test(n)) return 'Versi database di perangkat lebih baru dari aplikasi. Muat ulang halaman untuk memperbarui aplikasi.';
  if (/InvalidState|SecurityError|MissingAPI/i.test(n))
    return 'Penyimpanan lokal diblokir (mungkin mode penyamaran/incognito atau pengaturan privasi). Buka aplikasi di mode biasa.';
  if (/DatabaseClosed|Abort/i.test(n)) return 'Database tertutup tiba-tiba. Tutup tab lain aplikasi ini lalu muat ulang.';
  return 'Gagal mengakses database lokal. Coba muat ulang aplikasi.';
}
