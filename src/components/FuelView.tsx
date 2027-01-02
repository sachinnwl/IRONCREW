import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  Beef,
  Bell,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Droplets,
  Flame,
  Layers,
  LayoutList,
  Minus,
  Moon,
  Pill,
  Plus,
  RotateCcw,
  Scale,
  ScanBarcode,
  Sun,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  FoodLogEntry,
  MealSlot,
  NutritionDayState,
  UserSettings,
} from '../types';
import { FOOD_DATABASE } from '../data/foods';
import { computeBodyPlan } from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';
import {
  getDefaultMealSlot,
  getMealSchedule,
  getMissedMealSlotsForNow,
} from '../lib/mealWindows';
import type { DailyIntake } from './DailyTargetsCard';
import type { NutritionSheetTab } from './NutritionSheet';

interface Props {
  settings: UserSettings;
  todayIntake: DailyIntake;
  todayNutrition: NutritionDayState;
  caloriesLogged: number;
  carbsLogged: number;
  fatLogged: number;
  missingMainMeals: MealSlot[];
  yesterdayEntries?: FoodLogEntry[];
  onChangeWater: (deltaMl: number) => void;
  onRemoveFoodEntry: (entryId: string) => void;
  onRepeatYesterdaySlot?: (slot: MealSlot) => void;
  onOpenNutrition: (initialTab?: NutritionSheetTab, mealSlot?: MealSlot) => void;
  onOpenBodyProfile: () => void;
  onOpenScanner?: (mealSlot?: MealSlot) => void;
  onOpenRecipes?: (mealSlot?: MealSlot) => void;
}

const MEAL_META: {
  id: MealSlot;
  label: string;
  hint: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'breakfast', label: 'Breakfast', hint: 'Morning fuel', Icon: Coffee },
  { id: 'lunch', label: 'Lunch', hint: 'Midday protein & carbs', Icon: Sun },
  { id: 'dinner', label: 'Dinner', hint: 'Recovery meal', Icon: Moon },
  { id: 'snacks', label: 'Snacks', hint: 'Optional extras', Icon: Apple },
];

const FUEL_VIEW_MODE_KEY = 'ironcrew_fuel_view_mode';

export const FuelView: React.FC<Props> = ({
  settings,
  todayIntake,
  todayNutrition,
  caloriesLogged,
  carbsLogged,
  fatLogged,
  missingMainMeals,
  yesterdayEntries = [],
  onChangeWater,
  onRemoveFoodEntry,
  onRepeatYesterdaySlot,
  onOpenNutrition,
  onOpenBodyProfile,
  onOpenScanner,
  onOpenRecipes,
}) => {
  const waterTargetMl = settings.waterTargetMl ?? 3500;
  const calorieTarget = settings.calorieTarget ?? 2200;
  const proteinTargetG = settings.proteinTargetG ?? 150;
  const carbsTargetG = settings.carbsTargetG ?? 240;
  const fatTargetG = settings.fatTargetG ?? 70;

  const waterPct = Math.min(100, Math.round((todayIntake.waterMl / Math.max(1, waterTargetMl)) * 100));
  const calPct = Math.min(100, Math.round((caloriesLogged / Math.max(1, calorieTarget)) * 100));
  const calRemaining = Math.max(0, calorieTarget - caloriesLogged);
  const calOver = Math.max(0, caloriesLogged - calorieTarget);
  const waterL = (todayIntake.waterMl / 1000).toFixed(2).replace(/\.00$/, '');
  const waterTargetL = (waterTargetMl / 1000).toFixed(1);
  const waterDone = todayIntake.waterMl >= waterTargetMl;
  const mealsDone = missingMainMeals.length === 0;

  const bodyPlan = useMemo(() => {
    if (!settings.heightCm || !settings.weightKg) return null;
    return computeBodyPlan({
      heightCm: settings.heightCm,
      weightKg: settings.weightKg,
      age: settings.age ?? 26,
      sex: settings.sex ?? 'male',
      activityLevel: settings.activityLevel ?? 'moderate',
      fitnessGoal: settings.fitnessGoal,
      buildTarget: settings.buildTarget,
    });
  }, [settings]);

  const entriesByMeal = useMemo(() => {
    const grouped: Record<MealSlot, typeof todayNutrition.entries> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snacks: [],
    };
    for (const entry of todayNutrition.entries) {
      grouped[entry.meal].push(entry);
    }
    return grouped;
  }, [todayNutrition.entries]);

  const macros = [
    {
      label: 'Protein',
      value: todayIntake.proteinG,
      target: proteinTargetG,
      unit: 'g',
      pct: Math.min(100, Math.round((todayIntake.proteinG / Math.max(1, proteinTargetG)) * 100)),
      barClass: 'bg-emerald-cta',
      textClass: 'text-emerald-accent',
    },
    {
      label: 'Carbs',
      value: carbsLogged,
      target: carbsTargetG,
      unit: 'g',
      pct: Math.min(100, Math.round((carbsLogged / Math.max(1, carbsTargetG)) * 100)),
      barClass: 'bg-[#60A5FA]/85',
      textClass: 'text-ink',
    },
    {
      label: 'Fat',
      value: fatLogged,
      target: fatTargetG,
      unit: 'g',
      pct: Math.min(100, Math.round((fatLogged / Math.max(1, fatTargetG)) * 100)),
      barClass: 'bg-amber-accent/85',
      textClass: 'text-ink',
    },
  ];

  const [dismissedMissedSlots, setDismissedMissedSlots] = useState<MealSlot[]>([]);
  const missedMeals = useMemo(() => {
    if (settings.mealWindowAlertsEnabled === false) return [];
    return getMissedMealSlotsForNow(
      todayNutrition.entries,
      Boolean(settings.snackAlertEnabled),
    ).filter((slot) => !dismissedMissedSlots.includes(slot));
  }, [
    todayNutrition.entries,
    settings.mealWindowAlertsEnabled,
    settings.snackAlertEnabled,
    dismissedMissedSlots,
  ]);
  const [mealViewMode, setMealViewMode] = useState<'deck' | 'list'>(() => {
    try {
      return localStorage.getItem(FUEL_VIEW_MODE_KEY) === 'list' ? 'list' : 'deck';
    } catch {
      return 'deck';
    }
  });
  const [activeMealIndex, setActiveMealIndex] = useState<number>(() => {
    const slot = getDefaultMealSlot();
    const idx = MEAL_META.findIndex((m) => m.id === slot);
    return idx >= 0 ? idx : 0;
  });
  const deckScrollRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);

  const setAndPersistMealViewMode = (mode: 'deck' | 'list') => {
    triggerHaptic(6);
    setMealViewMode(mode);
    try {
      localStorage.setItem(FUEL_VIEW_MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  };

  const scrollToMealCard = useCallback((idx: number, behavior: ScrollBehavior = 'smooth') => {
    const clamped = Math.max(0, Math.min(MEAL_META.length - 1, idx));
    setActiveMealIndex(clamped);
    const container = deckScrollRef.current;
    const card = cardRefs.current[clamped];
    if (!container || !card) return;
    const targetLeft = Math.max(0, card.offsetLeft - (container.clientWidth - card.offsetWidth) / 2);
    container.scrollTo({ left: targetLeft, behavior });
  }, []);

  const handleDeckScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = deckScrollRef.current;
      if (!container) return;
      const center = container.scrollLeft + container.clientWidth / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < MEAL_META.length; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        const elCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(center - elCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      setActiveMealIndex((prev) => (prev === bestIdx ? prev : bestIdx));
    });
  }, []);

  useEffect(() => {
    if (mealViewMode === 'deck') {
      const id = window.requestAnimationFrame(() => {
        scrollToMealCard(activeMealIndex, 'auto');
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
    // Only re-center when switching into deck mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mealViewMode]);

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
    },
    [],
  );

  const handleWater = (delta: number) => {
    triggerHaptic(10);
    onChangeWater(delta);
  };

  const renderMealCard = (slot: (typeof MEAL_META)[number], isDeck: boolean) => {
    const entries = entriesByMeal[slot.id];
    const yCount = yesterdayEntries.filter((e) => e.meal === slot.id).length;
    const slotCal = Math.round(entries.reduce((s, e) => s + e.calories, 0));
    const slotPro = Math.round(entries.reduce((s, e) => s + e.protein, 0));
    const slotCarbs = Math.round(entries.reduce((s, e) => s + e.carbs, 0));
    const slotFat = Math.round(entries.reduce((s, e) => s + e.fat, 0));
    const slotPct = Math.min(100, Math.round((slotCal / Math.max(1, calorieTarget)) * 100));
    const isMain = slot.id !== 'snacks';
    const done = entries.length > 0;
    const Icon = slot.Icon;

    return (
      <div
        className={`rounded-2xl border bg-surface obsidian-card p-4 flex flex-col gap-3 h-full ${
          done && isMain ? 'border-emerald-accent/35' : 'border-hairline'
        }`}
      >
        {/* Card Header */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                done && isMain
                  ? 'border-emerald-accent/40 bg-emerald-accent/12 text-emerald-accent'
                  : 'border-hairline bg-canvas text-ink-muted'
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="text-sm font-semibold text-ink">{slot.label}</h4>
                {done && isMain && (
                  <Check className="h-3.5 w-3.5 text-emerald-accent shrink-0" />
                )}
              </div>
              <p className="text-[11px] tabular-nums text-ink-muted truncate">
                {done
                  ? `${slotCal} kcal · ${slotPro}g P`
                  : slot.hint}
              </p>
            </div>
          </div>

          {done ? (
            <div className="text-right shrink-0">
              <p className="font-mono text-sm font-bold tabular-nums text-ink leading-tight">
                {slotCal}
                <span className="ml-0.5 text-[10px] font-normal text-ink-muted">kcal</span>
              </p>
              <p className="font-mono text-[10px] tabular-nums text-emerald-accent leading-tight">
                {slotPct}% of goal
              </p>
            </div>
          ) : (
            <div className="text-right shrink-0">
              <p className="font-mono text-sm font-semibold tabular-nums text-ink-muted leading-tight">
                0
                <span className="ml-0.5 text-[10px] font-normal">kcal</span>
              </p>
              <p className="font-mono text-[10px] tabular-nums text-ink-muted leading-tight">
                {isMain ? 'Main meal' : 'Optional'}
              </p>
            </div>
          )}
        </div>

        {/* Logged Items or Clean Empty State */}
        {entries.length > 0 ? (
          <>
            <ul className={`divide-y divide-hairline border-t border-hairline ${isDeck ? 'max-h-[210px] overflow-y-auto no-scrollbar' : ''}`}>
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">
                      {entry.name}
                      {entry.multiplier !== 1 && (
                        <span className="ml-1 font-mono text-[10px] text-ink-muted">
                          ×{entry.multiplier}
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[10px] tabular-nums text-ink-muted">
                      {Math.round(entry.calories)} kcal · {Math.round(entry.protein)}g P · {Math.round(entry.carbs)}g C · {Math.round(entry.fat)}g F
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onRemoveFoodEntry(entry.id);
                    }}
                    aria-label={`Remove ${entry.name}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-danger-accent cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            {/* Meal Macro Footer + Quick Add */}
            <div className="mt-auto pt-2 border-t border-hairline flex items-center justify-between gap-2">
              <p className="font-mono text-[10.5px] tabular-nums text-ink-muted truncate">
                {slotPro}g P · {slotCarbs}g C · {slotFat}g F
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenScanner && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onOpenScanner(slot.id);
                    }}
                    aria-label={`Scan food for ${slot.label}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-canvas text-ink-muted hover:border-emerald-accent/50 hover:text-emerald-accent cursor-pointer"
                  >
                    <ScanBarcode className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onOpenNutrition('food', slot.id);
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-accent/35 bg-emerald-accent/10 px-2.5 text-xs font-medium text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className={`rounded-xl border border-dashed border-hairline bg-canvas/55 px-3.5 py-3.5 flex flex-col gap-2.5 ${isDeck ? 'mt-auto' : ''}`}>
            <p className="text-xs text-ink-muted">
              Nothing logged for {slot.label.toLowerCase()} yet.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onOpenNutrition('food', slot.id);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-cta px-3 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log {slot.label}</span>
              </button>
              {onOpenScanner && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onOpenScanner(slot.id);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink hover:border-emerald-accent/45 hover:text-emerald-accent cursor-pointer whitespace-nowrap"
                >
                  <ScanBarcode className="h-3.5 w-3.5 text-emerald-accent" />
                  <span>Scan</span>
                </button>
              )}
              {yCount > 0 && onRepeatYesterdaySlot && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic([10, 14, 16]);
                    onRepeatYesterdaySlot(slot.id);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-soft hover:border-emerald-accent/45 hover:text-emerald-accent cursor-pointer whitespace-nowrap"
                  title={`Repeat yesterday's ${slot.label.toLowerCase()} (${yCount} items)`}
                >
                  <RotateCcw className="h-3 w-3 text-emerald-accent" />
                  <span>Yesterday</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hero Fuel & Hydration Card */}
      <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-4 sm:p-5 space-y-4">
        {/* Top Eyebrow Row — single crisp line, never squeezed */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-emerald-accent whitespace-nowrap">
            Daily nutrition &amp; hydration
          </p>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenBodyProfile();
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-2.5 text-[11px] font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Scale className="h-3.5 w-3.5 text-emerald-accent" />
            <span>{bodyPlan ? 'Targets' : 'BMI targets'}</span>
          </button>
        </div>

        {/* Calorie Showcase + Progress Ring */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h2 className="font-mono text-4xl font-bold leading-none tracking-tight tabular-nums text-ink">
                {caloriesLogged.toLocaleString('en-US')}
              </h2>
              <span className="font-mono text-xs tabular-nums text-ink-muted whitespace-nowrap">
                / {calorieTarget.toLocaleString('en-US')} kcal
              </span>
            </div>
            <p className="text-xs font-medium tabular-nums text-ink-soft">
              {calOver > 0
                ? `${calOver.toLocaleString('en-US')} kcal over target`
                : `${calRemaining.toLocaleString('en-US')} kcal remaining`}
            </p>
            {bodyPlan && (
              <p className="text-[11px] tabular-nums text-ink-muted">
                BMI {bodyPlan.bmi.toFixed(1)} · Goal {bodyPlan.idealWeightKg} kg
              </p>
            )}
          </div>

          {/* Crisp Circular Calorie Progress Ring */}
          <div
            className="relative flex h-[74px] w-[74px] shrink-0 items-center justify-center"
            aria-label={`${calPct}% of daily calorie target`}
          >
            <svg viewBox="0 0 74 74" className="h-full w-full -rotate-90">
              <circle
                cx="37"
                cy="37"
                r="31"
                fill="none"
                strokeWidth="6.5"
                className="stroke-surface-raised"
              />
              <circle
                cx="37"
                cy="37"
                r="31"
                fill="none"
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 31}
                strokeDashoffset={2 * Math.PI * 31 * (1 - calPct / 100)}
                className={`transition-[stroke-dashoffset] duration-500 ease-out ${
                  calOver > 0
                    ? 'stroke-amber-accent'
                    : mealsDone
                      ? 'stroke-emerald-cta'
                      : 'stroke-emerald-accent'
                }`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
              <span className="font-mono text-sm font-bold tabular-nums text-ink">
                {calPct}%
              </span>
              <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-ink-muted">
                kcal
              </span>
            </div>
          </div>
        </div>

        {/* Protein / Carbs / Fat Strip */}
        <div className="grid grid-cols-3 gap-2">
          {macros.map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-hairline/75 bg-canvas/65 px-2.5 py-2 space-y-1"
            >
              <p className="text-[11px] font-medium text-ink-muted leading-tight">{m.label}</p>
              <p className={`font-mono text-xs font-bold tabular-nums leading-tight whitespace-nowrap ${m.textClass}`}>
                {m.value}
                <span className="text-[10.5px] font-normal text-ink-muted">/{m.target}{m.unit}</span>
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${m.barClass}`}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Full-Width 1-Tap Water Tracker */}
        <div className="rounded-xl border border-hairline bg-canvas/85 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <Droplets className={`h-4 w-4 shrink-0 ${waterDone ? 'text-emerald-accent' : 'text-ink-muted'}`} />
              <span className="font-semibold text-ink">Water</span>
              <span className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${waterDone ? 'text-emerald-accent' : 'text-ink-soft'}`}>
                {waterL} / {waterTargetL} L
              </span>
              {waterDone && <Check className="h-3.5 w-3.5 text-emerald-accent shrink-0" />}
            </div>
            <span className={`font-mono text-xs font-semibold tabular-nums ${waterDone ? 'text-emerald-accent' : 'text-ink-muted'}`}>
              {waterPct}%
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                waterDone ? 'bg-emerald-cta' : 'bg-emerald-accent/80'
              }`}
              style={{ width: `${waterPct}%` }}
            />
          </div>

          <div className="grid grid-cols-[44px_1fr_1fr] gap-2">
            <button
              type="button"
              onClick={() => handleWater(-250)}
              aria-label="Subtract 250 ml water"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink active:scale-[0.98] transition-all cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleWater(250)}
              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 font-mono text-xs font-semibold text-ink hover:border-emerald-accent/50 hover:text-emerald-accent active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>250 ml</span>
            </button>
            <button
              type="button"
              onClick={() => handleWater(500)}
              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-2.5 font-mono text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>500 ml</span>
            </button>
          </div>
        </div>

        {/* Primary CTA + Compact 4-Column Quick Tools */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenNutrition('food');
            }}
            className="inline-flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
          >
            <Utensils className="h-4 w-4" />
            <span>Log meal ({FOOD_DATABASE.length} foods)</span>
          </button>

          <div className="grid grid-cols-4 gap-1.5">
            {onOpenScanner && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenScanner();
                }}
                className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-canvas px-1 text-[10.5px] font-medium text-ink hover:border-emerald-accent/45 hover:text-emerald-accent active:scale-[0.98] transition-all cursor-pointer"
              >
                <ScanBarcode className="h-4 w-4 text-emerald-accent" />
                <span className="whitespace-nowrap">Scan</span>
              </button>
            )}
            {onOpenRecipes && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenRecipes();
                }}
                className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-canvas px-1 text-[10.5px] font-medium text-ink hover:border-emerald-accent/45 hover:text-emerald-accent active:scale-[0.98] transition-all cursor-pointer"
              >
                <ChefHat className="h-4 w-4 text-emerald-accent" />
                <span className="whitespace-nowrap">Recipes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenNutrition('supplements');
              }}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-canvas px-1 text-[10.5px] font-medium text-ink hover:border-emerald-accent/45 hover:text-emerald-accent active:scale-[0.98] transition-all cursor-pointer"
            >
              <Pill className="h-4 w-4 text-emerald-accent" />
              <span className="whitespace-nowrap tabular-nums">
                Supps ({todayNutrition.supplementsDone.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenNutrition('water');
              }}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-canvas px-1 text-[10.5px] font-medium text-ink hover:border-emerald-accent/45 hover:text-emerald-accent active:scale-[0.98] transition-all cursor-pointer"
            >
              <Droplets className="h-4 w-4 text-emerald-accent" />
              <span className="whitespace-nowrap">Hydration</span>
            </button>
          </div>
        </div>
      </section>

      {/* Subtle Time-Aware Missed Meal Nudge (no clock times shown) */}
      {missedMeals.length > 0 && (() => {
        const slot = missedMeals[0];
        const sched = getMealSchedule(slot);
        const yCount = yesterdayEntries.filter((e) => e.meal === slot).length;
        return (
          <section className="rounded-2xl border border-amber-accent/35 bg-amber-accent/[0.08] px-4 py-3 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-accent/35 bg-amber-accent/15 text-amber-accent">
                  <Bell className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">{sched.title}</p>
                  <p className="text-[11px] text-ink-muted">{sched.body}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Dismiss ${sched.label} reminder`}
                onClick={() => setDismissedMissedSlots((prev) => [...prev, slot])}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-10">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenNutrition('food', slot);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-cta px-3 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log {sched.label}</span>
              </button>
              {yCount > 0 && onRepeatYesterdaySlot && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic([10, 14, 16]);
                    onRepeatYesterdaySlot(slot);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3 text-emerald-accent" />
                  <span>Repeat yesterday</span>
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {/* Today's Meals — Swipeable Focus Deck or Stacked List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="h-4 w-4 text-amber-accent shrink-0" />
            <h3 className="text-sm font-semibold text-ink whitespace-nowrap">Today&apos;s Meals</h3>
            <span className={`font-mono text-[11px] font-medium truncate ${mealsDone ? 'text-emerald-accent' : 'text-ink-muted'}`}>
              · {mealsDone ? 'All closed' : `${missingMainMeals.length} left`}
            </span>
          </div>

          {/* Persistent Deck / List toggle matching TrainView */}
          <div className="inline-flex rounded-xl border border-hairline bg-surface p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setAndPersistMealViewMode('deck')}
              aria-label="Meal deck swipe view"
              aria-pressed={mealViewMode === 'deck'}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mealViewMode === 'deck' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>Deck</span>
            </button>
            <button
              type="button"
              onClick={() => setAndPersistMealViewMode('list')}
              aria-label="Stacked meal list view"
              aria-pressed={mealViewMode === 'list'}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mealViewMode === 'list' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutList className="h-3 w-3" />
              <span>List</span>
            </button>
          </div>
        </div>

        {mealViewMode === 'deck' ? (
          <div className="space-y-2.5">
            {/* Meal Selector Rail + Prev/Next Steppers */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
                {MEAL_META.map((slot, idx) => {
                  const isActive = idx === activeMealIndex;
                  const done = entriesByMeal[slot.id].length > 0 && slot.id !== 'snacks';
                  const hasAny = entriesByMeal[slot.id].length > 0;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        scrollToMealCard(idx);
                      }}
                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'border-emerald-accent/55 bg-emerald-accent/12 text-emerald-accent'
                          : done
                            ? 'border-emerald-accent/30 bg-surface text-ink'
                            : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {done ? (
                        <Check className="h-3 w-3 stroke-[3] text-emerald-accent shrink-0" />
                      ) : hasAny ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-cta shrink-0" />
                      ) : null}
                      <span>{slot.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="hidden sm:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={activeMealIndex <= 0}
                  onClick={() => scrollToMealCard(activeMealIndex - 1)}
                  aria-label="Previous meal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={activeMealIndex >= MEAL_META.length - 1}
                  onClick={() => scrollToMealCard(activeMealIndex + 1)}
                  aria-label="Next meal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Ambient emerald aura behind the horizontal scroll-snapped meal deck */}
            <div className="relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 -top-2 h-20 rounded-full bg-emerald-accent/[0.06] blur-3xl"
              />
              <div
                ref={deckScrollRef}
                onScroll={handleDeckScroll}
                className="relative flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
              >
                {MEAL_META.map((slot, idx) => (
                  <div
                    key={slot.id}
                    ref={(el) => {
                      cardRefs.current[idx] = el;
                    }}
                    className={`snap-center shrink-0 transition-opacity duration-200 w-[91%] sm:w-[76%] md:w-[64%] ${
                      idx === activeMealIndex ? 'opacity-100' : 'opacity-80'
                    }`}
                  >
                    {renderMealCard(slot, true)}
                  </div>
                ))}
              </div>
            </div>

            {/* Subtle Swipe Hint & Position Counter */}
            <div className="flex items-center justify-between px-1 text-[11px] tabular-nums text-ink-muted">
              <span>Swipe left or right to switch meals</span>
              <span className="font-mono">
                {activeMealIndex + 1} / {MEAL_META.length}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {MEAL_META.map((slot) => (
              <div key={slot.id}>{renderMealCard(slot, false)}</div>
            ))}
          </div>
        )}
      </section>

      {/* Subtle High-Protein Tip Strip */}
      <section className="rounded-2xl border border-hairline bg-surface p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-accent/30 bg-emerald-accent/10">
            <Beef className="h-4 w-4 text-emerald-accent" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{FOOD_DATABASE.length} Indian &amp; global foods offline</p>
            <p className="text-xs text-ink-muted truncate">
              Biscuits, cookies, rusks, juices, fruits, ice creams, sodas, dal, paneer &amp; more.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenNutrition('food')}
          className="inline-flex min-h-[38px] shrink-0 items-center rounded-xl border border-hairline bg-canvas px-3 text-xs font-semibold text-emerald-accent hover:border-emerald-accent/50 cursor-pointer whitespace-nowrap"
        >
          Search
        </button>
      </section>
    </div>
  );
};
