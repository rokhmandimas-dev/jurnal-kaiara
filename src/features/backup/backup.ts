/**
 * Backup & restore lokal dalam format ZIP.
 *
 * Struktur ZIP (formatVersion 2; v2 menambah data/sleep.json & data/stools.json; data/diapers.json opsional):
 *   manifest.json          — format, versi, waktu, jumlah record, checksum SHA-256 setiap file
 *   data/<tabel>.json      — isi setiap tabel (array JSON)
 *   data/media.json        — metadata media (tanpa isi file) + path file di dalam ZIP
 *   media/<id>.<ext>       — isi foto/video asli
 *
 * Restore: seluruh isi divalidasi (struktur, versi, checksum, skema record, referensi media)
 * SEBELUM database disentuh. Penulisan dilakukan dalam satu transaksi IndexedDB, sehingga
 * bila gagal di tengah jalan, data lama tetap utuh (rollback otomatis).
 *
 * Memori: backup disusun dengan ZipWriter (Blob media asli dirangkai, tidak disalin) dan dibaca
 * dengan ZipIndex (media = Blob.slice dari file backup). Checksum dihitung per potongan 4 MB.
 * JSZip hanya dipakai sebagai cadangan untuk ZIP tak lazim (mis. dikemas ulang dengan ZIP64).
 */
import JSZip from 'jszip';
import { Crc32, digestBlob, readBlobBytes, sha256Hex, ZipIndex, ZipTooLargeError, ZipUnsupportedError, ZipWriter } from './zip';
import { db } from '../../db';
import { DATA_TABLES, DB_VERSION, type DataTableName } from '../../db/schema';
import { SETTING_KEYS } from '../../db/settings';
import {
  firstError,
  validateDiaper,
  validateDocumentation,
  validateGrowth,
  validateHealth,
  validateMeal,
  validateMediaMeta,
  validateMilestone,
  validateProfile,
  validateRecipe,
  validateSleep,
  validateStool,
  validateVaccine,
  type Result,
} from '../../lib/validation';
import type {
  ChildProfile,
  DiaperChange,
  DocumentationItem,
  GrowthMeasurement,
  HealthEntry,
  MealEntry,
  MediaMeta,
  MediaRecord,
  Milestone,
  Recipe,
  SettingRecord,
  SleepSession,
  StoolRecord,
  VaccineRecord,
} from '../../types';

export const BACKUP_FORMAT = 'jurnal-kaiara-backup';
/**
 * v1 — format awal.
 * v2 — menambah tabel `sleep` dan `stools`. Backup v1 tetap dapat dipulihkan (kedua tabel dianggap kosong).
 *      Jurnal Popok (`data/diapers.json`) ditambahkan TANPA menaikkan versi format: file ini opsional.
 *      Backup v2 lama yang belum memilikinya dipulihkan dengan Jurnal Popok kosong. Bila file tercantum
 *      di manifest, file wajib ada dan checksum + setiap record divalidasi seperti tabel lain.
 */
export const BACKUP_FORMAT_VERSION = 2;
export const APP_VERSION = '1.3.0';

/** Versi format backup saat sebuah tabel pertama kali disertakan. */
const TABLE_SINCE_FORMAT: Partial<Record<DataTableName, number>> = { sleep: 2, stools: 2 };
/** Tabel yang ditambahkan di dalam format v2: boleh tidak ada di backup v2 yang lebih lama. */
const OPTIONAL_TABLES: ReadonlySet<DataTableName> = new Set<DataTableName>(['diapers']);

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  dbVersion: number;
  createdAt: string;
  counts: Record<string, number>;
  /** path file -> sha256 (hex) */
  files: Record<string, string>;
}

export interface BackupData {
  profile: ChildProfile[];
  growth: GrowthMeasurement[];
  meals: MealEntry[];
  recipes: Recipe[];
  health: HealthEntry[];
  vaccines: VaccineRecord[];
  milestones: Milestone[];
  documents: DocumentationItem[];
  sleep: SleepSession[];
  stools: StoolRecord[];
  diapers: DiaperChange[];
  settings: SettingRecord[];
}

export interface ValidatedBackup {
  manifest: BackupManifest;
  data: BackupData;
  media: MediaRecord[];
  totalMediaBytes: number;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

type MediaMetaWithFile = MediaMeta & { file: string };

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
};
const extFor = (mime: string) => EXT[mime] ?? (mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin');

const sha256 = sha256Hex;
const enc = new TextEncoder();

export type Progress = (msg: string) => void;

/** Membuat file backup ZIP dari seluruh database. */
export async function createBackup(onProgress: Progress = () => {}): Promise<{ blob: Blob; manifest: BackupManifest }> {
  onProgress('Membaca database…');
  // Snapshot konsisten: semua tabel dibaca dalam satu transaksi baca.
  const snapshot = await db.transaction('r', [...DATA_TABLES.map((t) => db.table(t)), db.media], async () => {
    const data = {} as Record<DataTableName, unknown[]>;
    for (const t of DATA_TABLES) data[t] = await db.table(t).toArray();
    const media = await db.media.toArray();
    return { data, media };
  });

  const zip = new ZipWriter();
  const files: Record<string, string> = {};
  const counts: Record<string, number> = {};

  try {
    for (const t of DATA_TABLES) {
      const bytes = enc.encode(JSON.stringify(snapshot.data[t], null, 1));
      const path = `data/${t}.json`;
      await zip.addBytes(path, bytes);
      files[path] = await sha256(bytes);
      counts[t] = snapshot.data[t].length;
    }

    // Media: hanya checksum & CRC yang dihitung (per potongan). Blob aslinya dirangkai ke ZIP tanpa disalin.
    const mediaMeta: MediaMetaWithFile[] = [];
    let i = 0;
    for (const m of snapshot.media) {
      i++;
      onProgress(`Menyiapkan media ${i}/${snapshot.media.length}…`);
      const path = `media/${m.id}.${extFor(m.mime)}`;
      const d = await digestBlob(m.blob, (done, total) =>
        onProgress(`Menyiapkan media ${i}/${snapshot.media.length} (${Math.round((done / total) * 100)}%)…`),
      );
      zip.addBlob(path, m.blob, d.crc32);
      files[path] = d.sha256;
      mediaMeta.push({ id: m.id, kind: m.kind, mime: m.mime, name: m.name, size: d.size, createdAt: m.createdAt, file: path });
    }
    const metaBytes = enc.encode(JSON.stringify(mediaMeta, null, 1));
    await zip.addBytes('data/media.json', metaBytes);
    files['data/media.json'] = await sha256(metaBytes);
    counts.media = mediaMeta.length;

    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: APP_VERSION,
      dbVersion: DB_VERSION,
      createdAt: new Date().toISOString(),
      counts,
      files,
    };
    await zip.addBytes('manifest.json', enc.encode(JSON.stringify(manifest, null, 2)));

    onProgress('Menyusun file ZIP…');
    return { blob: zip.finish('application/zip'), manifest };
  } catch (e) {
    if (e instanceof ZipTooLargeError) throw new BackupError('Backup terlalu besar (lebih dari 4 GB). Kurangi video di jurnal lalu coba lagi.');
    throw e;
  }
}

/** Di atas ukuran ini pengguna diperingatkan (risiko memori di iPhone/iPad). */
export const LARGE_BACKUP_BYTES = 400 * 1024 * 1024;

export interface BackupEstimate {
  /** Perkiraan ukuran file ZIP (bukan ukuran pasti). */
  totalBytes: number;
  /** Data catatan (JSON) sebelum kompresi — batas atas. */
  dataBytes: number;
  photoBytes: number;
  videoBytes: number;
  photoCount: number;
  videoCount: number;
}

/**
 * Perkiraan ukuran backup tanpa membaca isi media (hanya ukuran Blob).
 * Data JSON dihitung tanpa kompresi, jadi ukuran sebenarnya biasanya sedikit lebih kecil.
 */
export async function estimateBackup(): Promise<BackupEstimate> {
  return db.transaction('r', [...DATA_TABLES.map((t) => db.table(t)), db.media], async () => {
    let dataBytes = 0;
    let entries = DATA_TABLES.length + 2;
    for (const t of DATA_TABLES) dataBytes += enc.encode(JSON.stringify(await db.table(t).toArray(), null, 1)).byteLength;
    let photoBytes = 0, videoBytes = 0, photoCount = 0, videoCount = 0;
    await db.media.each((m) => {
      const size = m.blob?.size ?? m.size ?? 0;
      entries++;
      dataBytes += 260; // metadata media.json + entri manifest
      if (m.kind === 'video') {
        videoBytes += size;
        videoCount++;
      } else {
        photoBytes += size;
        photoCount++;
      }
    });
    const zipOverhead = entries * 140 + 22;
    return { totalBytes: dataBytes + photoBytes + videoBytes + zipOverhead, dataBytes, photoBytes, videoBytes, photoCount, videoCount };
  });
}

export async function markBackupDone(): Promise<void> {
  await db.settings.put({ key: SETTING_KEYS.lastBackupAt, value: new Date().toISOString() });
}

const VALIDATORS: Record<Exclude<DataTableName, 'settings'>, (x: unknown) => Result<unknown>> = {
  profile: validateProfile,
  growth: (x) => validateGrowth(x),
  meals: validateMeal,
  recipes: validateRecipe,
  health: validateHealth,
  vaccines: validateVaccine,
  milestones: validateMilestone,
  documents: validateDocumentation,
  sleep: (x) => validateSleep(x),
  stools: validateStool,
  diapers: (x) => validateDiaper(x),
};

const TABLE_LABEL: Record<DataTableName, string> = {
  profile: 'Profil',
  growth: 'Pertumbuhan',
  meals: 'MPASI',
  recipes: 'Resep',
  health: 'Kesehatan',
  vaccines: 'Vaksinasi',
  milestones: 'Milestone',
  documents: 'Dokumentasi',
  sleep: 'Tidur',
  stools: 'Jurnal BAB',
  diapers: 'Jurnal Popok',
  settings: 'Pengaturan',
};

const ALLOWED_SETTINGS = new Set<string>(Object.values(SETTING_KEYS));

/** Validasi nilai pengaturan tertentu saat restore. */
function validSettingValue(s: SettingRecord): boolean {
  if (s.key === SETTING_KEYS.sleepTargetHours) return typeof s.value === 'number' && s.value >= 4 && s.value <= 20;
  if (s.key === SETTING_KEYS.sleepUseAgeRecommendation) return typeof s.value === 'boolean';
  return ['string', 'number', 'boolean'].includes(typeof s.value);
}

/** Akses isi ZIP: hemat memori (ZipIndex) atau cadangan JSZip (seluruh file dimuat). */
interface Archive {
  has(path: string): boolean;
  bytes(path: string): Promise<Uint8Array>;
  media(path: string, mime: string, onChunk?: (done: number, total: number) => void): Promise<{ blob: Blob; sha256: string; size: number }>;
}

function indexArchive(idx: ZipIndex): Archive {
  const crcOf = (path: string) => idx.entry(path)!.crc >>> 0;
  return {
    has: (path) => idx.has(path),
    async bytes(path) {
      let bytes: Uint8Array;
      try {
        bytes = await readBlobBytes(await idx.blob(path));
      } catch {
        throw new BackupError(`File "${path}" rusak dan tidak dapat dibaca.`);
      }
      if (new Crc32().update(bytes).digest() !== crcOf(path)) throw new BackupError(`File "${path}" rusak (CRC tidak cocok).`);
      return bytes;
    },
    async media(path, mime, onChunk) {
      let blob: Blob;
      let d: Awaited<ReturnType<typeof digestBlob>>;
      try {
        blob = await idx.blob(path, mime); // STORE: potongan file backup, tanpa salinan
        d = await digestBlob(blob, onChunk);
      } catch {
        throw new BackupError(`File media "${path}" rusak dan tidak dapat dibaca.`);
      }
      if (d.crc32 !== crcOf(path)) throw new BackupError(`File media "${path}" rusak (CRC tidak cocok).`);
      return { blob, sha256: d.sha256, size: d.size };
    },
  };
}

function jszipArchive(zip: JSZip): Archive {
  return {
    has: (path) => !!zip.file(path),
    bytes: (path) => zip.file(path)!.async('uint8array'),
    async media(path, mime) {
      const bytes = await zip.file(path)!.async('uint8array');
      return { blob: new Blob([bytes as BlobPart], { type: mime }), sha256: await sha256(bytes), size: bytes.byteLength };
    },
  };
}

async function openArchive(file: Blob): Promise<Archive> {
  try {
    const idx = await ZipIndex.open(file);
    const needsInflate = [...idx.entries.values()].some((e) => e.method === 8);
    if (!needsInflate || typeof DecompressionStream !== 'undefined') return indexArchive(idx);
  } catch (e) {
    if (!(e instanceof ZipUnsupportedError)) throw new BackupError('File backup tidak dapat dibaca. Coba pilih ulang filenya.');
  }
  // Cadangan untuk ZIP tak lazim: memuat seluruh file ke memori (perilaku lama).
  try {
    return jszipArchive(await JSZip.loadAsync(await readBlobBytes(file), { checkCRC32: true }));
  } catch {
    throw new BackupError('File bukan arsip ZIP yang valid atau sudah rusak.');
  }
}

async function readJson(zip: Archive, path: string, expectedHash: string | undefined): Promise<unknown> {
  if (!zip.has(path)) throw new BackupError(`File "${path}" tidak ada di dalam backup.`);
  const bytes = await zip.bytes(path);
  if (expectedHash !== undefined && (await sha256(bytes)) !== expectedHash)
    throw new BackupError(`File "${path}" rusak (checksum tidak cocok).`);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BackupError(`File "${path}" bukan JSON yang valid.`);
  }
}

/** Membaca & memvalidasi file backup. Tidak mengubah database sama sekali. */
export async function readBackup(file: Blob, onProgress: Progress = () => {}): Promise<ValidatedBackup> {
  onProgress('Membuka file ZIP…');
  const zip = await openArchive(file);

  const manifestRaw = await readJson(zip, 'manifest.json', undefined).catch((e) => {
    throw e instanceof BackupError && e.message.includes('tidak ada')
      ? new BackupError('Ini bukan file backup Jurnal Kaiara (manifest.json tidak ditemukan).')
      : e;
  });
  const m = manifestRaw as Partial<BackupManifest>;
  if (!m || typeof m !== 'object' || m.format !== BACKUP_FORMAT)
    throw new BackupError('Ini bukan file backup Jurnal Kaiara (format tidak dikenali).');
  if (typeof m.formatVersion !== 'number' || !Number.isInteger(m.formatVersion) || m.formatVersion < 1)
    throw new BackupError('Versi format backup tidak valid.');
  if (m.formatVersion > BACKUP_FORMAT_VERSION)
    throw new BackupError(
      `Backup dibuat oleh versi aplikasi yang lebih baru (format v${m.formatVersion}). Perbarui aplikasi terlebih dahulu.`,
    );
  if (!m.files || typeof m.files !== 'object' || typeof m.createdAt !== 'string')
    throw new BackupError('Manifest backup tidak lengkap.');
  const manifest = m as BackupManifest;

  // Setiap file yang tercantum harus ada (tidak ada file yang hilang).
  for (const path of Object.keys(manifest.files)) {
    if (!/^(data\/[a-z]+\.json|media\/[A-Za-z0-9_-]+\.[a-z0-9]+)$/.test(path)) throw new BackupError(`Nama file tidak valid di manifest: ${path}`);
    if (!zip.has(path)) throw new BackupError(`File "${path}" hilang dari backup.`);
  }

  onProgress('Memvalidasi data…');
  const data = {} as Record<DataTableName, unknown[]>;
  for (const t of DATA_TABLES) {
    const path = `data/${t}.json`;
    // Tabel yang belum ada pada versi format backup lama dianggap kosong.
    const since = TABLE_SINCE_FORMAT[t];
    if ((since !== undefined && manifest.formatVersion < since) || (OPTIONAL_TABLES.has(t) && !(path in manifest.files))) {
      data[t] = [];
      continue;
    }
    const raw = await readJson(zip, path, manifest.files[path]);
    if (!Array.isArray(raw)) throw new BackupError(`Data ${TABLE_LABEL[t]} tidak valid.`);
    if (t === 'settings') {
      data.settings = raw
        .filter((s): s is SettingRecord => !!s && typeof s === 'object' && typeof (s as SettingRecord).key === 'string')
        .filter((s) => ALLOWED_SETTINGS.has(s.key))
        .filter(validSettingValue)
        .map((s) => ({ key: s.key, value: s.value }));
      continue;
    }
    const ids = new Set<string>();
    data[t] = raw.map((rec, i) => {
      const r = VALIDATORS[t](rec);
      if (!r.ok) throw new BackupError(`${TABLE_LABEL[t]} baris ke-${i + 1} tidak valid: ${firstError(r.errors)}`);
      const id = (r.value as { id: string }).id;
      if (ids.has(id)) throw new BackupError(`${TABLE_LABEL[t]}: ID ganda ditemukan.`);
      ids.add(id);
      return r.value;
    });
  }
  if (data.profile.length > 1) throw new BackupError('Backup berisi lebih dari satu profil.');
  if ((data.sleep as SleepSession[]).filter((x) => !x.endAt).length > 1)
    throw new BackupError('Backup berisi lebih dari satu sesi tidur yang belum selesai.');

  onProgress('Memeriksa media…');
  const metaRaw = await readJson(zip, 'data/media.json', manifest.files['data/media.json']);
  if (!Array.isArray(metaRaw)) throw new BackupError('Metadata media tidak valid.');
  const media: MediaRecord[] = [];
  let totalMediaBytes = 0;
  let i = 0;
  for (const raw of metaRaw) {
    i++;
    onProgress(`Memeriksa media ${i}/${metaRaw.length}…`);
    const r = validateMediaMeta(raw);
    if (!r.ok) throw new BackupError(`Metadata media ke-${i} tidak valid: ${firstError(r.errors)}`);
    const path = (raw as { file?: unknown }).file;
    if (typeof path !== 'string' || !manifest.files[path]) throw new BackupError(`File media ke-${i} tidak tercatat di manifest.`);
    const n = i;
    const got = await zip.media(path, r.value.mime, (done, total) =>
      onProgress(`Memeriksa media ${n}/${metaRaw.length} (${Math.round((done / total) * 100)}%)…`),
    );
    if (got.sha256 !== manifest.files[path]) throw new BackupError(`File media "${path}" rusak (checksum tidak cocok).`);
    if (got.size !== r.value.size) throw new BackupError(`Ukuran media "${path}" tidak sesuai.`);
    media.push({ ...r.value, blob: got.blob });
    totalMediaBytes += got.size;
  }

  // Integritas referensi: semua media yang dirujuk harus ada.
  const mediaIds = new Set(media.map((x) => x.id));
  const refs: string[] = [];
  for (const t of ['meals', 'recipes', 'health', 'vaccines', 'milestones', 'stools'] as const)
    for (const rec of data[t] as { mediaIds: string[] }[]) refs.push(...rec.mediaIds);
  for (const d of data.documents as DocumentationItem[]) refs.push(d.mediaId);
  for (const p of data.profile as ChildProfile[]) if (p.photoMediaId) refs.push(p.photoMediaId);
  const missing = refs.filter((id) => !mediaIds.has(id));
  if (missing.length) throw new BackupError(`${missing.length} media yang dirujuk tidak ada di dalam backup.`);

  return { manifest, data: data as unknown as BackupData, media, totalMediaBytes };
}

export type RestoreMode = 'replace' | 'merge';
export interface RestoreResult {
  added: number;
  skipped: number;
}

/**
 * Menerapkan backup yang SUDAH divalidasi.
 * - replace: seluruh data saat ini diganti isi backup.
 * - merge: hanya menambah record yang ID-nya belum ada; record yang sudah ada tidak diubah.
 * Semua dalam satu transaksi: gagal = tidak ada perubahan.
 */
export async function applyBackup(backup: ValidatedBackup, mode: RestoreMode): Promise<RestoreResult> {
  const tables = [...DATA_TABLES.map((t) => db.table(t)), db.media];
  let added = 0;
  let skipped = 0;
  await db.transaction('rw', tables, async () => {
    if (mode === 'replace') {
      for (const t of tables) await t.clear();
      for (const t of DATA_TABLES) {
        const rows = backup.data[t] as unknown[];
        if (rows.length) await db.table(t).bulkAdd(rows);
        added += rows.length;
      }
      if (backup.media.length) await db.media.bulkAdd(backup.media);
      added += backup.media.length;
      return;
    }
    // merge
    const refs = new Set<string>();
    for (const t of DATA_TABLES) {
      if (t === 'settings') continue; // pengaturan perangkat saat ini dipertahankan
      const table = db.table(t);
      const rows = backup.data[t] as { id: string }[];
      const current = await table.bulkGet(rows.map((r) => r.id));
      let fresh = rows.filter((_, i) => !current[i]);
      if (t === 'sleep') {
        // Cegah dua sesi tidur aktif: sesi aktif dari backup dilewati bila perangkat sudah punya sesi aktif.
        const hasActive = (await db.sleep.filter((x) => !x.endAt).count()) > 0;
        if (hasActive) fresh = fresh.filter((x) => !!(x as unknown as SleepSession).endAt);
      }
      if (fresh.length) await table.bulkAdd(fresh);
      for (const r of fresh) for (const id of mediaRefs(r)) refs.add(id);
      added += fresh.length;
      skipped += rows.length - fresh.length;
    }
    // Hanya media milik record baru yang ditambahkan (mencegah media yatim).
    const wanted = backup.media.filter((x) => refs.has(x.id));
    const existingMedia = await db.media.bulkGet(wanted.map((x) => x.id));
    const freshMedia = wanted.filter((_, i) => !existingMedia[i]);
    if (freshMedia.length) await db.media.bulkAdd(freshMedia);
    added += freshMedia.length;
    skipped += backup.media.length - freshMedia.length;
  });
  return { added, skipped };
}

/** ID media yang dirujuk sebuah record (mediaIds, mediaId, atau photoMediaId). */
export function mediaRefs(rec: object): string[] {
  const r = rec as { mediaIds?: string[]; mediaId?: string; photoMediaId?: string };
  return [...(r.mediaIds ?? []), ...(r.mediaId ? [r.mediaId] : []), ...(r.photoMediaId ? [r.photoMediaId] : [])];
}

/** Media yang tidak dirujuk record mana pun (mis. sisa dari proses yang terputus). */
export async function findOrphanMedia(): Promise<{ ids: string[]; bytes: number }> {
  const refs = new Set<string>();
  for (const t of DATA_TABLES) {
    if (t === 'settings') continue;
    await db.table(t).each((r: object) => mediaRefs(r).forEach((id) => refs.add(id)));
  }
  const ids: string[] = [];
  let bytes = 0;
  await db.media.each((m) => {
    if (!refs.has(m.id)) {
      ids.push(m.id);
      bytes += m.size;
    }
  });
  return { ids, bytes };
}

export function summarize(b: ValidatedBackup): { label: string; count: number }[] {
  return [
    ...DATA_TABLES.filter((t) => t !== 'settings').map((t) => ({ label: TABLE_LABEL[t], count: (b.data[t] as unknown[]).length })),
    { label: 'Media (foto/video)', count: b.media.length },
  ];
}
