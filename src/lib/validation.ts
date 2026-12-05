/**
 * Validasi data. Dipakai oleh formulir (pesan galat per-field) dan oleh proses
 * restore backup (setiap record diperiksa sebelum masuk database).
 */
import type {
  ChildProfile,
  DiaperChange,
  DocumentationItem,
  FoodCategory,
  GrowthMeasurement,
  HealthEntry,
  Ingredient,
  MealEntry,
  Medication,
  MediaMeta,
  Milestone,
  MilestoneCategory,
  Recipe,
  SleepSession,
  SleepType,
  StoolColor,
  StoolRecord,
  StoolTexture,
  StoolVolume,
  UrineLevel,
  VaccineRecord,
  VaccineStatus,
} from '../types';
import { isValidISODate, isValidTime, todayISO } from './dates';
import { FOOD_CATEGORIES, MILESTONE_CATEGORIES, SHORT_MAX, STOOL_COLORS, STOOL_TEXTURES, STOOL_VOLUMES, TEXT_MAX, URINE_LEVELS, VACCINE_STATUSES } from './constants';

export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };

type Obj = Record<string, unknown>;

class V {
  errors: Errors = {};
  constructor(public src: Obj) {}

  private set(k: string, msg: string) {
    if (!this.errors[k]) this.errors[k] = msg;
  }

  str(k: string, opts: { required?: boolean; max?: number; label?: string } = {}): string | undefined {
    const raw = this.src[k];
    const label = opts.label ?? k;
    if (raw === undefined || raw === null || raw === '') {
      if (opts.required) this.set(k, `${label} wajib diisi`);
      return undefined;
    }
    if (typeof raw !== 'string') {
      this.set(k, `${label} tidak valid`);
      return undefined;
    }
    const v = raw.trim();
    if (!v) {
      if (opts.required) this.set(k, `${label} wajib diisi`);
      return undefined;
    }
    const max = opts.max ?? SHORT_MAX;
    if (v.length > max) this.set(k, `${label} maksimal ${max} karakter`);
    return v;
  }

  num(k: string, opts: { required?: boolean; min: number; max: number; label?: string }): number | undefined {
    const raw = this.src[k];
    const label = opts.label ?? k;
    if (raw === undefined || raw === null || raw === '') {
      if (opts.required) this.set(k, `${label} wajib diisi`);
      return undefined;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      this.set(k, `${label} harus berupa angka`);
      return undefined;
    }
    if (raw < opts.min || raw > opts.max) {
      this.set(k, `${label} harus antara ${opts.min} dan ${opts.max}`);
      return undefined;
    }
    return raw;
  }

  date(k: string, opts: { required?: boolean; label?: string; notFuture?: boolean } = {}): string | undefined {
    const raw = this.src[k];
    const label = opts.label ?? k;
    if (raw === undefined || raw === null || raw === '') {
      if (opts.required) this.set(k, `${label} wajib diisi`);
      return undefined;
    }
    if (!isValidISODate(raw)) {
      this.set(k, `${label} tidak valid`);
      return undefined;
    }
    if (opts.notFuture && raw > todayISO()) {
      this.set(k, `${label} tidak boleh di masa depan`);
    }
    return raw;
  }

  time(k: string, label = k): string | undefined {
    const raw = this.src[k];
    if (raw === undefined || raw === null || raw === '') return undefined;
    if (!isValidTime(raw)) {
      this.set(k, `${label} tidak valid (format JJ:MM)`);
      return undefined;
    }
    return raw;
  }

  oneOf<T extends string>(k: string, allowed: readonly T[], label = k, fallback?: T): T {
    const raw = this.src[k];
    if (typeof raw === 'string' && (allowed as readonly string[]).includes(raw)) return raw as T;
    if (fallback !== undefined && (raw === undefined || raw === null || raw === '')) return fallback;
    this.set(k, `${label} tidak valid`);
    return allowed[0];
  }

  id(k = 'id'): string {
    const raw = this.src[k];
    if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw)) {
      this.set(k, 'ID tidak valid');
      return '';
    }
    return raw;
  }

  stamp(k: string): string {
    const raw = this.src[k];
    if (typeof raw === 'string' && !Number.isNaN(Date.parse(raw))) return raw;
    return new Date().toISOString();
  }

  idList(k: string): string[] {
    const raw = this.src[k];
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(x))) {
      this.set(k, 'Daftar media tidak valid');
      return [];
    }
    return raw as string[];
  }

  fail(k: string, msg: string) {
    this.set(k, msg);
  }

  result<T>(value: T): Result<T> {
    return Object.keys(this.errors).length ? { ok: false, errors: this.errors } : { ok: true, value };
  }
}

function asObj(input: unknown): Obj | null {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Obj) : null;
}

const notObject = <T>(): Result<T> => ({ ok: false, errors: { _: 'Data bukan objek' } });

/** Menghapus key bernilai undefined agar data rapi di IndexedDB/JSON */
export function compact<T extends object>(o: T): T {
  const out = {} as T;
  for (const [k, v] of Object.entries(o)) if (v !== undefined) (out as Obj)[k] = v;
  return out;
}

const FOOD_CATS = FOOD_CATEGORIES.map((x) => x.value) as FoodCategory[];
const MS_CATS = MILESTONE_CATEGORIES.map((x) => x.value) as MilestoneCategory[];
const VAX_STATUSES = VACCINE_STATUSES.map((x) => x.value) as VaccineStatus[];

function validateIngredients(v: V, k: string): Ingredient[] {
  const raw = v.src[k];
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 50) {
    v.fail(k, 'Daftar bahan tidak valid');
    return [];
  }
  const out: Ingredient[] = [];
  raw.forEach((item, i) => {
    const o = asObj(item);
    if (!o) return v.fail(k, `Bahan ke-${i + 1} tidak valid`);
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name) return v.fail(k, `Nama bahan ke-${i + 1} wajib diisi`);
    if (name.length > SHORT_MAX) return v.fail(k, `Nama bahan ke-${i + 1} terlalu panjang`);
    const category = FOOD_CATS.includes(o.category as FoodCategory) ? (o.category as FoodCategory) : 'lainnya';
    const amount = typeof o.amount === 'string' && o.amount.trim() ? o.amount.trim().slice(0, SHORT_MAX) : undefined;
    out.push(compact({ name, category, amount }));
  });
  return out;
}

function validateMedications(v: V, k: string): Medication[] {
  const raw = v.src[k];
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 30) {
    v.fail(k, 'Daftar obat tidak valid');
    return [];
  }
  const out: Medication[] = [];
  raw.forEach((item, i) => {
    const o = asObj(item);
    if (!o) return v.fail(k, `Obat ke-${i + 1} tidak valid`);
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name) return v.fail(k, `Nama obat/suplemen ke-${i + 1} wajib diisi`);
    const dose = typeof o.dose === 'string' && o.dose.trim() ? o.dose.trim().slice(0, SHORT_MAX) : undefined;
    let time: string | undefined;
    if (o.time !== undefined && o.time !== '') {
      if (!isValidTime(o.time)) return v.fail(k, `Waktu obat ke-${i + 1} tidak valid`);
      time = o.time as string;
    }
    out.push(compact({ name: name.slice(0, SHORT_MAX), dose, time }));
  });
  return out;
}

export function validateProfile(input: unknown): Result<ChildProfile> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<ChildProfile>({
    id: 'main',
    fullName: v.str('fullName', { required: true, label: 'Nama lengkap' }) ?? '',
    nickname: v.str('nickname', { label: 'Nama panggilan' }),
    sex: v.oneOf('sex', ['female', 'male'] as const, 'Jenis kelamin'),
    birthDate: v.date('birthDate', { required: true, label: 'Tanggal lahir', notFuture: true }) ?? '',
    birthTime: v.time('birthTime', 'Jam lahir'),
    birthWeightKg: v.num('birthWeightKg', { min: 0.3, max: 7, label: 'Berat lahir (kg)' }),
    birthLengthCm: v.num('birthLengthCm', { min: 25, max: 65, label: 'Panjang lahir (cm)' }),
    birthHeadCm: v.num('birthHeadCm', { min: 20, max: 45, label: 'Lingkar kepala lahir (cm)' }),
    bloodType: v.str('bloodType', { max: 10, label: 'Golongan darah' }),
    photoMediaId: typeof o.photoMediaId === 'string' && o.photoMediaId ? v.id('photoMediaId') : undefined,
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateGrowth(input: unknown, birthDate?: string): Result<GrowthMeasurement> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<GrowthMeasurement>({
    id: v.id(),
    date: v.date('date', { required: true, label: 'Tanggal pengukuran', notFuture: true }) ?? '',
    weightKg: v.num('weightKg', { min: 0.3, max: 60, label: 'Berat badan (kg)' }),
    lengthCm: v.num('lengthCm', { min: 25, max: 150, label: 'Panjang/tinggi (cm)' }),
    lengthMethod: v.oneOf('lengthMethod', ['recumbent', 'standing'] as const, 'Cara ukur', 'recumbent'),
    headCm: v.num('headCm', { min: 20, max: 60, label: 'Lingkar kepala (cm)' }),
    muacCm: v.num('muacCm', { min: 5, max: 35, label: 'LILA (cm)' }),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  if (
    value.weightKg === undefined &&
    value.lengthCm === undefined &&
    value.headCm === undefined &&
    value.muacCm === undefined &&
    !v.errors.weightKg && !v.errors.lengthCm && !v.errors.headCm && !v.errors.muacCm
  ) {
    v.fail('weightKg', 'Isi minimal satu pengukuran');
  }
  if (birthDate && value.date && value.date < birthDate) {
    v.fail('date', 'Tanggal pengukuran sebelum tanggal lahir');
  }
  return v.result(value);
}

export function validateMeal(input: unknown): Result<MealEntry> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<MealEntry>({
    id: v.id(),
    date: v.date('date', { required: true, label: 'Tanggal' }) ?? '',
    time: v.time('time', 'Waktu makan'),
    mealType: v.str('mealType', { required: true, label: 'Waktu makan' }) ?? '',
    menu: v.str('menu', { required: true, label: 'Menu' }) ?? '',
    ingredients: validateIngredients(v, 'ingredients'),
    portion: v.str('portion', { label: 'Takaran' }),
    texture: v.str('texture', { label: 'Tekstur' }),
    response: v.str('response', { label: 'Respons anak' }),
    amountEaten: v.str('amountEaten', { label: 'Jumlah dihabiskan' }),
    reaction: v.str('reaction', { max: TEXT_MAX, label: 'Reaksi/alergi' }),
    recipeId: typeof o.recipeId === 'string' && o.recipeId ? v.id('recipeId') : undefined,
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateRecipe(input: unknown): Result<Recipe> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<Recipe>({
    id: v.id(),
    name: v.str('name', { required: true, label: 'Nama resep' }) ?? '',
    ingredients: validateIngredients(v, 'ingredients'),
    steps: v.str('steps', { max: TEXT_MAX * 2, label: 'Cara memasak' }) ?? '',
    storage: v.str('storage', { max: TEXT_MAX, label: 'Penyimpanan' }),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateHealth(input: unknown): Result<HealthEntry> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<HealthEntry>({
    id: v.id(),
    date: v.date('date', { required: true, label: 'Tanggal' }) ?? '',
    time: v.time('time', 'Jam'),
    symptoms: v.str('symptoms', { required: true, max: TEXT_MAX, label: 'Keluhan/gejala' }) ?? '',
    temperatureC: v.num('temperatureC', { min: 30, max: 45, label: 'Suhu tubuh (°C)' }),
    medications: validateMedications(v, 'medications'),
    consultation: v.str('consultation', { max: TEXT_MAX, label: 'Hasil konsultasi' }),
    provider: v.str('provider', { label: 'Dokter/fasilitas' }),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateVaccine(input: unknown): Result<VaccineRecord> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<VaccineRecord>({
    id: v.id(),
    name: v.str('name', { required: true, label: 'Nama vaksin' }) ?? '',
    dose: v.str('dose', { label: 'Dosis' }),
    status: v.oneOf('status', VAX_STATUSES, 'Status', 'belum'),
    scheduledDate: v.date('scheduledDate', { label: 'Tanggal jadwal' }),
    givenDate: v.date('givenDate', { label: 'Tanggal pemberian', notFuture: true }),
    place: v.str('place', { label: 'Tempat' }),
    provider: v.str('provider', { label: 'Tenaga kesehatan' }),
    reaction: v.str('reaction', { max: TEXT_MAX, label: 'Reaksi' }),
    nextDoseDate: v.date('nextDoseDate', { label: 'Jadwal dosis berikutnya' }),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  if (value.status === 'sudah' && !value.givenDate) v.fail('givenDate', 'Isi tanggal pemberian');
  if (value.status === 'terjadwal' && !value.scheduledDate) v.fail('scheduledDate', 'Isi tanggal jadwal');
  return v.result(value);
}

export function validateMilestone(input: unknown): Result<Milestone> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<Milestone>({
    id: v.id(),
    category: v.oneOf('category', MS_CATS, 'Kategori'),
    title: v.str('title', { required: true, label: 'Nama aktivitas' }) ?? '',
    achievedDate: v.date('achievedDate', { label: 'Tanggal tercapai', notFuture: true }),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateDocumentation(input: unknown): Result<DocumentationItem> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const value = compact<DocumentationItem>({
    id: v.id(),
    date: v.date('date', { required: true, label: 'Tanggal' }) ?? '',
    category: v.str('category', { required: true, label: 'Kategori' }) ?? '',
    description: v.str('description', { max: TEXT_MAX, label: 'Deskripsi' }),
    mediaId: v.id('mediaId'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function validateMediaMeta(input: unknown): Result<MediaMeta> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const kind = v.oneOf('kind', ['image', 'video'] as const, 'Jenis media');
  const mime = v.str('mime', { required: true, max: 100, label: 'MIME' }) ?? '';
  if (mime && !/^(image|video)\/[a-z0-9.+-]+$/i.test(mime)) v.fail('mime', 'MIME tidak didukung');
  const value: MediaMeta = {
    id: v.id(),
    kind,
    mime,
    name: (v.str('name', { max: 255, label: 'Nama file' }) ?? 'media').replace(/[\\/]/g, '_'),
    size: v.num('size', { min: 0, max: 4 * 1024 ** 3, required: true, label: 'Ukuran' }) ?? 0,
    createdAt: v.stamp('createdAt'),
  };
  return v.result(value);
}

const MAX_SLEEP_MS = 24 * 60 * 60 * 1000;
/** Toleransi jam perangkat yang sedikit maju (mis. selisih sinkronisasi). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

function isoTimestamp(v: V, k: string, label: string, required: boolean): string | undefined {
  const raw = v.src[k];
  if (raw === undefined || raw === null || raw === '') {
    if (required) v.fail(k, `${label} wajib diisi`);
    return undefined;
  }
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) || Number.isNaN(Date.parse(raw))) {
    v.fail(k, `${label} tidak valid`);
    return undefined;
  }
  return new Date(raw).toISOString();
}

/**
 * Validasi sesi tidur. `now` dapat diberikan untuk pengujian.
 * Aturan: mulai wajib; bangun (bila ada) harus setelah mulai; tidak di masa depan; durasi ≤ 24 jam.
 */
export function validateSleep(input: unknown, now: number = Date.now()): Result<SleepSession> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const startAt = isoTimestamp(v, 'startAt', 'Waktu mulai tidur', true);
  const endAt = isoTimestamp(v, 'endAt', 'Waktu bangun', false);
  const s = startAt ? Date.parse(startAt) : NaN;
  const e = endAt ? Date.parse(endAt) : NaN;
  if (startAt && s > now + FUTURE_TOLERANCE_MS) v.fail('startAt', 'Waktu mulai tidur tidak boleh di masa depan');
  if (endAt && e > now + FUTURE_TOLERANCE_MS) v.fail('endAt', 'Waktu bangun tidak boleh di masa depan');
  if (startAt && endAt) {
    if (e <= s) v.fail('endAt', 'Waktu bangun harus setelah waktu mulai tidur');
    else if (e - s > MAX_SLEEP_MS) v.fail('endAt', 'Satu sesi tidur maksimal 24 jam. Periksa kembali tanggalnya.');
  }
  const value = compact<SleepSession>({
    id: v.id(),
    startAt: startAt ?? '',
    endAt,
    type: v.oneOf<SleepType>('type', ['siang', 'malam'], 'Jenis tidur'),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

const STOOL_COLOR_VALUES = STOOL_COLORS.map((c) => c.value) as StoolColor[];
const STOOL_TEXTURE_VALUES = STOOL_TEXTURES.map((c) => c.value) as StoolTexture[];
const STOOL_VOLUME_VALUES = STOOL_VOLUMES.map((c) => c.value) as StoolVolume[];

function bool(v: V, k: string, label: string): boolean {
  const raw = v.src[k];
  if (raw === undefined || raw === null) return false;
  if (typeof raw !== 'boolean') {
    v.fail(k, `${label} tidak valid`);
    return false;
  }
  return raw;
}

export function validateStool(input: unknown): Result<StoolRecord> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const color = v.oneOf<StoolColor>('color', STOOL_COLOR_VALUES, 'Warna');
  const texture = v.oneOf<StoolTexture>('texture', STOOL_TEXTURE_VALUES, 'Tekstur');
  const rawVolume = v.src.volume;
  const volume =
    rawVolume === undefined || rawVolume === null || rawVolume === '' ? undefined : v.oneOf<StoolVolume>('volume', STOOL_VOLUME_VALUES, 'Volume');
  const value = compact<StoolRecord>({
    id: v.id(),
    date: v.date('date', { required: true, label: 'Tanggal', notFuture: true }) ?? '',
    time: v.time('time', 'Jam'),
    color,
    colorNote: color === 'lainnya' ? v.str('colorNote', { label: 'Keterangan warna' }) : undefined,
    texture,
    textureNote: texture === 'lainnya' ? v.str('textureNote', { label: 'Keterangan tekstur' }) : undefined,
    volume,
    hasMucus: bool(v, 'hasMucus', 'Lendir'),
    hasBlood: bool(v, 'hasBlood', 'Darah'),
    unusualOdor: bool(v, 'unusualOdor', 'Bau tidak biasa'),
    straining: bool(v, 'straining', 'Mengejan'),
    difficulty: bool(v, 'difficulty', 'Kesulitan BAB'),
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    mediaIds: v.idList('mediaIds'),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

const URINE_VALUES = URINE_LEVELS.map((u) => u.value) as UrineLevel[];

/**
 * Validasi pergantian popok. Timestamp wajib (tanggal + jam lengkap) dan tidak di masa depan
 * (toleransi kecil untuk jam perangkat yang sedikit maju, sama seperti modul tidur).
 * Tingkat pipis wajib dipilih — tidak ada nilai bawaan.
 */
export function validateDiaper(input: unknown, now: number = Date.now()): Result<DiaperChange> {
  const o = asObj(input);
  if (!o) return notObject();
  const v = new V(o);
  const changedAt = isoTimestamp(v, 'changedAt', 'Waktu pergantian', true);
  if (changedAt && Date.parse(changedAt) > now + FUTURE_TOLERANCE_MS) v.fail('changedAt', 'Waktu pergantian tidak boleh di masa depan');
  const raw = v.src.urine;
  if (raw === undefined || raw === null || raw === '') v.fail('urine', 'Pilih tingkat pipis');
  const urine = raw === undefined || raw === null || raw === '' ? URINE_VALUES[0] : v.oneOf<UrineLevel>('urine', URINE_VALUES, 'Tingkat pipis');
  const value = compact<DiaperChange>({
    id: v.id(),
    changedAt: changedAt ?? '',
    urine,
    notes: v.str('notes', { max: TEXT_MAX, label: 'Catatan' }),
    createdAt: v.stamp('createdAt'),
    updatedAt: v.stamp('updatedAt'),
  });
  return v.result(value);
}

export function firstError(errors: Errors): string {
  return Object.values(errors)[0] ?? 'Data tidak valid';
}
