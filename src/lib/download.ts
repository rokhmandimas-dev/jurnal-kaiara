/**
 * Menyimpan file buatan aplikasi ke perangkat — tanpa mengirim apa pun ke server.
 *
 * Dua mekanisme:
 * - Unduhan biasa (<a download> + Blob URL): dipakai di Android, desktop, dan sebagai cadangan.
 * - Web Share API dengan file (Share Sheet): dipakai di iPhone/iPad, karena unduhan lewat
 *   Blob URL tidak selalu bekerja di PWA Home Screen iOS. Pengguna memilih "Simpan ke File",
 *   AirDrop, dll. File tetap berpindah langsung dari perangkat; tidak ada server yang terlibat.
 *
 * navigator.share() WAJIB dipanggil langsung dari klik pengguna (transient activation).
 * Karena itu file selalu disiapkan lebih dulu, lalu tombol terpisah memanggil `shareFile`.
 */

/** Bagian Navigator yang dipakai — dapat diganti di unit test. */
export interface ShareCapableNavigator {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
}

const nav = (): ShareCapableNavigator | undefined => (typeof navigator === 'undefined' ? undefined : navigator);

/** iPhone, iPod, atau iPad (iPadOS 13+ mengaku "Macintosh" tetapi punya layar sentuh). */
export function isAppleMobile(n: ShareCapableNavigator | undefined = nav()): boolean {
  if (!n) return false;
  if (/iPhone|iPad|iPod/i.test(n.userAgent)) return true;
  return /Macintosh/i.test(n.userAgent) && (n.maxTouchPoints ?? 0) > 1;
}

/** Apakah browser dapat membagikan file ini lewat Share Sheet. */
export function canShareFile(file: File, n: ShareCapableNavigator | undefined = nav()): boolean {
  if (!n || typeof n.share !== 'function' || typeof n.canShare !== 'function') return false;
  try {
    return n.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Apakah tombol utama sebaiknya "Simpan / Bagikan" (Share Sheet) alih-alih "Unduh".
 * Hanya di iOS/iPadOS: di Android & desktop unduhan biasa lebih sesuai harapan pengguna.
 */
export function prefersShare(file: File, n: ShareCapableNavigator | undefined = nav()): boolean {
  return isAppleMobile(n) && canShareFile(file, n);
}

export type ShareOutcome = 'shared' | 'cancelled';

/**
 * Membuka Share Sheet untuk file. Panggil LANGSUNG dari event klik (tanpa `await` sebelumnya).
 * - 'shared'    : Share Sheet ditutup dengan memilih tujuan. BUKAN bukti pasti file tersimpan.
 * - 'cancelled' : pengguna menutup Share Sheet (AbortError).
 * Galat lain (mis. NotAllowedError) diteruskan agar pemanggil bisa menawarkan unduhan biasa.
 */
export async function shareFile(file: File, n: ShareCapableNavigator | undefined = nav()): Promise<ShareOutcome> {
  if (!n?.share) throw new Error('Web Share API tidak tersedia');
  try {
    await n.share({ files: [file], title: file.name });
    return 'shared';
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
    throw e;
  }
}

/** Memicu unduhan file di browser tanpa mengirim apa pun ke server. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Jangan dicabut terlalu cepat: Safari membaca Blob URL secara asinkron.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Membungkus Blob menjadi File bernama (dibutuhkan Web Share API). */
export function toFile(blob: Blob, filename: string, mime = blob.type || 'application/octet-stream'): File {
  return new File([blob], filename, { type: mime, lastModified: Date.now() });
}

/**
 * File teks UTF-8. MIME tanpa parameter charset agar lolos pemeriksaan tipe `canShare`;
 * isi tetap UTF-8 karena TextEncoder/Blob selalu menulis UTF-8.
 */
export function textFile(text: string, filename: string, mime: string): File {
  return new File([text], filename, { type: mime, lastModified: Date.now() });
}

export function stampForFile(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
