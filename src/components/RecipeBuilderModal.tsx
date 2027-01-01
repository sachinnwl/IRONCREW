import React, { useMemo, useState } from 'react';
import {
  ChefHat,
  Edit3,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FoodItem,
  FoodLogEntry,
  MealSlot,
  SavedMealCombo,
} from '../types';
import { FOOD_DATABASE } from '../data/foods';
import { buildFoodSearchIndex, searchAndRankFoods } from '../lib/foodSearch';
import {
  computeRecipePerServing,
  getComboServings,
} from '../lib/recipes';
import { triggerHaptic } from '../lib/feedback';
import { getDefaultMealSlot } from '../lib/mealWindows';

interface Props {
  open: boolean;
  initialMealSlot?: MealSlot;
  mealCombos: SavedMealCombo[];
  customFoods: FoodItem[];
  onClose: () => void;
  onSaveRecipe: (recipe: SavedMealCombo) => void;
  onDeleteRecipe: (recipeId: string) => void;
  onLogRecipe: (recipe: SavedMealCombo, meal: MealSlot, servingFactor: number) => void;
}

const MEAL_OPTIONS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

const FACTORS = [0.5, 1, 1.5, 2];

export const RecipeBuilderModal: React.FC<Props> = ({
  open,
  initialMealSlot,
  mealCombos,
  customFoods,
  onClose,
  onSaveRecipe,
  onDeleteRecipe,
  onLogRecipe,
}) => {
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [servings, setServings] = useState(1);
  const [prepNote, setPrepNote] = useState('');
  const [items, setItems] = useState<Omit<FoodLogEntry, 'id' | 'loggedAtMs'>[]>([]);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [logMeal, setLogMeal] = useState<MealSlot>(initialMealSlot ?? getDefaultMealSlot);
  const [logFactor, setLogFactor] = useState<number>(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const allFoods = useMemo(() => [...customFoods, ...FOOD_DATABASE], [customFoods]);
  const searchIndex = useMemo(() => buildFoodSearchIndex(allFoods), [allFoods]);
  const searchResults = useMemo(() => {
    const q = ingredientSearch.trim();
    if (!q) return allFoods.slice(0, 12);
    return searchAndRankFoods(searchIndex, q, {
      category: 'All',
      favoriteIds: new Set<string>(),
      recentIds: new Set<string>(),
      recentOrderMap: new Map<string, number>(),
      sort: 'best',
    }).items.slice(0, 16);
  }, [ingredientSearch, searchIndex, allFoods]);

  const perServing = useMemo(
    () => computeRecipePerServing(items, servings),
    [items, servings],
  );

  if (!open) return null;

  const startNew = () => {
    setEditingId(null);
    setName('');
    setServings(2);
    setPrepNote('');
    setItems([]);
    setIngredientSearch('');
    setError(null);
    setView('edit');
  };

  const startEdit = (combo: SavedMealCombo) => {
    setEditingId(combo.id);
    setName(combo.name);
    setServings(getComboServings(combo));
    setPrepNote(combo.prepNote || '');
    setItems(combo.items.map((i) => ({ ...i })));
    setIngredientSearch('');
    setError(null);
    setView('edit');
  };

  const addIngredient = (food: FoodItem) => {
    setItems((prev) => [
      ...prev,
      {
        foodId: food.id,
        name: food.name,
        category: food.category,
        meal: logMeal,
        servingLabel: food.servingLabel,
        multiplier: 1,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
      },
    ]);
    setError(null);
    triggerHaptic(8);
  };

  const scaleIngredient = (index: number, nextMultiplier: number) => {
    const clamped = Math.max(0.25, Math.min(20, Math.round(nextMultiplier * 4) / 4));
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const oldMult = item.multiplier > 0 ? item.multiplier : 1;
        const ratio = clamped / oldMult;
        return {
          ...item,
          multiplier: clamped,
          calories: Math.round(item.calories * ratio),
          protein: Math.round(item.protein * ratio * 10) / 10,
          carbs: Math.round(item.carbs * ratio * 10) / 10,
          fat: Math.round(item.fat * ratio * 10) / 10,
        };
      }),
    );
  };

  const removeIngredient = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = (alsoLog: boolean) => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Give your recipe a name first.');
      return;
    }
    if (items.length === 0) {
      setError('Add at least one ingredient.');
      return;
    }
    const recipe: SavedMealCombo = {
      id: editingId ?? `recipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      servings: Math.max(1, Math.min(20, servings)),
      prepNote: prepNote.trim() || undefined,
      items,
      updatedAtMs: Date.now(),
    };
    onSaveRecipe(recipe);
    if (alsoLog) {
      onLogRecipe(recipe, logMeal, 1);
      onClose();
      return;
    }
    triggerHaptic(14);
    setView('list');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/55 dark:bg-black/80 backdrop-blur-sm">
      <div className="flex w-full max-w-2xl max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card animate-sheet-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChefHat className="h-5 w-5 shrink-0 text-emerald-accent" />
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-ink">
                {view === 'list' ? 'Recipes & Meal Combos' : editingId ? 'Edit Recipe' : 'New Recipe'}
              </h2>
              <p className="truncate text-[11px] text-ink-muted">
                Multi-ingredient builder · Auto per-serving macros
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe builder"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {view === 'list' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Meal slot for logging"
                    value={logMeal}
                    onChange={(e) => setLogMeal(e.target.value as MealSlot)}
                    className="min-h-[40px] rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink focus:border-emerald-accent focus:outline-none"
                  >
                    {MEAL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        Log to {m.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex rounded-xl border border-hairline bg-canvas p-0.5">
                    {FACTORS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLogFactor(f)}
                        className={`min-h-[34px] rounded-lg px-2 font-mono text-[11px] font-semibold cursor-pointer ${
                          logFactor === f ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {f}×
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={startNew}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-cta px-4 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  New Recipe
                </button>
              </div>

              {mealCombos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-hairline bg-canvas/50 p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink">No saved recipes yet</p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Combine dal, roti, eggs, whey, or scanned packs into reusable recipes and log exact servings in one tap.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-hairline">
                  {mealCombos.map((combo) => {
                    const y = getComboServings(combo);
                    const ps = computeRecipePerServing(combo.items, y);
                    const confirming = confirmDeleteId === combo.id;
                    return (
                      <div key={combo.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-ink">{combo.name}</p>
                          <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                            {ps.calories} kcal · {ps.protein}g P · {ps.carbs}g C · {ps.fat}g F
                            {y > 1 ? ` · makes ${y}` : ` · ${combo.items.length} items`}
                          </p>
                          {combo.prepNote && (
                            <p className="mt-0.5 truncate text-[11px] text-ink-subtle">{combo.prepNote}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] rounded-xl border border-hairline px-2.5 text-xs text-ink-muted cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteRecipe(combo.id);
                                }}
                                className="min-h-[36px] rounded-xl bg-danger-accent/15 border border-danger-accent/50 px-2.5 text-xs font-semibold text-danger-accent cursor-pointer"
                              >
                                Delete
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onLogRecipe(combo, logMeal, logFactor);
                                  onClose();
                                }}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-cta px-3 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Log {logFactor}×
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(combo)}
                                aria-label={`Edit ${combo.name}`}
                                className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(combo.id)}
                                aria-label={`Delete ${combo.name}`}
                                className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-danger-accent cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-medium text-ink-muted mb-1">Recipe name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Chicken Curry Meal Prep"
                    className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-ink-muted mb-1">Servings yield</label>
                  <div className="flex min-h-[44px] items-center justify-between rounded-xl border border-hairline bg-canvas px-1.5">
                    <button
                      type="button"
                      onClick={() => setServings((s) => Math.max(1, s - 1))}
                      aria-label="Decrease servings"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-sm font-bold tabular-nums text-ink">{servings}</span>
                    <button
                      type="button"
                      onClick={() => setServings((s) => Math.min(20, s + 1))}
                      aria-label="Increase servings"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              <input
                type="text"
                value={prepNote}
                onChange={(e) => setPrepNote(e.target.value)}
                placeholder="Optional prep note (e.g. 1 bowl ≈ 250g cooked)"
                className="min-h-[40px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-xs text-ink focus:border-emerald-accent focus:outline-none"
              />

              {/* Live Per-Serving Summary */}
              <div className="grid grid-cols-4 gap-2 rounded-2xl border border-emerald-accent/30 bg-emerald-accent/10 p-3 text-center">
                <div>
                  <p className="text-[11px] text-ink-muted">Per serving</p>
                  <p className="font-mono text-base font-bold tabular-nums text-ink">
                    {perServing.calories} kcal
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Protein</p>
                  <p className="font-mono text-base font-bold tabular-nums text-emerald-accent">
                    {perServing.protein}g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Carbs</p>
                  <p className="font-mono text-base font-bold tabular-nums text-ink">
                    {perServing.carbs}g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Fat</p>
                  <p className="font-mono text-base font-bold tabular-nums text-amber-accent">
                    {perServing.fat}g
                  </p>
                </div>
              </div>

              {/* Added Ingredients */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink">
                  Ingredients ({items.length})
                </p>
                {items.length === 0 ? (
                  <p className="text-xs text-ink-muted">Search below to add ingredients.</p>
                ) : (
                  <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas px-3">
                    {items.map((item, idx) => (
                      <div key={`${item.foodId}-${idx}`} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink">{item.name}</p>
                          <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                            {item.servingLabel} · {item.calories} kcal · {item.protein}g P
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => scaleIngredient(idx, item.multiplier - 0.5)}
                            aria-label="Decrease ingredient quantity"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-10 text-center font-mono text-xs font-semibold tabular-nums text-ink">
                            {item.multiplier}×
                          </span>
                          <button
                            type="button"
                            onClick={() => scaleIngredient(idx, item.multiplier + 0.5)}
                            aria-label="Increase ingredient quantity"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeIngredient(idx)}
                            aria-label={`Remove ${item.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-danger-accent cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Search & Add Ingredient */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={ingredientSearch}
                    onChange={(e) => setIngredientSearch(e.target.value)}
                    placeholder="Search Indian foods, biscuits, or saved scans…"
                    className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas pl-9 pr-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-hairline rounded-xl border border-hairline bg-canvas">
                  {searchResults.map((food) => (
                    <button
                      key={food.id}
                      type="button"
                      onClick={() => addIngredient(food)}
                      className="flex min-h-[48px] w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-surface-raised cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink">{food.name}</p>
                        <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                          {food.servingLabel} · {food.calories} kcal · {food.protein}g P
                        </p>
                      </div>
                      <Plus className="h-4 w-4 shrink-0 text-emerald-accent" />
                    </button>
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-rose-accent">{error}</p>}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setView('list')}
                  className="min-h-[44px] rounded-xl border border-hairline px-4 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  className="min-h-[44px] flex-1 rounded-xl border border-emerald-accent/40 bg-emerald-accent/12 text-sm font-semibold text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer"
                >
                  Save Recipe
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  className="min-h-[44px] flex-1 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  Save &amp; Log
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
