import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChefHat,
  ChevronDown,
  Copy,
  Droplets,
  EyeOff,
  Flame,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FoodCategory,
  FoodItem,
  FoodLogEntry,
  MealSlot,
  NutritionDayState,
  SavedMealCombo,
  SupplementItem,
  UserSettings,
} from '../types';
import { DEFAULT_SUPPLEMENTS, FOOD_CATEGORIES, FOOD_DATABASE } from '../data/foods';
import { computeCreatineStreak } from '../lib/analytics';
import {
  buildFoodSearchIndex,
  parseServingSpec,
  searchAndRankFoods,
  type FoodSortMode,
} from '../lib/foodSearch';
import { triggerHaptic } from '../lib/feedback';
import { getDefaultMealSlot } from '../lib/mealWindows';

export type NutritionSheetTab = 'food' | 'supplements' | 'water';

interface Props {
  open: boolean;
  initialTab?: NutritionSheetTab;
  initialMealSlot?: MealSlot;
  onClose: () => void;
  dateKey: string;
  yesterdayKey: string;
  isDayLocked?: boolean;
  settings: UserSettings;
  dayState: NutritionDayState;
  allDays: Record<string, NutritionDayState>;
  waterMl: number;
  customFoods: FoodItem[];
  favoriteFoodIds: string[];
  mealCombos: SavedMealCombo[];
  customSupplements: SupplementItem[];
  hiddenSupplementIds: string[];
  onAddFoodEntry: (entry: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>) => void;
  onRemoveFoodEntry: (entryId: string) => void;
  onCopyYesterdayMeals: () => void;
  onToggleFavoriteFood: (foodId: string) => void;
  onAddCustomFood: (food: Omit<FoodItem, 'id' | 'isCustom'>) => void;
  onSaveComboFromMeal: (name: string, meal: MealSlot) => void;
  onLogCombo: (combo: SavedMealCombo, meal: MealSlot) => void;
  onDeleteCombo: (comboId: string) => void;
  onToggleSupplement: (suppId: string) => void;
  onAddCustomSupplement: (supp: Omit<SupplementItem, 'id' | 'isCustom'>) => void;
  onHideSupplement: (suppId: string) => void;
  onRestoreHiddenSupplements: () => void;
  onChangeWater: (deltaMl: number) => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  onOpenScanner?: (meal: MealSlot) => void;
  onOpenRecipes?: (meal: MealSlot) => void;
}

const MEAL_SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

const MULTIPLIERS = [0.5, 1, 1.5, 2, 3];
const RECENT_SEARCH_KEY = 'ironcrew_recent_food_searches_v1';

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

export const NutritionSheet: React.FC<Props> = ({
  open,
  initialTab = 'food',
  initialMealSlot,
  onClose,
  dateKey,
  yesterdayKey,
  isDayLocked = false,
  settings,
  dayState,
  allDays,
  waterMl,
  customFoods,
  favoriteFoodIds,
  mealCombos,
  customSupplements,
  hiddenSupplementIds,
  onAddFoodEntry,
  onRemoveFoodEntry,
  onCopyYesterdayMeals,
  onToggleFavoriteFood,
  onAddCustomFood,
  onSaveComboFromMeal,
  onLogCombo,
  onDeleteCombo,
  onToggleSupplement,
  onAddCustomSupplement,
  onHideSupplement,
  onRestoreHiddenSupplements,
  onChangeWater,
  onNotify,
  onOpenScanner,
  onOpenRecipes,
}) => {
  const [tab, setTab] = useState<NutritionSheetTab>(initialTab);
  const [activeMeal, setActiveMeal] = useState<MealSlot>(initialMealSlot ?? getDefaultMealSlot);
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<FoodSortMode>('best');
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const [catFilter, setCatFilter] = useState<'All' | 'Favorites' | 'Recent' | FoodCategory>('All');
  const [multiplier, setMultiplier] = useState<number>(1);
  const [expandedFoodId, setExpandedFoodId] = useState<string | null>(null);
  const [adjustMultiplier, setAdjustMultiplier] = useState<number>(1);
  const [adjustCustomGrams, setAdjustCustomGrams] = useState<string>('');
  const [adjustServingLabel, setAdjustServingLabel] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(60);
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [showComboSave, setShowComboSave] = useState(false);
  const [comboName, setComboName] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [customFoodForm, setCustomFoodForm] = useState({
    name: '',
    category: 'Homemade' as FoodCategory,
    servingLabel: '1 serving',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
  });
  const [showCustomSupp, setShowCustomSupp] = useState(false);
  const [suppName, setSuppName] = useState('');
  const [suppCat, setSuppCat] = useState<'protein' | 'recovery'>('recovery');
  const [suppNote, setSuppNote] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setActiveMeal(initialMealSlot ?? getDefaultMealSlot());
      setExpandedFoodId(null);
    }
  }, [open, initialTab, initialMealSlot]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (expandedFoodId) {
          e.stopPropagation();
          setExpandedFoodId(null);
        } else if (showCustomFood) {
          e.stopPropagation();
          setShowCustomFood(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, expandedFoodId, showCustomFood, onClose]);

  const commitRecentSearch = (query: string) => {
    const clean = query.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
      try {
        localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const allFoods = useMemo(
    () => [...customFoods, ...FOOD_DATABASE],
    [customFoods],
  );

  const searchIndex = useMemo(() => buildFoodSearchIndex(allFoods), [allFoods]);

  const recentFoodIds = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const sortedDates = Object.keys(allDays).sort((a, b) => b.localeCompare(a));
    for (const d of sortedDates) {
      const entries = [...(allDays[d]?.entries ?? [])].sort((a, b) => b.loggedAtMs - a.loggedAtMs);
      for (const e of entries) {
        if (!seen.has(e.foodId)) {
          seen.add(e.foodId);
          list.push(e.foodId);
        }
        if (list.length >= 24) return list;
      }
    }
    return list;
  }, [allDays]);

  const quickLogItems = useMemo(() => {
    const byId = new Map(allFoods.map((f) => [f.id, f]));
    const ordered: FoodItem[] = [];
    const seen = new Set<string>();
    for (const id of favoriteFoodIds) {
      const item = byId.get(id);
      if (item && !seen.has(id)) {
        seen.add(id);
        ordered.push(item);
      }
    }
    for (const id of recentFoodIds) {
      const item = byId.get(id);
      if (item && !seen.has(id)) {
        seen.add(id);
        ordered.push(item);
      }
      if (ordered.length >= 10) break;
    }
    return ordered;
  }, [allFoods, favoriteFoodIds, recentFoodIds]);

  useEffect(() => {
    setVisibleCount(search.trim() ? 120 : 60);
  }, [search, catFilter, sortMode]);

  const searchResult = useMemo(() => {
    const favoriteIds = new Set(favoriteFoodIds);
    const recentIds = new Set(recentFoodIds);
    const recentOrderMap = new Map(recentFoodIds.map((id, idx) => [id, idx]));
    return searchAndRankFoods(searchIndex, search, {
      category: catFilter,
      favoriteIds,
      recentIds,
      recentOrderMap,
      sort: sortMode,
    });
  }, [searchIndex, search, catFilter, favoriteFoodIds, recentFoodIds, sortMode]);

  const matchingFoods = searchResult.items;
  const usedFuzzy = searchResult.usedFuzzy;

  const filteredFoods = useMemo(
    () => matchingFoods.slice(0, visibleCount),
    [matchingFoods, visibleCount],
  );

  const totals = useMemo(() => {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    for (const e of dayState.entries) {
      calories += e.calories;
      protein += e.protein;
      carbs += e.carbs;
      fat += e.fat;
    }
    return {
      calories: Math.round(calories),
      protein: Math.round(protein),
      mealProtein: Math.round(protein),
      carbs: Math.round(carbs),
      fat: Math.round(fat),
    };
  }, [dayState.entries]);

  const mealEntries = useMemo(
    () => dayState.entries.filter((e) => e.meal === activeMeal),
    [dayState.entries, activeMeal],
  );

  const mealSlotLogged = useMemo(
    () => ({
      breakfast: dayState.entries.some((e) => e.meal === 'breakfast'),
      lunch: dayState.entries.some((e) => e.meal === 'lunch'),
      dinner: dayState.entries.some((e) => e.meal === 'dinner'),
      snacks: dayState.entries.some((e) => e.meal === 'snacks'),
    }),
    [dayState.entries],
  );

  const hasYesterday = (allDays[yesterdayKey]?.entries?.length ?? 0) > 0;

  const allSupplements = useMemo(() => {
    const hidden = new Set(hiddenSupplementIds);
    return [...DEFAULT_SUPPLEMENTS, ...customSupplements].filter((s) => !hidden.has(s.id));
  }, [customSupplements, hiddenSupplementIds]);

  const proteinSupps = allSupplements.filter((s) => s.category === 'protein');
  const recoverySupps = allSupplements.filter((s) => s.category === 'recovery');

  const creatineIds = useMemo(
    () =>
      [...DEFAULT_SUPPLEMENTS, ...customSupplements]
        .filter((s) => s.isCreatine)
        .map((s) => s.id),
    [customSupplements],
  );

  const creatineStreak = useMemo(
    () => computeCreatineStreak(allDays, creatineIds, dateKey),
    [allDays, creatineIds, dateKey],
  );

  if (!open) return null;

  const calTarget = settings.calorieTarget ?? 2200;
  const pTarget = settings.proteinTargetG ?? 150;
  const cTarget = settings.carbsTargetG ?? 240;
  const fTarget = settings.fatTargetG ?? 70;
  const wTarget = settings.waterTargetMl ?? 3500;

  const calPct = Math.min(100, Math.round((totals.calories / Math.max(1, calTarget)) * 100));
  const pPct = Math.min(100, Math.round((totals.protein / Math.max(1, pTarget)) * 100));
  const cPct = Math.min(100, Math.round((totals.carbs / Math.max(1, cTarget)) * 100));
  const fPct = Math.min(100, Math.round((totals.fat / Math.max(1, fTarget)) * 100));
  const wPct = Math.min(100, Math.round((waterMl / Math.max(1, wTarget)) * 100));

  const logFoodWithPortion = (item: FoodItem, mult: number, customServingLabel?: string) => {
    const safeMult = Math.max(0.05, Math.round(mult * 100) / 100);
    const nextCal = totals.calories + Math.round(item.calories * safeMult);
    const nextP = totals.protein + Math.round(item.protein * safeMult);
    const hitTarget = (totals.calories < calTarget && nextCal >= calTarget) || (totals.protein < pTarget && nextP >= pTarget);
    triggerHaptic(hitTarget ? [16, 22, 26] : [12, 16, 18]);

    onAddFoodEntry({
      foodId: item.id,
      name: item.name,
      category: item.category,
      meal: activeMeal,
      servingLabel: customServingLabel || item.servingLabel,
      multiplier: safeMult,
      calories: Math.round(item.calories * safeMult),
      protein: Math.round(item.protein * safeMult * 10) / 10,
      carbs: Math.round(item.carbs * safeMult * 10) / 10,
      fat: Math.round(item.fat * safeMult * 10) / 10,
    });
    const suffix = customServingLabel ? customServingLabel : `${safeMult}×`;
    onNotify(`Logged ${item.name} (${suffix})`, 'success');
    if (search.trim()) commitRecentSearch(search);
  };

  const handleQuickAddFood = (item: FoodItem) => {
    logFoodWithPortion(item, multiplier);
  };

  const toggleAdjuster = (item: FoodItem) => {
    triggerHaptic(6);
    if (expandedFoodId === item.id) {
      setExpandedFoodId(null);
      return;
    }
    const spec = parseServingSpec(item);
    setExpandedFoodId(item.id);
    setAdjustMultiplier(multiplier);
    setAdjustServingLabel('');
    if (spec.baseAmount && spec.unit) {
      setAdjustCustomGrams(String(Math.round(spec.baseAmount * multiplier)));
    } else {
      setAdjustCustomGrams('');
    }
  };

  const handleSubmitCustomFood = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customFoodForm.name.trim();
    const calories = Math.max(0, Number(customFoodForm.calories) || 0);
    if (!name || calories <= 0) {
      onNotify('Enter a food name and calories', 'warn');
      return;
    }
    onAddCustomFood({
      name,
      category: customFoodForm.category,
      servingLabel: customFoodForm.servingLabel.trim() || '1 serving',
      calories: Math.round(calories),
      protein: Math.round((Number(customFoodForm.protein) || 0) * 10) / 10,
      carbs: Math.round((Number(customFoodForm.carbs) || 0) * 10) / 10,
      fat: Math.round((Number(customFoodForm.fat) || 0) * 10) / 10,
      aliases: [],
    });
    setCustomFoodForm({
      name: '',
      category: 'Homemade',
      servingLabel: '1 serving',
      calories: '',
      protein: '',
      carbs: '',
      fat: '',
    });
    setShowCustomFood(false);
    onNotify(`Saved custom food "${name}"`, 'success');
  };

  const handleSubmitCustomSupp = (e: React.FormEvent) => {
    e.preventDefault();
    const name = suppName.trim();
    if (!name) return;
    onAddCustomSupplement({
      name,
      category: suppCat,
      note: suppNote.trim() || (suppCat === 'protein' ? 'Custom protein' : 'Custom daily item'),
      isCreatine: name.toLowerCase().includes('creatine'),
    });
    setSuppName('');
    setSuppNote('');
    setShowCustomSupp(false);
    onNotify(`Added ${name}`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (expandedFoodId) setExpandedFoodId(null);
          else onClose();
        }
      }}
    >
      <div className="flex w-full max-w-2xl max-h-[92dvh] flex-col rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card pb-safe sm:pb-0 animate-sheet-in overflow-hidden">
        {/* Top drag bar + header */}
        <div className="shrink-0 border-b border-hairline px-5 pt-3 pb-3 sm:pt-4">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-hairline sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-ink">Nutrition &amp; Stack</h2>
                {isDayLocked && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-hairline bg-canvas px-2 py-0.5 text-[11px] font-medium text-amber-accent shrink-0">
                    <Lock className="h-3 w-3" />
                    <span>Locked · Past day</span>
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                {isDayLocked ? 'Past days are read-only after midnight.' : 'Log Breakfast, Lunch & Dinner · Snacks optional'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close nutrition sheet"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 3-tab segmented switch */}
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-canvas p-1">
            {([
              { id: 'food', label: 'Food Log' },
              { id: 'supplements', label: `Supplements (${dayState.supplementsDone.length})` },
              { id: 'water', label: 'Water' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setTab(t.id);
                }}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === t.id ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Live Remaining Budget Strip (sticky when browsing food) */}
          {tab === 'food' && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas/85 px-3 py-1.5 font-mono text-[11px] tabular-nums">
              <span className={totals.calories > calTarget ? 'font-semibold text-amber-accent' : 'font-semibold text-emerald-accent'}>
                {totals.calories > calTarget
                  ? `${(totals.calories - calTarget).toLocaleString()} kcal over`
                  : `${(calTarget - totals.calories).toLocaleString()} kcal left`}
              </span>
              <span className="text-ink-muted">·</span>
              <span className={totals.protein >= pTarget ? 'font-semibold text-emerald-accent' : 'text-ink-soft'}>
                {totals.protein >= pTarget
                  ? `Protein hit (${totals.protein}g)`
                  : `${pTarget - totals.protein}g P left`}
              </span>
              <span className="hidden sm:inline text-ink-muted">·</span>
              <span className="hidden sm:inline text-ink-muted capitalize">
                Adding to {activeMeal}
              </span>
            </div>
          )}
        </div>

        {/* Scrollable sheet body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {tab === 'food' && (
            <>
              {/* Macro summary bars */}
              <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="text-xs text-ink-muted">{isDayLocked ? `Intake (${dateKey})` : `Today's intake`}</p>
                    <p className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums text-ink">
                      {totals.calories.toLocaleString()}
                      <span className="ml-1 text-xs font-medium text-ink-muted">/ {calTarget} kcal</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-ink-muted">Remaining</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-accent">
                      {Math.max(0, calTarget - totals.calories)} kcal
                    </p>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-emerald-cta transition-[width] duration-500 ease-out"
                    style={{ width: `${calPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3 pt-1">
                  {[
                    { label: 'Protein', val: totals.protein, tgt: pTarget, pct: pPct },
                    { label: 'Carbs', val: totals.carbs, tgt: cTarget, pct: cPct },
                    { label: 'Fat', val: totals.fat, tgt: fTarget, pct: fPct },
                  ].map((m) => (
                    <div key={m.label} className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-1 text-[11px]">
                        <span className="text-ink-muted">{m.label}</span>
                        <span className="font-semibold tabular-nums text-ink">
                          {m.val}/{m.tgt}g
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                        <div
                          className="h-full rounded-full bg-emerald-cta transition-[width] duration-500 ease-out"
                          style={{ width: `${m.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Meal slot tabs + quick actions */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-xl border border-hairline bg-canvas p-1">
                  {MEAL_SLOTS.map((m) => {
                    const hasEntry = mealSlotLogged[m.id];
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActiveMeal(m.id)}
                        className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 sm:px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          activeMeal === m.id ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span>{m.label}</span>
                        {hasEntry && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-emerald-cta shrink-0"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {!isDayLocked && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenScanner && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenScanner(activeMeal);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hairline bg-canvas px-2.5 text-xs text-ink hover:bg-surface-raised cursor-pointer"
                      >
                        <ScanBarcode className="h-3.5 w-3.5 text-emerald-accent" />
                        <span>Scan</span>
                      </button>
                    )}
                    {onOpenRecipes && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenRecipes(activeMeal);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hairline bg-canvas px-2.5 text-xs text-ink hover:bg-surface-raised cursor-pointer"
                      >
                        <ChefHat className="h-3.5 w-3.5 text-emerald-accent" />
                        <span>Recipes</span>
                      </button>
                    )}
                    {hasYesterday && (
                      <button
                        type="button"
                        onClick={() => {
                          onCopyYesterdayMeals();
                          triggerHaptic(12);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hairline bg-canvas px-2.5 text-xs text-ink hover:bg-surface-raised cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5 text-emerald-accent" />
                        <span>Yesterday</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCustomFood((v) => !v)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hairline bg-canvas px-2.5 text-xs font-medium text-emerald-accent hover:bg-surface-raised cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Custom</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Logged entries for selected meal */}
              {mealEntries.length > 0 && (
                <div className="rounded-xl border border-hairline bg-canvas/60 px-3.5 py-2">
                  <div className="flex items-center justify-between py-1 text-[11px] text-ink-muted">
                    <span className="capitalize font-medium text-ink">
                      {activeMeal} logged ({mealEntries.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowComboSave((v) => !v)}
                      className="inline-flex items-center gap-1 text-emerald-accent hover:underline cursor-pointer"
                    >
                      <Bookmark className="h-3 w-3" />
                      <span>Save combo</span>
                    </button>
                  </div>

                  {showComboSave && (
                    <div className="my-2 flex gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        value={comboName}
                        onChange={(e) => setComboName(e.target.value)}
                        placeholder="Combo name (e.g. Post-workout whey)"
                        className="min-h-[38px] flex-1 rounded-lg border border-hairline bg-surface px-3 text-xs text-ink focus:border-emerald-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!comboName.trim()) return;
                          onSaveComboFromMeal(comboName.trim(), activeMeal);
                          setComboName('');
                          setShowComboSave(false);
                          onNotify('Saved meal combo', 'success');
                        }}
                        className="min-h-[38px] rounded-lg bg-emerald-cta px-3 text-xs font-semibold text-on-accent cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-hairline">
                    {mealEntries.map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-snug text-ink">
                            {entry.name}
                            {entry.multiplier !== 1 ? (
                              <span className="ml-1.5 font-mono text-xs text-emerald-accent">
                                {entry.multiplier}×
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] leading-snug tabular-nums text-ink-muted">
                            {entry.calories} kcal · P {entry.protein}g · C {entry.carbs}g · F {entry.fat}g
                          </p>
                        </div>
                        {!isDayLocked && (
                          <button
                            type="button"
                            onClick={() => onRemoveFoodEntry(entry.id)}
                            aria-label={`Remove ${entry.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-amber-accent cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Saved meal combos quick row */}
              {mealCombos.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-muted">Saved combos · 1-tap log to {activeMeal}</p>
                  <div className="flex flex-wrap gap-2">
                    {mealCombos.map((combo) => (
                      <div
                        key={combo.id}
                        className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-canvas pl-3 pr-1 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onLogCombo(combo, activeMeal);
                            onNotify(`Logged combo "${combo.name}"`, 'success');
                          }}
                          className="text-xs font-medium text-ink hover:text-emerald-accent cursor-pointer"
                        >
                          {combo.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCombo(combo.id)}
                          aria-label={`Delete combo ${combo.name}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-amber-accent cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom Food Form */}
              {showCustomFood && (
                <form
                  onSubmit={handleSubmitCustomFood}
                  className="rounded-xl border border-emerald-accent/35 bg-canvas p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-ink">Add custom food</p>
                    <button
                      type="button"
                      onClick={() => setShowCustomFood(false)}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={customFoodForm.name}
                    onChange={(e) => setCustomFoodForm({ ...customFoodForm, name: e.target.value })}
                    placeholder="Dish name (e.g. Home Sattu Drink)"
                    className="min-h-[40px] w-full rounded-lg border border-hairline bg-surface px-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={customFoodForm.category}
                      onChange={(e) =>
                        setCustomFoodForm({
                          ...customFoodForm,
                          category: e.target.value as FoodCategory,
                        })
                      }
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink"
                    >
                      {FOOD_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={customFoodForm.servingLabel}
                      onChange={(e) =>
                        setCustomFoodForm({ ...customFoodForm, servingLabel: e.target.value })
                      }
                      placeholder="Serving (e.g. 1 bowl)"
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-3 text-xs text-ink"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="kcal"
                      value={customFoodForm.calories}
                      onChange={(e) =>
                        setCustomFoodForm({ ...customFoodForm, calories: e.target.value })
                      }
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2 font-mono text-xs text-ink"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      placeholder="Prot g"
                      value={customFoodForm.protein}
                      onChange={(e) =>
                        setCustomFoodForm({ ...customFoodForm, protein: e.target.value })
                      }
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2 font-mono text-xs text-ink"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      placeholder="Carb g"
                      value={customFoodForm.carbs}
                      onChange={(e) =>
                        setCustomFoodForm({ ...customFoodForm, carbs: e.target.value })
                      }
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2 font-mono text-xs text-ink"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      placeholder="Fat g"
                      value={customFoodForm.fat}
                      onChange={(e) =>
                        setCustomFoodForm({ ...customFoodForm, fat: e.target.value })
                      }
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2 font-mono text-xs text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-lg bg-emerald-cta text-xs font-semibold text-on-accent cursor-pointer"
                  >
                    Save to local food library
                  </button>
                </form>
              )}

              {/* Smart Quick-Log Strip (Favorites & Recents) */}
              {!isDayLocked && !search.trim() && quickLogItems.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <p className="text-[11px] font-medium text-ink-muted">
                      Quick-log · Favorites &amp; Recent
                    </p>
                    <span className="font-mono text-[10px] text-ink-muted">Tap + to log to {activeMeal}</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {quickLogItems.map((item) => {
                      const isFav = favoriteFoodIds.includes(item.id);
                      const scaledCal = Math.round(item.calories * multiplier);
                      return (
                        <div
                          key={`ql-${item.id}`}
                          className="flex shrink-0 items-center gap-2 rounded-xl border border-hairline bg-canvas/90 pl-3 pr-1.5 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => toggleAdjuster(item)}
                            className="text-left cursor-pointer max-w-[140px]"
                          >
                            <p className="flex items-center gap-1 truncate text-xs font-medium text-ink">
                              {isFav && <Star className="h-3 w-3 shrink-0 text-amber-accent fill-current" />}
                              <span className="truncate">{item.name}</span>
                            </p>
                            <p className="font-mono text-[10px] tabular-nums text-ink-muted">
                              {scaledCal} kcal · {Math.round(item.protein * multiplier)}g P
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAddFood(item)}
                            aria-label={`Quick log ${item.name}`}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-accent/35 bg-emerald-accent/10 text-emerald-accent hover:bg-emerald-accent/20 active:scale-[0.95] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Search + Portion multiplier + Sort + Category strip */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      ref={searchInputRef}
                      type="search"
                      enterKeyHint="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitRecentSearch(search);
                          searchInputRef.current?.blur();
                        }
                      }}
                      placeholder={`Search ${allFoods.length} foods (oreo, parleg, khari, roti...)`}
                      className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas pl-9 pr-9 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setSearch('');
                          searchInputRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 sm:inline-flex w-full sm:w-auto items-center rounded-xl border border-hairline bg-canvas p-1 shrink-0">
                    {MULTIPLIERS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setMultiplier(m);
                        }}
                        className={`min-h-[34px] rounded-lg px-2 font-mono text-xs font-medium tabular-nums cursor-pointer ${
                          multiplier === m ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {m}×
                      </button>
                    ))}
                  </div>
                </div>

                {/* Recent searches (when query empty) */}
                {!search.trim() && recentSearches.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    <span className="shrink-0 text-[10px] font-medium text-ink-muted pr-0.5">Recent:</span>
                    {recentSearches.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setSearch(q);
                        }}
                        className="min-h-[26px] shrink-0 rounded-lg border border-hairline bg-canvas px-2 text-[11px] text-ink-soft hover:border-emerald-accent/45 hover:text-emerald-accent cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {(['All', 'Favorites', 'Recent', ...FOOD_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setCatFilter(cat);
                      }}
                      className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        catFilter === cat
                          ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                          : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Sort pills + result count */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {filteredFoods.length} / {matchingFoods.length} {catFilter === 'All' ? 'foods' : catFilter.toLowerCase()}
                    {usedFuzzy && (
                      <span className="ml-1.5 font-sans text-amber-accent">· Close match</span>
                    )}
                  </span>
                  <div className="inline-flex items-center rounded-lg border border-hairline bg-canvas p-0.5">
                    {([
                      { id: 'best', label: 'Best' },
                      { id: 'protein', label: 'High Protein' },
                      { id: 'lowcal', label: 'Low Cal' },
                    ] as const).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setSortMode(s.id);
                        }}
                        className={`min-h-[26px] rounded-md px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          sortMode === s.id
                            ? 'bg-surface-raised text-emerald-accent'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dense frosted rows with inline Portion Adjuster */}
                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas/60">
                  {filteredFoods.length === 0 ? (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-xs text-ink-muted">
                        No matches for &quot;{search.trim()}&quot;. Try &quot;oreo&quot;, &quot;parle-g&quot;, &quot;khari&quot;, &quot;rusk&quot;, or add it in seconds.
                      </p>
                      {!isDayLocked && search.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            setCustomFoodForm((prev) => ({ ...prev, name: search.trim() }));
                            setShowCustomFood(true);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-accent/45 bg-emerald-accent/10 px-3.5 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add &quot;{search.trim()}&quot; as custom food</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredFoods.map((item) => {
                      const isFav = favoriteFoodIds.includes(item.id);
                      const isExpanded = expandedFoodId === item.id;
                      const scaledCal = Math.round(item.calories * multiplier);
                      const scaledP = Math.round(item.protein * multiplier * 10) / 10;
                      const spec = isExpanded ? parseServingSpec(item) : null;
                      const liveMult = isExpanded ? adjustMultiplier : multiplier;
                      const liveCal = Math.round(item.calories * liveMult);
                      const liveP = Math.round(item.protein * liveMult * 10) / 10;
                      const liveC = Math.round(item.carbs * liveMult * 10) / 10;
                      const liveF = Math.round(item.fat * liveMult * 10) / 10;

                      return (
                        <div key={item.id} className={isExpanded ? 'bg-surface/75' : ''}>
                          <div className="flex min-h-[54px] items-center justify-between gap-2 px-3 py-2">
                            <button
                              type="button"
                              onClick={() => toggleAdjuster(item)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <p className="flex items-center gap-1.5 text-sm font-medium leading-snug text-ink">
                                <span className="truncate">{item.name}</span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 shrink-0 text-ink-muted/70 transition-transform ${
                                    isExpanded ? 'rotate-180 text-emerald-accent' : ''
                                  }`}
                                />
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] leading-snug tabular-nums text-ink-muted">
                                {item.category} · {multiplier !== 1 ? `${multiplier}× ` : ''}
                                {item.servingLabel} · {scaledCal} kcal · {scaledP}g P
                              </p>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleAdjuster(item)}
                                aria-label={`Adjust portion for ${item.name}`}
                                className={`inline-flex h-9 w-8 items-center justify-center rounded-lg cursor-pointer ${
                                  isExpanded
                                    ? 'bg-emerald-accent/15 text-emerald-accent'
                                    : 'text-ink-muted/70 hover:text-ink'
                                }`}
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic(6);
                                  onToggleFavoriteFood(item.id);
                                }}
                                aria-label={isFav ? `Unfavorite ${item.name}` : `Favorite ${item.name}`}
                                className={`inline-flex h-9 w-8 items-center justify-center rounded-lg cursor-pointer ${
                                  isFav ? 'text-amber-accent' : 'text-ink-muted/60 hover:text-ink'
                                }`}
                              >
                                <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={isDayLocked}
                                onClick={() => handleQuickAddFood(item)}
                                aria-label={`Log ${item.name}`}
                                className="inline-flex h-9 min-w-[40px] items-center justify-center rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-2 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Portion Adjuster */}
                          {isExpanded && spec && (
                            <div className="border-t border-hairline/70 px-3.5 py-3 space-y-3 bg-canvas/85">
                              {/* Live macro readout */}
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-mono font-bold tabular-nums text-ink">
                                  {liveCal} kcal
                                </span>
                                <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums text-ink-soft">
                                  <span className="text-emerald-accent font-semibold">P {liveP}g</span>
                                  <span>C {liveC}g</span>
                                  <span>F {liveF}g</span>
                                </div>
                              </div>

                              {/* Multipliers */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {MULTIPLIERS.map((m) => (
                                  <button
                                    key={`adj-${m}`}
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic(6);
                                      setAdjustMultiplier(m);
                                      setAdjustServingLabel('');
                                      if (spec.baseAmount) {
                                        setAdjustCustomGrams(String(Math.round(spec.baseAmount * m)));
                                      }
                                    }}
                                    className={`min-h-[30px] rounded-lg border px-2.5 font-mono text-[11px] font-medium tabular-nums cursor-pointer ${
                                      !adjustServingLabel && Math.abs(adjustMultiplier - m) < 0.01
                                        ? 'border-emerald-accent/60 bg-emerald-accent/15 text-emerald-accent'
                                        : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                                    }`}
                                  >
                                    {m}×
                                  </button>
                                ))}
                              </div>

                              {/* Smart pack / piece / metric presets */}
                              {spec.presets.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {spec.presets.map((p) => {
                                    const active = adjustServingLabel === p.servingLabel;
                                    return (
                                      <button
                                        key={p.label}
                                        type="button"
                                        onClick={() => {
                                          triggerHaptic(6);
                                          setAdjustMultiplier(p.multiplier);
                                          setAdjustServingLabel(p.servingLabel);
                                          if (p.grams != null) {
                                            setAdjustCustomGrams(String(p.grams));
                                          }
                                        }}
                                        className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                                          active
                                            ? 'border-emerald-accent/60 bg-emerald-accent/15 text-emerald-accent'
                                            : 'border-hairline bg-surface text-ink-soft hover:text-ink'
                                        }`}
                                      >
                                        {p.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Exact grams / ml input + Add CTA */}
                              <div className="flex items-center gap-2">
                                {spec.unit && spec.baseAmount ? (
                                  <div className="relative w-32 shrink-0">
                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      min={1}
                                      max={5000}
                                      step="1"
                                      value={adjustCustomGrams}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setAdjustCustomGrams(val);
                                        const num = Number(val);
                                        if (Number.isFinite(num) && num > 0 && spec.baseAmount) {
                                          const m = num / spec.baseAmount;
                                          setAdjustMultiplier(m);
                                          setAdjustServingLabel(`${Math.round(num)}${spec.unit}`);
                                        }
                                      }}
                                      aria-label={`Custom ${spec.unit}`}
                                      className="min-h-[38px] w-full rounded-lg border border-hairline bg-surface pl-3 pr-8 font-mono text-xs tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                                    />
                                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink-muted">
                                      {spec.unit}
                                    </span>
                                  </div>
                                ) : null}

                                <button
                                  type="button"
                                  disabled={isDayLocked}
                                  onClick={() => {
                                    logFoodWithPortion(
                                      item,
                                      adjustMultiplier,
                                      adjustServingLabel || undefined,
                                    );
                                    setExpandedFoodId(null);
                                  }}
                                  className="min-h-[38px] flex-1 rounded-lg bg-emerald-cta px-3 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer capitalize whitespace-nowrap"
                                >
                                  Add to {activeMeal}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {matchingFoods.length > filteredFoods.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 80)}
                    className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas text-xs font-semibold text-emerald-accent hover:border-emerald-accent/50 hover:bg-surface-raised cursor-pointer"
                  >
                    Show more ({matchingFoods.length - filteredFoods.length} left)
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'supplements' && (
            <div className="space-y-5">
              {/* Creatine Streak slim card */}
              <div className="rounded-xl border border-hairline bg-canvas p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-ink-muted">Creatine consistency</p>
                    <p className="mt-1 flex items-center gap-2 text-2xl font-bold tabular-nums text-emerald-accent">
                      <Flame className="h-5 w-5" />
                      <span>{creatineStreak.streak}d streak</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {creatineStreak.last7.map((d) => (
                      <div
                        key={d.dateKey}
                        title={d.dateKey}
                        className={`flex h-7 w-7 items-center justify-center rounded-md border font-mono text-[10px] font-medium ${
                          d.done
                            ? 'border-emerald-accent/60 bg-emerald-accent/15 text-emerald-accent'
                            : 'border-hairline bg-surface text-ink-muted'
                        }`}
                      >
                        {d.label}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Protein Powders */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Protein Powders
                  </h3>
                </div>
                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas/60">
                  {proteinSupps.map((s) => {
                    const checked = dayState.supplementsDone.includes(s.id);
                    return (
                      <div key={s.id} className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2">
                        <button
                          type="button"
                          disabled={isDayLocked}
                          onClick={() => {
                            triggerHaptic(10);
                            onToggleSupplement(s.id);
                          }}
                          className={`flex flex-1 items-center gap-3 text-left min-w-0 ${isDayLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? 'border-emerald-accent bg-emerald-cta text-on-accent'
                                : 'border-hairline bg-surface text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium leading-snug ${checked ? 'text-ink' : 'text-ink/85'}`}>
                              {s.name}
                            </p>
                            <p className="text-[11px] leading-snug text-ink-muted">{s.note}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onHideSupplement(s.id)}
                          aria-label={`Hide ${s.name}`}
                          title="Hide from checklist"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted/50 hover:text-ink cursor-pointer shrink-0"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Daily Recovery Supplements */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Daily Recovery &amp; Wellness
                </h3>
                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas/60">
                  {recoverySupps.map((s) => {
                    const checked = dayState.supplementsDone.includes(s.id);
                    return (
                      <div key={s.id} className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2">
                        <button
                          type="button"
                          disabled={isDayLocked}
                          onClick={() => {
                            triggerHaptic(10);
                            onToggleSupplement(s.id);
                          }}
                          className={`flex flex-1 items-center gap-3 text-left min-w-0 ${isDayLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? 'border-emerald-accent bg-emerald-cta text-on-accent'
                                : 'border-hairline bg-surface text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium leading-snug ${checked ? 'text-ink' : 'text-ink/85'}`}>
                              {s.name}
                            </p>
                            <p className="text-[11px] leading-snug text-ink-muted">{s.note}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onHideSupplement(s.id)}
                          aria-label={`Hide ${s.name}`}
                          title="Hide from checklist"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted/50 hover:text-ink cursor-pointer shrink-0"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Add custom / Restore hidden */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomSupp((v) => !v)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3.5 text-xs font-medium text-emerald-accent hover:bg-surface-raised cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add custom supplement</span>
                </button>
                {hiddenSupplementIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onRestoreHiddenSupplements}
                    className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore hidden ({hiddenSupplementIds.length})</span>
                  </button>
                )}
              </div>

              {showCustomSupp && (
                <form
                  onSubmit={handleSubmitCustomSupp}
                  className="rounded-xl border border-emerald-accent/35 bg-canvas p-4 space-y-2.5"
                >
                  <input
                    type="text"
                    required
                    value={suppName}
                    onChange={(e) => setSuppName(e.target.value)}
                    placeholder="Supplement name (e.g. L-Theanine)"
                    className="min-h-[40px] w-full rounded-lg border border-hairline bg-surface px-3 text-sm text-ink"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={suppCat}
                      onChange={(e) => setSuppCat(e.target.value as 'protein' | 'recovery')}
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="protein">Protein powder</option>
                      <option value="recovery">Recovery / Vitamin</option>
                    </select>
                    <input
                      type="text"
                      value={suppNote}
                      onChange={(e) => setSuppNote(e.target.value)}
                      placeholder="Short note (optional)"
                      className="min-h-[40px] rounded-lg border border-hairline bg-surface px-3 text-xs text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-lg bg-emerald-cta text-xs font-semibold text-on-accent cursor-pointer"
                  >
                    Save supplement
                  </button>
                </form>
              )}

              <p className="text-[11px] leading-relaxed text-ink-muted">
                Wellness tracking only — follow product label directions and consult a healthcare professional before starting new supplements.
              </p>
            </div>
          )}

          {tab === 'water' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-hairline bg-canvas p-5 text-center">
                <Droplets
                  className={`mx-auto h-7 w-7 ${wPct >= 100 ? 'text-emerald-accent' : 'text-ink-muted'}`}
                />
                <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums text-ink">
                  {(waterMl / 1000).toFixed(2).replace(/\.00$/, '')}
                  <span className="ml-1 text-base font-medium text-ink-muted">
                    / {(wTarget / 1000).toFixed(1)} L
                  </span>
                </p>
                <p className="mt-1 text-xs font-semibold tabular-nums text-emerald-accent">{wPct}% of daily target</p>
                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                      wPct >= 100 ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.45)]' : 'bg-emerald-cta'
                    }`}
                    style={{ width: `${wPct}%` }}
                  />
                </div>
              </div>

              {!isDayLocked && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { label: '-250 ml', delta: -250, subtle: true },
                    { label: '+250 ml', delta: 250, subtle: false },
                    { label: '+500 ml', delta: 500, subtle: false },
                    { label: '+1000 ml', delta: 1000, subtle: false },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => onChangeWater(btn.delta)}
                      className={`min-h-[48px] inline-flex items-center justify-center gap-1 rounded-xl border text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                        btn.subtle
                          ? 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                          : 'border-emerald-accent/45 bg-emerald-accent/10 text-emerald-accent hover:bg-emerald-accent/20'
                      }`}
                    >
                      {btn.delta < 0 ? <Minus className="h-3.5 w-3.5" /> : null}
                      <span>{btn.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
