import { useLiveQuery } from 'dexie-react-hooks';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { MediaPicker, initialMediaState, toMediaChanges, type MediaPickerState } from '../../components/media/MediaPicker';
import { useToast } from '../../components/ui/Toast';
import { useForm } from '../../hooks/useForm';
import { saveRecord } from '../../db/repo';
import { db } from '../../db';
import { validateRecipe } from '../../lib/validation';
import type { Ingredient, Recipe } from '../../types';
import { IngredientsEditor, cleanIngredients } from './IngredientsEditor';
import { ingredientSuggestions } from './logic';

export function RecipeForm({ item, onClose }: { item: Recipe | null; onClose: () => void }) {
  const toast = useToast();
  const suggestions = useLiveQuery(async () => ingredientSuggestions(await db.meals.toArray(), await db.recipes.toArray()), []) ?? [];
  const { values: v, set, errors, saving, submit } = useForm({
    name: item?.name ?? '',
    ingredients: (item?.ingredients ?? []) as Ingredient[],
    steps: item?.steps ?? '',
    storage: item?.storage ?? '',
    notes: item?.notes ?? '',
    media: initialMediaState(item?.mediaIds) as MediaPickerState,
  });

  async function onSave() {
    const err = await submit(async () => {
      await saveRecord(
        db.recipes,
        {
          id: item?.id,
          createdAt: item?.createdAt,
          mediaIds: item?.mediaIds ?? [],
          name: v.name,
          ingredients: cleanIngredients(v.ingredients),
          steps: v.steps,
          storage: v.storage,
          notes: v.notes,
        },
        validateRecipe,
        toMediaChanges(v.media),
      );
    });
    if (err) toast(err, 'error');
    else {
      toast('Resep tersimpan');
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit resep' : 'Resep baru'}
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
        <TextField label="Nama resep" required value={v.name} onChange={set('name')} error={errors.name} />
        <IngredientsEditor value={v.ingredients} onChange={set('ingredients')} suggestions={suggestions} error={errors.ingredients} />
        <TextAreaField label="Cara memasak" value={v.steps} onChange={set('steps')} rows={5} maxLength={4000} error={errors.steps} />
        <TextAreaField label="Informasi penyimpanan" value={v.storage} onChange={set('storage')} rows={2} placeholder="Catatan Anda tentang penyimpanan" />
        <TextAreaField label="Catatan" value={v.notes} onChange={set('notes')} rows={2} />
        <MediaPicker label="Foto" state={v.media} onChange={set('media')} />
      </div>
    </Modal>
  );
}
