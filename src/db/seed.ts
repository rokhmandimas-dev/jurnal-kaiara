import type { ChildProfile } from '../types';

/**
 * Profil awal sesuai data yang diberikan orang tua.
 * Data lain (panjang lahir, lingkar kepala, golongan darah, dll.) sengaja
 * dikosongkan karena belum diberikan — tidak diisi dengan asumsi.
 */
export const INITIAL_PROFILE: Omit<ChildProfile, 'updatedAt'> = {
  id: 'main',
  fullName: 'KAIARA AGSAINALA HUMAIRA',
  sex: 'female',
  birthDate: '2026-06-03',
  birthTime: '06:27',
  birthWeightKg: 2.9,
};
