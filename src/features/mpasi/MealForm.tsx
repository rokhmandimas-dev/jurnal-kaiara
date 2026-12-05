import { useLiveQuery } from 'dexie-react-hooks';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { ChipSelect, SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateMeal } from '../../lib/validation';
import { AMOUNT_EATEN, MEAL_TYPES, RESPONSES, TEXTURES } from '../../lib/constants';
import type { Ingredient, MealEntry, Recipe } from '../../types';
import { IngredientsEditor, cleanIngredients } from './IngredientsEditor';
import { ingredientSuggestions } from './logic';

export function MealForm({
  item,
  date,
  fromRecipe,
  onClose,
}: {
  item: MealEntry | null;
  date: string;
  fromRecipe?: Recipe;
  onClose: () => void;
}) {
  const toast = useToast();
  const suggestions = useLiveQuery(async () => ingredientSuggestions(await db.meals.toArray(), await db.recipes.toArray()), []) ?? [];
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), []) ?? [];
  const { values: v, set, setValues, errors, saving, submit } = useForm({
    date: item?.date ?? date,
    time: item?.time ?? '',
    mealType: item?.mealType ?? MEAL_TYPES[0],
    menu: item?.menu ?? fromRecipe?.name ?? '',
    ingredients: (item?.ingredients ?? fromRecipe?.ingredients ?? []) as Ingredient[],
    portion: item?.portion ?? '',
    texture: item?.texture ?? '',
    response: item?.response ?? '',
    amountEaten: item?.amountEaten ?? '',
    reaction: item?.reaction ?? '',
    recipeId: item?.recipeId ?? fromRecipe?.id ?? '',
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.meals,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          date: v.date,
          time: v.time,
          mealType: v.mealType,
          menu: v.menu,
          ingredients: cleanIngredients(v.ingredients),
          portion: v.portion,
          texture: v.texture,
          response: v.response,
          amountEaten: v.amountEaten,
          reaction: v.reaction,
          recipeId: v.recipeId || undefined,
          notes: v.notes,
        },
        validateMeal,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Catatan MPASI tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit catatan makan' : 'Catat makan'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Batal
          </Button>
          <Button className="flex-1" onClick={onSave} disabled={saving}>
            {saving ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Tanggal" type="date" required value={v.date} onChange={set('date')} error={errors.date} />
          <TextField label="Jam" type="time" value={v.time} onChange={set('time')} error={errors.time} />
        </div>
        <SelectField label="Waktu makan" value={v.mealType} onChange={set('mealType')} options={MEAL_TYPES} />
        <TextField label="Menu / jenis makanan" required value={v.menu} onChange={set('menu')} error={errors.menu} placeholder="mis. Bubur nasi ati ayam" />
        {recipes.length > 0 && (
          <SelectField
            label="Dari resep (opsional)"
            value={v.recipeId}
            placeholder="Tidak memakai resep"
            options={recipes.map((r) => ({ value: r.id, label: r.name }))}
            onChange={(id) => {
              const r = recipes.find((x) => x.id === id);
              setValues((s) => ({
                ...s,
                recipeId: id,
                menu: s.menu || r?.name || '',
                ingredients: s.ingredients.length ? s.ingredients : (r?.ingredients ?? []),
              }));
            }}
          />
        )}
        <IngredientsEditor value={v.ingredients} onChange={set('ingredients')} suggestions={suggestions} error={errors.ingredients} />
        <TextField label="Berat / takaran porsi" value={v.portion} onChange={set('portion')} placeholder="mis. 100 g / 5 sdm" />
        <SelectField label="Tekstur" value={v.texture} onChange={set('texture')} options={TEXTURES} placeholder="Pilih tekstur" />
        <ChipSelect label="Respons anak" value={v.response} onChange={set('response')} options={RESPONSES} />
        <ChipSelect label="Jumlah yang dihabiskan" value={v.amountEaten} onChange={set('amountEaten')} options={AMOUNT_EATEN} />
        <TextAreaField
          label="Reaksi / alergi yang teramati"
          value={v.reaction}
          onChange={set('reaction')}
          rows={2}
          placeholder="Kosongkan bila tidak ada. mis. ruam di pipi 2 jam setelah makan"
        />
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} rows={2} />
        <MediaPicker label="Foto makanan" state={v.media} onChange={set('media')} />
      </div>
    </Modal>
  );
}
