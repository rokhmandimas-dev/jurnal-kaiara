import { Plus, X } from 'lucide-react';
import { useId } from 'react';
import { FOOD_CATEGORIES } from '../../lib/constants';
import type { FoodCategory, Ingredient } from '../../types';

export function IngredientsEditor({
  value,
  onChange,
  suggestions = [],
  error,
  amountPlaceholder = 'Takaran (mis. 30 g)',
}: {
  value: Ingredient[];
  onChange: (v: Ingredient[]) => void;
  suggestions?: { name: string; category: FoodCategory }[];
  error?: string;
  amountPlaceholder?: string;
}) {
  const listId = useId();
  const update = (i: number, patch: Partial<Ingredient>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <fieldset>
      <legend className="label">Bahan makanan</legend>
      <div className="space-y-2">
        {value.map((ing, i) => (
          <div key={i} className="rounded-2xl border border-cream-200 bg-tile p-2.5">
            <div className="flex gap-2">
              <input
                className="input flex-1"
                aria-label={`Nama bahan ${i + 1}`}
                placeholder="Nama bahan"
                list={listId}
                value={ing.name}
                maxLength={200}
                onChange={(e) => {
                  const name = e.target.value;
                  const known = suggestions.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
                  update(i, known ? { name, category: known.category } : { name });
                }}
              />
              <button type="button" aria-label="Hapus bahan" className="rounded-lg px-2 text-muted hover:bg-sand-100" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <X size={18} />
              </button>
            </div>
            {/* Bertumpuk di ponsel agar teks 16px tidak terpotong; dua kolom mulai layar sm. */}
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                className="input py-2 text-sm"
                aria-label={`Kategori bahan ${i + 1}`}
                value={ing.category}
                onChange={(e) => update(i, { category: e.target.value as FoodCategory })}
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                className="input py-2 text-sm"
                aria-label={`Takaran bahan ${i + 1}`}
                placeholder={amountPlaceholder}
                value={ing.amount ?? ''}
                maxLength={200}
                onChange={(e) => update(i, { amount: e.target.value })}
              />
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onChange([...value, { name: '', category: 'karbohidrat', amount: '' }])}
          className="flex w-full items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-sand-300 py-2 text-sm font-semibold text-muted transition-colors hover:border-gold-400 hover:bg-gold-50 hover:text-ink"
        >
          <Plus size={16} /> Tambah bahan
        </button>
      </div>
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s.name} value={s.name} />
        ))}
      </datalist>
      {error && <p className="mt-1 text-xs font-semibold text-clay-600">{error}</p>}
    </fieldset>
  );
}

export function cleanIngredients(list: Ingredient[]): Ingredient[] {
  return list
    .map((i) => ({ ...i, name: i.name.trim(), amount: i.amount?.trim() || undefined }))
    .filter((i) => i.name);
}
