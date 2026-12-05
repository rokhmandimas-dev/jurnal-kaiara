import { useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { AlertTriangle, BookOpen, ChevronLeft, ChevronRight, Clock, Pencil, Plus, Soup, Trash2, UtensilsCrossed } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Segmented } from '../../components/ui/Segmented';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { useToast } from '../../components/ui/Toast';
import { MediaStrip } from '../../components/media/MediaGallery';
import { db } from '../../db';
import { deleteRecord } from '../../db/repo';
import { formatDate, formatDateLong, toISODate, todayISO } from '../../lib/dates';
import { FOOD_CATEGORIES, foodCategoryLabel } from '../../lib/constants';
import type { MealEntry, Recipe } from '../../types';
import { MealForm } from './MealForm';
import { RecipeForm } from './RecipeForm';
import { ingredientHistory } from './logic';

type Tab = 'kalender' | 'bahan' | 'resep';
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export default function MpasiPage() {
  const meals = useLiveQuery(() => db.meals.toArray(), []);
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), []);
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('kalender');
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(todayISO());
  const [mealForm, setMealForm] = useState<{ item: MealEntry | null; recipe?: Recipe } | null>(null);
  const [recipeForm, setRecipeForm] = useState<Recipe | null | 'new'>(null);
  const [del, setDel] = useState<{ kind: 'meal'; item: MealEntry } | { kind: 'recipe'; item: Recipe } | null>(null);

  const byDate = useMemo(() => {
    const m = new Map<string, MealEntry[]>();
    for (const x of meals ?? []) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    for (const list of m.values()) list.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
    return m;
  }, [meals]);

  if (!meals || !recipes) return <Spinner />;

  return (
    <>
      <PageHeader
        title="MPASI"
        subtitle={`${meals.length} catatan makan · ${recipes.length} resep`}
        action={
          tab === 'resep' ? (
            <Button size="sm" icon={<Plus size={16} />} onClick={() => setRecipeForm('new')}>
              Resep
            </Button>
          ) : (
            <Button size="sm" icon={<Plus size={16} />} onClick={() => setMealForm({ item: null })}>
              Catat
            </Button>
          )
        }
      />
      <div className="space-y-4">
        <Segmented<Tab>
          ariaLabel="Tampilan MPASI"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'kalender', label: 'Kalender' },
            { value: 'bahan', label: 'Riwayat bahan' },
            { value: 'resep', label: 'Resep' },
          ]}
        />
        {tab === 'kalender' && (
          <>
            <Calendar month={month} setMonth={setMonth} selected={selected} onSelect={setSelected} byDate={byDate} />
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">{formatDateLong(selected)}</h2>
                <Button variant="soft" size="sm" icon={<Plus size={16} />} onClick={() => setMealForm({ item: null })}>
                  Tambah
                </Button>
              </div>
              {(byDate.get(selected) ?? []).length === 0 ? (
                <Card>
                  <EmptyState compact icon={<Soup />} title="Belum ada catatan makan" description="Catat menu, bahan, tekstur, dan respons anak." />
                </Card>
              ) : (
                <ul className="space-y-3">
                  {byDate.get(selected)!.map((m) => (
                    <MealCard key={m.id} meal={m} onEdit={() => setMealForm({ item: m })} onDelete={() => setDel({ kind: 'meal', item: m })} />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        {tab === 'bahan' && <IngredientView meals={meals} />}
        {tab === 'resep' && (
          <RecipeList
            recipes={recipes}
            onAdd={() => setRecipeForm('new')}
            onEdit={(r) => setRecipeForm(r)}
            onDelete={(r) => setDel({ kind: 'recipe', item: r })}
            onUse={(r) => setMealForm({ item: null, recipe: r })}
          />
        )}
        <Disclaimer>
          Modul ini hanya untuk mencatat. Aplikasi tidak memberikan rekomendasi menu, takaran, atau nutrisi. Ikuti arahan dokter
          anak, bidan, atau ahli gizi untuk panduan MPASI.
        </Disclaimer>
      </div>

      {mealForm && (
        <MealForm
          item={mealForm.item}
          date={mealForm.item?.date ?? (tab === 'kalender' ? selected : todayISO())}
          fromRecipe={mealForm.recipe}
          onClose={() => setMealForm(null)}
        />
      )}
      {recipeForm && <RecipeForm item={recipeForm === 'new' ? null : recipeForm} onClose={() => setRecipeForm(null)} />}
      <ConfirmDialog
        open={!!del}
        title={del?.kind === 'recipe' ? 'Hapus resep?' : 'Hapus catatan makan?'}
        message={
          del?.kind === 'recipe'
            ? `Resep "${del.item.name}" beserta fotonya akan dihapus. Catatan makan yang memakai resep ini tetap tersimpan.`
            : 'Catatan makan beserta fotonya akan dihapus permanen.'
        }
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          if (del.kind === 'recipe') {
            await deleteRecord(db.recipes, del.item.id);
            await db.meals.where('recipeId').equals(del.item.id).modify((m) => {
              delete m.recipeId;
            });
          } else await deleteRecord(db.meals, del.item.id);
          setDel(null);
          toast('Data dihapus');
        }}
      />
    </>
  );
}

function Calendar({
  month,
  setMonth,
  selected,
  onSelect,
  byDate,
}: {
  month: Date;
  setMonth: (d: Date) => void;
  selected: string;
  onSelect: (d: string) => void;
  byDate: Map<string, MealEntry[]>;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const today = todayISO();
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <IconButton label="Bulan sebelumnya" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft size={20} />
        </IconButton>
        <h2 className="font-display text-lg font-semibold capitalize">{format(month, 'MMMM yyyy', { locale: localeId })}</h2>
        <IconButton label="Bulan berikutnya" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight size={20} />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((d) => {
          const iso = toISODate(d);
          const list = byDate.get(iso);
          const inMonth = isSameMonth(d, month);
          const isSel = iso === selected;
          const hasReaction = list?.some((m) => m.reaction);
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              aria-pressed={isSel}
              aria-label={`${formatDate(iso, 'd MMMM yyyy')}${list ? `, ${list.length} catatan` : ''}`}
              className={`flex aspect-square flex-col items-center justify-center rounded-2xl text-sm transition-colors ${
                isSel ? 'bg-primary font-bold text-on-primary' : iso === today ? 'bg-gold-100 font-bold ring-1 ring-gold-400' : 'hover:bg-sand-100'
              } ${inMonth ? '' : 'opacity-35'}`}
            >
              {d.getDate()}
              <span className="mt-0.5 flex h-1.5 gap-0.5">
                {list && <span className={`h-1.5 w-1.5 rounded-full ${isSel ? 'bg-gold-400' : 'bg-forest-400'}`} />}
                {hasReaction && <span className={`h-1.5 w-1.5 rounded-full ${isSel ? 'bg-bordo-200' : 'bg-bordo-300'}`} />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex items-center gap-3 text-[11px] text-muted">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-forest-400" /> Ada catatan
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-bordo-300" /> Ada reaksi teramati
        </span>
      </p>
    </Card>
  );
}

function MealCard({ meal: m, onEdit, onDelete }: { meal: MealEntry; onEdit: () => void; onDelete: () => void }) {
  return (
    <li className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted">
            <Clock size={12} /> {m.mealType}
            {m.time && ` · ${m.time.replace(':', '.')}`}
          </p>
          <p className="font-display text-[17px] font-semibold leading-snug">{m.menu}</p>
        </div>
        <div className="flex shrink-0">
          <IconButton label="Edit" onClick={onEdit}>
            <Pencil size={17} />
          </IconButton>
          <IconButton label="Hapus" onClick={onDelete}>
            <Trash2 size={17} />
          </IconButton>
        </div>
      </div>
      {m.ingredients.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {m.ingredients.map((i, k) => (
            <Badge key={k} className={FOOD_CATEGORIES.find((c) => c.value === i.category)?.color}>
              {i.name}
              {i.amount && <span className="font-normal opacity-80"> · {i.amount}</span>}
            </Badge>
          ))}
        </div>
      )}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {m.portion && <Info label="Takaran" value={m.portion} />}
        {m.texture && <Info label="Tekstur" value={m.texture} />}
        {m.response && <Info label="Respons" value={m.response} />}
        {m.amountEaten && <Info label="Dihabiskan" value={m.amountEaten} />}
      </dl>
      {m.reaction && (
        <p className="mt-2 flex gap-1.5 rounded-2xl bg-danger-soft text-on-danger-soft px-3 py-2 text-sm">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            <strong>Reaksi teramati:</strong> {m.reaction}
          </span>
        </p>
      )}
      {m.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/80">{m.notes}</p>}
      {m.mediaIds.length > 0 && (
        <div className="mt-2">
          <MediaStrip ids={m.mediaIds} />
        </div>
      )}
    </li>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="inline text-muted">{label}: </dt>
      <dd className="inline font-semibold">{value}</dd>
    </div>
  );
}

function IngredientView({ meals }: { meals: MealEntry[] }) {
  const [cat, setCat] = useState<string>('');
  const hist = useMemo(() => ingredientHistory(meals), [meals]);
  const list = hist.filter((h) => !cat || h.category === cat).sort((a, b) => b.firstDate.localeCompare(a.firstDate));
  if (!hist.length)
    return (
      <Card>
        <EmptyState compact icon={<UtensilsCrossed />} title="Belum ada bahan tercatat" description="Bahan dari catatan makan akan muncul di sini beserta tanggal pertama dicoba." />
      </Card>
    );
  return (
    <Card>
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        <FilterChip active={!cat} onClick={() => setCat('')}>
          Semua ({hist.length})
        </FilterChip>
        {FOOD_CATEGORIES.map((c) => {
          const n = hist.filter((h) => h.category === c.value).length;
          return n ? (
            <FilterChip key={c.value} active={cat === c.value} onClick={() => setCat(c.value)}>
              {c.label} ({n})
            </FilterChip>
          ) : null;
        })}
      </div>
      <ul className="divide-y divide-line">
        {list.map((h) => (
          <li key={h.name} className="flex items-center justify-between gap-2 py-2.5">
            <div className="min-w-0">
              <p className="font-semibold">{h.name}</p>
              <p className="text-xs text-muted">
                {foodCategoryLabel(h.category)} · pertama {formatDate(h.firstDate)} · {h.count}× tercatat
              </p>
            </div>
            {h.reactionDates.length > 0 && (
              <Badge className="bg-danger-soft text-on-danger-soft">
                <AlertTriangle size={12} /> reaksi {h.reactionDates.length}×
              </Badge>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-muted">
        Tanda “reaksi” hanya berarti ada catatan reaksi pada hari bahan tersebut dimakan — bukan kesimpulan penyebab alergi.
      </p>
    </Card>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`pill ${active ? 'pill-on' : 'pill-off'}`}
    >
      {children}
    </button>
  );
}

function RecipeList({
  recipes,
  onAdd,
  onEdit,
  onDelete,
  onUse,
}: {
  recipes: Recipe[];
  onAdd: () => void;
  onEdit: (r: Recipe) => void;
  onDelete: (r: Recipe) => void;
  onUse: (r: Recipe) => void;
}) {
  if (!recipes.length)
    return (
      <Card>
        <EmptyState compact icon={<BookOpen />} title="Belum ada resep" description="Simpan resep favorit untuk dipakai ulang saat mencatat menu." action={<Button onClick={onAdd}>Tambah resep</Button>} />
      </Card>
    );
  return (
    <ul className="space-y-3">
      {recipes.map((r) => (
        <li key={r.id} className="card p-4">
          <details>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
              <div>
                <p className="font-display text-[17px] font-semibold leading-snug">{r.name}</p>
                <p className="text-xs text-muted">{r.ingredients.length} bahan · ketuk untuk detail</p>
              </div>
              <ChevronRight size={18} className="text-muted" />
            </summary>
            <div className="mt-3 space-y-3 text-sm">
              {r.ingredients.length > 0 && (
                <div>
                  <h3 className="eyebrow mb-1.5">Bahan</h3>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {r.ingredients.map((i, k) => (
                      <li key={k}>
                        {i.name}
                        {i.amount && <span className="text-muted"> — {i.amount}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.steps && (
                <div>
                  <h3 className="eyebrow mb-1.5">Cara memasak</h3>
                  <p className="whitespace-pre-wrap text-ink/80">{r.steps}</p>
                </div>
              )}
              {r.storage && (
                <div>
                  <h3 className="eyebrow mb-1.5">Penyimpanan</h3>
                  <p className="whitespace-pre-wrap text-ink/80">{r.storage}</p>
                </div>
              )}
              {r.notes && <p className="whitespace-pre-wrap text-ink/80">{r.notes}</p>}
              <MediaStrip ids={r.mediaIds} size="h-20 w-20" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onUse(r)} icon={<Soup size={16} />}>
                  Catat sebagai menu
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onEdit(r)} icon={<Pencil size={16} />}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onDelete(r)} icon={<Trash2 size={16} />}>
                  Hapus
                </Button>
              </div>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

