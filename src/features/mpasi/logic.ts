import type { FoodCategory, MealEntry, Recipe } from '../../types';

export interface IngredientHistory {
  name: string;
  category: FoodCategory;
  firstDate: string;
  lastDate: string;
  count: number;
  reactionDates: string[];
}

/** Riwayat bahan dari catatan makan (murni dari data pengguna). */
export function ingredientHistory(meals: MealEntry[]): IngredientHistory[] {
  const map = new Map<string, IngredientHistory>();
  const sorted = [...meals].sort((a, b) => a.date.localeCompare(b.date));
  for (const m of sorted) {
    const seen = new Set<string>();
    for (const ing of m.ingredients) {
      const key = ing.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const h = map.get(key);
      if (!h) {
        map.set(key, { name: ing.name.trim(), category: ing.category, firstDate: m.date, lastDate: m.date, count: 1, reactionDates: m.reaction ? [m.date] : [] });
      } else {
        h.lastDate = m.date;
        h.count++;
        if (m.reaction) h.reactionDates.push(m.date);
      }
    }
  }
  return [...map.values()];
}

export function ingredientSuggestions(meals: MealEntry[], recipes: Recipe[]): { name: string; category: FoodCategory }[] {
  const map = new Map<string, { name: string; category: FoodCategory }>();
  for (const src of [...recipes.map((r) => r.ingredients), ...meals.map((m) => m.ingredients)])
    for (const i of src) {
      const k = i.name.trim().toLowerCase();
      if (k && !map.has(k)) map.set(k, { name: i.name.trim(), category: i.category });
    }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}
