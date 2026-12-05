/** Tanggal dalam format ISO "yyyy-MM-dd" */
export type ISODate = string;
/** Waktu dalam format "HH:mm" */
export type TimeHM = string;
/** Tanggal-waktu ISO lengkap */
export type ISODateTime = string;

export type Sex = 'female' | 'male';

export interface ChildProfile {
  id: 'main';
  fullName: string;
  nickname?: string;
  sex: Sex;
  birthDate: ISODate;
  birthTime?: TimeHM;
  birthWeightKg?: number;
  birthLengthCm?: number;
  birthHeadCm?: number;
  bloodType?: string;
  photoMediaId?: string;
  notes?: string;
  updatedAt: ISODateTime;
}

export type LengthMethod = 'recumbent' | 'standing';

export interface GrowthMeasurement {
  id: string;
  date: ISODate;
  weightKg?: number;
  lengthCm?: number;
  /** Panjang badan (berbaring) atau tinggi badan (berdiri) */
  lengthMethod: LengthMethod;
  headCm?: number;
  muacCm?: number;
  notes?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type FoodCategory =
  | 'karbohidrat'
  | 'protein_hewani'
  | 'protein_nabati'
  | 'sayuran'
  | 'buah'
  | 'lemak_tambahan'
  | 'lainnya';

export interface Ingredient {
  name: string;
  category: FoodCategory;
  amount?: string;
}

export interface MealEntry {
  id: string;
  date: ISODate;
  time?: TimeHM;
  mealType: string;
  menu: string;
  ingredients: Ingredient[];
  portion?: string;
  texture?: string;
  response?: string;
  amountEaten?: string;
  reaction?: string;
  recipeId?: string;
  notes?: string;
  mediaIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Recipe {
  id: string;
  name: string;
  ingredients: Ingredient[];
  steps: string;
  storage?: string;
  notes?: string;
  mediaIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Medication {
  name: string;
  dose?: string;
  time?: TimeHM;
}

export interface HealthEntry {
  id: string;
  date: ISODate;
  time?: TimeHM;
  symptoms: string;
  temperatureC?: number;
  medications: Medication[];
  consultation?: string;
  provider?: string;
  notes?: string;
  mediaIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type VaccineStatus = 'belum' | 'terjadwal' | 'sudah' | 'terlewat';

export interface VaccineRecord {
  id: string;
  name: string;
  dose?: string;
  status: VaccineStatus;
  scheduledDate?: ISODate;
  givenDate?: ISODate;
  place?: string;
  provider?: string;
  reaction?: string;
  nextDoseDate?: ISODate;
  notes?: string;
  mediaIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type MilestoneCategory =
  | 'motorik_kasar'
  | 'motorik_halus'
  | 'bahasa'
  | 'kognitif'
  | 'sosial_emosional'
  | 'kemandirian';

export interface Milestone {
  id: string;
  category: MilestoneCategory;
  title: string;
  achievedDate?: ISODate;
  notes?: string;
  mediaIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface DocumentationItem {
  id: string;
  date: ISODate;
  category: string;
  description?: string;
  mediaId: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type MediaKind = 'image' | 'video';

export interface MediaMeta {
  id: string;
  kind: MediaKind;
  mime: string;
  name: string;
  size: number;
  createdAt: ISODateTime;
}

export interface MediaRecord extends MediaMeta {
  blob: Blob;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}
