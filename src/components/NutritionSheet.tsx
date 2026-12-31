import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Droplets,
  EyeOff,
  Flame,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Search,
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
import { computeCreatineStreak, matchesMultiWordQuery } from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';

export type NutritionSheetTab = 'food' | 'supplements' | 'water';

interface Props {
  open: boolean;
  initialTab?: NutritionSheetTab;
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
}

const MEAL_SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

const MULTIPLIERS = [0.5, 1, 1.5, 2];

const getDefaultMealSlot = (): MealSlot => {
  const hr = new Date().getHours();
  if (hr < 11) return 'breakfast';
  if (hr < 17) return 'lunch';
  return 'dinner';
};

export const NutritionSheet: React.FC<Props> = ({
  open,
  initialTab = 'food',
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
}) => {
  const [tab, setTab] = useState<NutritionSheetTab>(initialTab);
  const [activeMeal, setActiveMeal] = useState<MealSlot>(getDefaultMealSlot);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | 'Favorites' | 'Recent' | FoodCategory>('All');
  const [multiplier, setMultiplier] = useState<number>(1);
  const [visibleCount, setVisibleCount] = useState<number>(60);
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [showComboSave, setShowComboSave] = useState(false);
  const [comboName, setComboName] = useState('');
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

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setActiveMeal(getDefaultMealSlot());
    }
  }, [open, initialTab]);

  const allFoods = useMemo(
    () => [...customFoods, ...FOOD_DATABASE],
    [customFoods],
  );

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

  React.useEffect(() => {
    setVisibleCount(search.trim() ? 120 : 60);
  }, [search, catFilter]);

  const matchingFoods = useMemo(() => {
    const favSet = new Set(favoriteFoodIds);
    const recSet = new Set(recentFoodIds);

    return allFoods.filter((item) => {
      if (catFilter === 'Favorites' && !favSet.has(item.id)) return false;
      if (catFilter === 'Recent' && !recSet.has(item.id)) return false;
      if (
        catFilter !== 'All' &&
        catFilter !== 'Favorites' &&
        catFilter !== 'Recent' &&
        item.category !== catFilter
      ) {
        return false;
      }
      if (!search.trim()) return true;
      return matchesMultiWordQuery(
        search,
        item.name,
        item.category,
        item.servingLabel,
        ...(item.aliases ?? []),
      );
    });
  }, [allFoods, search, catFilter, favoriteFoodIds, recentFoodIds]);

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

  const handleQuickAddFood = (item: FoodItem) => {
    triggerHaptic(10);
    onAddFoodEntry({
      foodId: item.id,
      name: item.name,
      category: item.category,
      meal: activeMeal,
      servingLabel: item.servingLabel,
      multiplier,
      calories: Math.round(item.calories * multiplier),
      protein: Math.round(item.protein * multiplier * 10) / 10,
      carbs: Math.round(item.carbs * multiplier * 10) / 10,
      fat: Math.round(item.fat * multiplier * 10) / 10,
    });
    onNotify(`Logged ${item.name} (${multiplier}×)`, 'success');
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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="flex w-full max-w-2xl max-h-[92dvh] flex-col rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card pb-safe sm:pb-0 animate-sheet-in overflow-hidden">
        {/* Top drag bar + header */}
        <div className="shrink-0 border-b border-[#232332] px-5 pt-3 pb-3.5 sm:pt-4">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-[#F4F4F6]">Nutrition &amp; Stack</h2>
                {isDayLocked && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#232332] bg-[#0A0A0F] px-2 py-0.5 text-[11px] font-medium text-[#F59E0B] shrink-0">
                    <Lock className="h-3 w-3" />
                    <span>Locked · Past day</span>
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0]">
                {isDayLocked ? 'Past days are read-only after midnight.' : 'Log Breakfast, Lunch & Dinner · Snacks optional'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close nutrition sheet"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 3-tab segmented switch */}
          <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
            {([
              { id: 'food', label: 'Food Log' },
              { id: 'supplements', label: `Supplements (${dayState.supplementsDone.length})` },
              { id: 'water', label: 'Water' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === t.id ? 'bg-[#1B1B26] text-[#00E5A0]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable sheet body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {tab === 'food' && (
            <>
              {/* Macro summary bars */}
              <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#8E8EA0]">{isDayLocked ? `Intake (${dateKey})` : `Today's intake`}</p>
                    <p className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums text-[#F4F4F6]">
                      {totals.calories.toLocaleString()}
                      <span className="ml-1 text-xs font-medium text-[#8E8EA0]">/ {calTarget} kcal</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#8E8EA0]">Remaining</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#00E5A0]">
                      {Math.max(0, calTarget - totals.calories)} kcal
                    </p>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#14141C]">
                  <div
                    className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-500 ease-out"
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
                        <span className="text-[#8E8EA0]">{m.label}</span>
                        <span className="font-semibold tabular-nums text-[#F4F4F6]">
                          {m.val}/{m.tgt}g
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#14141C]">
                        <div
                          className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-500 ease-out"
                          style={{ width: `${m.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Meal slot tabs + quick actions */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
                  {MEAL_SLOTS.map((m) => {
                    const hasEntry = mealSlotLogged[m.id];
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActiveMeal(m.id)}
                        className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 sm:px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          activeMeal === m.id ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <span>{m.label}</span>
                        {hasEntry && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[#00E5A0] shrink-0"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {!isDayLocked && (
                  <div className="flex items-center gap-1.5">
                    {hasYesterday && (
                      <button
                        type="button"
                        onClick={() => {
                          onCopyYesterdayMeals();
                          triggerHaptic(12);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 text-xs text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5 text-[#00E5A0]" />
                        <span>Yesterday</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCustomFood((v) => !v)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 text-xs font-medium text-[#00E5A0] hover:bg-[#1B1B26] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Custom</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Logged entries for selected meal */}
              {mealEntries.length > 0 && (
                <div className="rounded-xl border border-[#232332] bg-[#0A0A0F]/60 px-3.5 py-2">
                  <div className="flex items-center justify-between py-1 text-[11px] text-[#8E8EA0]">
                    <span className="capitalize font-medium text-[#F4F4F6]">
                      {activeMeal} logged ({mealEntries.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowComboSave((v) => !v)}
                      className="inline-flex items-center gap-1 text-[#00E5A0] hover:underline cursor-pointer"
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
                        className="min-h-[38px] flex-1 rounded-lg border border-[#232332] bg-[#14141C] px-3 text-xs text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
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
                        className="min-h-[38px] rounded-lg bg-[#00E5A0] px-3 text-xs font-semibold text-[#0A0A0F] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-[#232332]">
                    {mealEntries.map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-snug text-[#F4F4F6]">
                            {entry.name}
                            {entry.multiplier !== 1 ? (
                              <span className="ml-1.5 font-mono text-xs text-[#00E5A0]">
                                {entry.multiplier}×
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] leading-snug tabular-nums text-[#8E8EA0]">
                            {entry.calories} kcal · P {entry.protein}g · C {entry.carbs}g · F {entry.fat}g
                          </p>
                        </div>
                        {!isDayLocked && (
                          <button
                            type="button"
                            onClick={() => onRemoveFoodEntry(entry.id)}
                            aria-label={`Remove ${entry.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8E8EA0] hover:text-[#F59E0B] cursor-pointer shrink-0"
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
                  <p className="text-[11px] font-medium text-[#8E8EA0]">Saved combos · 1-tap log to {activeMeal}</p>
                  <div className="flex flex-wrap gap-2">
                    {mealCombos.map((combo) => (
                      <div
                        key={combo.id}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] pl-3 pr-1 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onLogCombo(combo, activeMeal);
                            onNotify(`Logged combo "${combo.name}"`, 'success');
                          }}
                          className="text-xs font-medium text-[#F4F4F6] hover:text-[#00E5A0] cursor-pointer"
                        >
                          {combo.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCombo(combo.id)}
                          aria-label={`Delete combo ${combo.name}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#8E8EA0] hover:text-[#F59E0B] cursor-pointer"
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
                  className="rounded-xl border border-[#00E5A0]/35 bg-[#0A0A0F] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#F4F4F6]">Add custom food</p>
                    <button
                      type="button"
                      onClick={() => setShowCustomFood(false)}
                      className="text-xs text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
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
                    className="min-h-[40px] w-full rounded-lg border border-[#232332] bg-[#14141C] px-3 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2.5 text-xs text-[#F4F4F6]"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-3 text-xs text-[#F4F4F6]"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2 font-mono text-xs text-[#F4F4F6]"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2 font-mono text-xs text-[#F4F4F6]"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2 font-mono text-xs text-[#F4F4F6]"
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
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2 font-mono text-xs text-[#F4F4F6]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-lg bg-[#00E5A0] text-xs font-semibold text-[#0A0A0F] cursor-pointer"
                  >
                    Save to local food library
                  </button>
                </form>
              )}

              {/* Search + Portion multiplier + Category strip */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8EA0]" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={`Search ${allFoods.length}+ foods (McD, Domino's, vada pav, misal...)`}
                      className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] pl-9 pr-3 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto items-center rounded-xl border border-[#232332] bg-[#0A0A0F] p-1 shrink-0">
                    {MULTIPLIERS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMultiplier(m)}
                        className={`min-h-[34px] rounded-lg px-2.5 font-mono text-xs font-medium tabular-nums cursor-pointer ${
                          multiplier === m ? 'bg-[#1B1B26] text-[#00E5A0]' : 'text-[#8E8EA0]'
                        }`}
                      >
                        {m}×
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {(['All', 'Favorites', 'Recent', ...FOOD_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatFilter(cat)}
                      className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        catFilter === cat
                          ? 'border-[#00E5A0]/60 bg-[#00E5A0]/12 text-[#00E5A0]'
                          : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums text-[#8E8EA0]">
                  <span>
                    Showing {filteredFoods.length} of {matchingFoods.length} {catFilter === 'All' ? 'foods' : `${catFilter.toLowerCase()} items`}
                  </span>
                  {search.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="text-[#00E5A0] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Dense obsidian rows — zero food emojis */}
                <div className="divide-y divide-[#232332] rounded-xl border border-[#232332] bg-[#0A0A0F]/60">
                  {filteredFoods.length === 0 ? (
                    <p className="p-5 text-center text-xs text-[#8E8EA0]">
                      No matching foods found. Try &quot;vada pav&quot;, &quot;misal&quot;, &quot;domino&quot;, &quot;mcspicy&quot;, or add a custom dish.
                    </p>
                  ) : (
                    filteredFoods.map((item) => {
                      const isFav = favoriteFoodIds.includes(item.id);
                      const scaledCal = Math.round(item.calories * multiplier);
                      const scaledP = Math.round(item.protein * multiplier * 10) / 10;
                      return (
                        <div
                          key={item.id}
                          className="flex min-h-[54px] items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium leading-snug text-[#F4F4F6]">
                              {item.name}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] leading-snug tabular-nums text-[#8E8EA0]">
                              {item.category} · {multiplier !== 1 ? `${multiplier}× ` : ''}
                              {item.servingLabel} · {scaledCal} kcal · {scaledP}g P
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleFavoriteFood(item.id)}
                              aria-label={isFav ? `Unfavorite ${item.name}` : `Favorite ${item.name}`}
                              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                                isFav ? 'text-[#F59E0B]' : 'text-[#8E8EA0]/60 hover:text-[#F4F4F6]'
                              }`}
                            >
                              <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              disabled={isDayLocked}
                              onClick={() => handleQuickAddFood(item)}
                              aria-label={`Log ${item.name}`}
                              className="inline-flex h-9 min-w-[44px] items-center justify-center rounded-lg border border-[#00E5A0]/40 bg-[#00E5A0]/10 px-2.5 text-xs font-semibold text-[#00E5A0] hover:bg-[#00E5A0]/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {matchingFoods.length > filteredFoods.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 80)}
                    className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] text-xs font-semibold text-[#00E5A0] hover:border-[#00E5A0]/50 hover:bg-[#1B1B26] cursor-pointer"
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
              <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#8E8EA0]">Creatine consistency</p>
                    <p className="mt-1 flex items-center gap-2 text-2xl font-bold tabular-nums text-[#00E5A0]">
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
                            ? 'border-[#00E5A0]/60 bg-[#00E5A0]/15 text-[#00E5A0]'
                            : 'border-[#232332] bg-[#14141C] text-[#8E8EA0]'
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
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8E8EA0]">
                    Protein Powders
                  </h3>
                </div>
                <div className="divide-y divide-[#232332] rounded-xl border border-[#232332] bg-[#0A0A0F]/60">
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
                                ? 'border-[#00E5A0] bg-[#00E5A0] text-[#0A0A0F]'
                                : 'border-[#232332] bg-[#14141C] text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium leading-snug ${checked ? 'text-[#F4F4F6]' : 'text-[#F4F4F6]/85'}`}>
                              {s.name}
                            </p>
                            <p className="text-[11px] leading-snug text-[#8E8EA0]">{s.note}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onHideSupplement(s.id)}
                          aria-label={`Hide ${s.name}`}
                          title="Hide from checklist"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E8EA0]/50 hover:text-[#F4F4F6] cursor-pointer shrink-0"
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
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8E8EA0]">
                  Daily Recovery &amp; Wellness
                </h3>
                <div className="divide-y divide-[#232332] rounded-xl border border-[#232332] bg-[#0A0A0F]/60">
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
                                ? 'border-[#00E5A0] bg-[#00E5A0] text-[#0A0A0F]'
                                : 'border-[#232332] bg-[#14141C] text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium leading-snug ${checked ? 'text-[#F4F4F6]' : 'text-[#F4F4F6]/85'}`}>
                              {s.name}
                            </p>
                            <p className="text-[11px] leading-snug text-[#8E8EA0]">{s.note}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onHideSupplement(s.id)}
                          aria-label={`Hide ${s.name}`}
                          title="Hide from checklist"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E8EA0]/50 hover:text-[#F4F4F6] cursor-pointer shrink-0"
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-xs font-medium text-[#00E5A0] hover:bg-[#1B1B26] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add custom supplement</span>
                </button>
                {hiddenSupplementIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onRestoreHiddenSupplements}
                    className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore hidden ({hiddenSupplementIds.length})</span>
                  </button>
                )}
              </div>

              {showCustomSupp && (
                <form
                  onSubmit={handleSubmitCustomSupp}
                  className="rounded-xl border border-[#00E5A0]/35 bg-[#0A0A0F] p-4 space-y-2.5"
                >
                  <input
                    type="text"
                    required
                    value={suppName}
                    onChange={(e) => setSuppName(e.target.value)}
                    placeholder="Supplement name (e.g. L-Theanine)"
                    className="min-h-[40px] w-full rounded-lg border border-[#232332] bg-[#14141C] px-3 text-sm text-[#F4F4F6]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={suppCat}
                      onChange={(e) => setSuppCat(e.target.value as 'protein' | 'recovery')}
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-2.5 text-xs text-[#F4F4F6]"
                    >
                      <option value="protein">Protein powder</option>
                      <option value="recovery">Recovery / Vitamin</option>
                    </select>
                    <input
                      type="text"
                      value={suppNote}
                      onChange={(e) => setSuppNote(e.target.value)}
                      placeholder="Short note (optional)"
                      className="min-h-[40px] rounded-lg border border-[#232332] bg-[#14141C] px-3 text-xs text-[#F4F4F6]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-lg bg-[#00E5A0] text-xs font-semibold text-[#0A0A0F] cursor-pointer"
                  >
                    Save supplement
                  </button>
                </form>
              )}

              <p className="text-[11px] leading-relaxed text-[#8E8EA0]">
                Wellness tracking only — follow product label directions and consult a healthcare professional before starting new supplements.
              </p>
            </div>
          )}

          {tab === 'water' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-5 text-center">
                <Droplets
                  className={`mx-auto h-7 w-7 ${wPct >= 100 ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'}`}
                />
                <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums text-[#F4F4F6]">
                  {(waterMl / 1000).toFixed(2).replace(/\.00$/, '')}
                  <span className="ml-1 text-base font-medium text-[#8E8EA0]">
                    / {(wTarget / 1000).toFixed(1)} L
                  </span>
                </p>
                <p className="mt-1 text-xs font-semibold tabular-nums text-[#00E5A0]">{wPct}% of daily target</p>
                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#14141C]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                      wPct >= 100 ? 'bg-[#00E5A0] shadow-[0_0_12px_rgba(0,229,160,0.45)]' : 'bg-[#00E5A0]'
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
                          ? 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                          : 'border-[#00E5A0]/45 bg-[#00E5A0]/10 text-[#00E5A0] hover:bg-[#00E5A0]/20'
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
