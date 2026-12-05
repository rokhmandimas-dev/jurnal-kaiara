import type { FoodCategory, MilestoneCategory, VaccineStatus } from '../types';

export const FOOD_CATEGORIES: { value: FoodCategory; label: string; color: string }[] = [
  { value: 'karbohidrat', label: 'Karbohidrat', color: 'bg-beige-100 text-beige-600' },
  { value: 'protein_hewani', label: 'Protein hewani', color: 'bg-rose-100 text-rose-600' },
  { value: 'protein_nabati', label: 'Protein nabati', color: 'bg-sage-100 text-sage-700' },
  { value: 'sayuran', label: 'Sayuran', color: 'bg-sage-200 text-sage-700' },
  { value: 'buah', label: 'Buah', color: 'bg-rose-50 text-rose-500' },
  { value: 'lemak_tambahan', label: 'Lemak tambahan', color: 'bg-beige-200 text-beige-600' },
  { value: 'lainnya', label: 'Bahan lainnya', color: 'bg-line text-muted' },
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
  { value: 'belum', label: 'Belum diberikan', color: 'bg-line text-muted' },
  { value: 'terjadwal', label: 'Terjadwal', color: 'bg-beige-100 text-beige-600' },
  { value: 'sudah', label: 'Sudah diberikan', color: 'bg-sage-100 text-sage-700' },
  { value: 'terlewat', label: 'Terlewat', color: 'bg-rose-100 text-rose-600' },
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
