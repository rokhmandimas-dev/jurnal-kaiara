import type { FoodCategory, MilestoneCategory, VaccineStatus } from '../types';

export const FOOD_CATEGORIES: { value: FoodCategory; label: string; color: string }[] = [
  { value: 'karbohidrat', label: 'Karbohidrat', color: 'bg-gold-100 text-gold-700' },
  { value: 'protein_hewani', label: 'Protein hewani', color: 'bg-clay-100 text-clay-700' },
  { value: 'protein_nabati', label: 'Protein nabati', color: 'bg-forest-50 text-forest-500' },
  { value: 'sayuran', label: 'Sayuran', color: 'bg-forest-100 text-forest-600' },
  { value: 'buah', label: 'Buah', color: 'bg-clay-50 text-clay-600' },
  { value: 'lemak_tambahan', label: 'Lemak tambahan', color: 'bg-sand-200 text-sand-700' },
  { value: 'lainnya', label: 'Bahan lainnya', color: 'bg-sand-100 text-sand-700' },
];

export const foodCategoryLabel = (c: FoodCategory) =>
  FOOD_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export const MEAL_TYPES = ['Makan pagi', 'Selingan pagi', 'Makan siang', 'Selingan sore', 'Makan malam', 'Lainnya'];
export const TEXTURES = ['Saring/halus (puree)', 'Lumat', 'Cincang halus', 'Cincang kasar', 'Finger food', 'Makanan keluarga', 'Lainnya'];
export const RESPONSES = ['Sangat suka', 'Suka', 'Biasa saja', 'Kurang suka', 'Menolak'];
export const AMOUNT_EATEN = ['Habis', 'Sebagian besar', 'Setengah', 'Sedikit', 'Tidak dimakan'];

export const MILESTONE_CATEGORIES: { value: MilestoneCategory; label: string }[] = [
  { value: 'motorik_kasar', label: 'Motorik kasar' },
  { value: 'motorik_halus', label: 'Motorik halus' },
  { value: 'bahasa', label: 'Bahasa & komunikasi' },
  { value: 'kognitif', label: 'Kognitif' },
  { value: 'sosial_emosional', label: 'Sosial & emosional' },
  { value: 'kemandirian', label: 'Kemandirian' },
];

export const milestoneCategoryLabel = (c: MilestoneCategory) =>
  MILESTONE_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export const VACCINE_STATUSES: { value: VaccineStatus; label: string; color: string }[] = [
  { value: 'belum', label: 'Belum diberikan', color: 'bg-tile-strong text-sand-700' },
  { value: 'terjadwal', label: 'Terjadwal', color: 'bg-gold-100 text-gold-700' },
  { value: 'sudah', label: 'Sudah diberikan', color: 'bg-forest-50 text-forest-500' },
  { value: 'terlewat', label: 'Terlewat', color: 'bg-danger-soft text-on-danger-soft' },
];

/** Hanya saran nama untuk mempercepat pengetikan — BUKAN jadwal. */
export const VACCINE_NAME_SUGGESTIONS = [
  'Hepatitis B', 'BCG', 'Polio tetes (OPV)', 'Polio suntik (IPV)', 'DPT-HB-Hib', 'DTaP', 'Hib',
  'PCV (Pneumokokus)', 'Rotavirus', 'Influenza', 'Campak-Rubela (MR)', 'MMR', 'Japanese Encephalitis (JE)',
  'Varisela', 'Hepatitis A', 'Tifoid', 'HPV', 'Dengue',
];

export const DOC_CATEGORIES = ['Keseharian', 'Momen spesial', 'Keluarga', 'Bermain', 'Makan', 'Tidur', 'Jalan-jalan', 'Lainnya'];

export const BLOOD_TYPES = ['A', 'B', 'AB', 'O', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'];

export const TEXT_MAX = 2000;
export const SHORT_MAX = 200;

/* ───────────── Jurnal BAB ───────────── */

/** `concern`: warna yang perlu dikonsultasikan ke tenaga kesehatan (bukan diagnosis). */
export const STOOL_COLORS = [
  { value: 'kuning', label: 'Kuning', swatch: '#e7b923', concern: false },
  { value: 'cokelat', label: 'Cokelat', swatch: '#8a5a2b', concern: false },
  { value: 'hijau', label: 'Hijau', swatch: '#6f8f2f', concern: false },
  { value: 'oranye', label: 'Oranye', swatch: '#e08a2c', concern: false },
  { value: 'merah', label: 'Merah', swatch: '#b3202c', concern: true },
  { value: 'hitam', label: 'Hitam', swatch: '#1f1a17', concern: true },
  { value: 'putih_pucat', label: 'Putih / abu-abu pucat', swatch: '#e4e1da', concern: true },
  { value: 'lainnya', label: 'Warna lainnya', swatch: 'conic-gradient(#e7b923, #6f8f2f, #8a5a2b, #e08a2c, #e7b923)', concern: false },
] as const;

export const STOOL_TEXTURES = [
  { value: 'cair', label: 'Cair' },
  { value: 'lembek', label: 'Lembek' },
  { value: 'pasta', label: 'Seperti pasta' },
  { value: 'lunak_berbentuk', label: 'Lunak & berbentuk' },
  { value: 'padat', label: 'Padat' },
  { value: 'keras', label: 'Keras / bergumpal' },
  { value: 'lainnya', label: 'Lainnya' },
] as const;

export const STOOL_VOLUMES = [
  { value: 'sedikit', label: 'Sedikit' },
  { value: 'sedang', label: 'Sedang' },
  { value: 'banyak', label: 'Banyak' },
] as const;

export const URINE_LEVELS = [
  { value: 'tidak_ada', label: 'Tidak ada' },
  { value: 'sedikit', label: 'Sedikit' },
  { value: 'sedang', label: 'Sedang' },
  { value: 'banyak', label: 'Banyak' },
] as const;
export const urineLabel = (v: string) => URINE_LEVELS.find((u) => u.value === v)?.label ?? v;

export const stoolColorInfo = (v: string) => STOOL_COLORS.find((c) => c.value === v) ?? STOOL_COLORS[STOOL_COLORS.length - 1];
export const stoolTextureLabel = (v: string) => STOOL_TEXTURES.find((c) => c.value === v)?.label ?? v;
export const stoolVolumeLabel = (v: string | undefined) => STOOL_VOLUMES.find((c) => c.value === v)?.label;
