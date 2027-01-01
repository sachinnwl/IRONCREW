import React, { useMemo } from 'react';
import {
  Beef,
  Check,
  ChefHat,
  Droplets,
  Flame,
  Minus,
  Pill,
  Plus,
  RotateCcw,
  Scale,
  ScanBarcode,
  Trash2,
  Utensils,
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
  onOpenScanner?: () => void;
  onOpenRecipes?: () => void;
}

const MEAL_META: { id: MealSlot; label: string; hint: string }[] = [
  { id: 'breakfast', label: 'Breakfast', hint: 'Morning fuel' },
  { id: 'lunch', label: 'Lunch', hint: 'Midday protein & carbs' },
  { id: 'dinner', label: 'Dinner', hint: 'Recovery meal' },
  { id: 'snacks', label: 'Snacks', hint: 'Optional extras' },
];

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

  const handleWater = (delta: number) => {
    triggerHaptic(10);
    onChangeWater(delta);
  };

  return (
    <div className="space-y-6">
      {/* Hero Fuel & Hydration Card */}
      <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium text-emerald-accent">Daily nutrition &amp; hydration</p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="font-mono text-3xl font-bold tracking-tight tabular-nums text-ink">
                {caloriesLogged.toLocaleString('en-US')}
              </h2>
              <span className="font-mono text-sm tabular-nums text-ink-muted">
                / {calorieTarget.toLocaleString('en-US')} kcal
              </span>
            </div>
            <p className="text-xs tabular-nums text-ink-muted">
              {calOver > 0
                ? `${calOver.toLocaleString('en-US')} kcal over target today`
                : `${calRemaining.toLocaleString('en-US')} kcal remaining`}
              {bodyPlan ? ` · BMI ${bodyPlan.bmi.toFixed(1)} · Goal ${bodyPlan.idealWeightKg} kg` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenScanner && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenScanner();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent transition-colors cursor-pointer whitespace-nowrap"
              >
                <ScanBarcode className="h-3.5 w-3.5 text-emerald-accent" />
                <span>Scan</span>
              </button>
            )}
            {onOpenRecipes && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenRecipes();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChefHat className="h-3.5 w-3.5 text-emerald-accent" />
                <span>Recipes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenBodyProfile();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent transition-colors shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Scale className="h-3.5 w-3.5 text-emerald-accent" />
              <span>{bodyPlan ? 'Targets' : 'BMI targets'}</span>
            </button>
          </div>
        </div>

        {/* Main Calorie Progress Bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-raised">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ease-out ${
              calOver > 0 ? 'bg-amber-accent' : mealsDone ? 'bg-emerald-cta' : 'bg-emerald-accent/85'
            }`}
            style={{ width: `${calPct}%` }}
          />
        </div>

        {/* Protein / Carbs / Fat Strip */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          {macros.map((m) => (
            <div key={m.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-1 text-[11px]">
                <span className="font-medium text-ink-muted">{m.label}</span>
                <span className={`font-mono font-semibold tabular-nums ${m.textClass}`}>
                  {m.value}
                  <span className="font-normal text-ink-muted">/{m.target}{m.unit}</span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${m.barClass}`}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Inline 1-Tap Water Bar */}
        <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm">
              <Droplets className={`h-4 w-4 ${waterDone ? 'text-emerald-accent' : 'text-ink-muted'}`} />
              <span className="font-semibold text-ink">Water</span>
              <span className={`font-mono text-xs font-semibold tabular-nums ${waterDone ? 'text-emerald-accent' : 'text-ink-soft'}`}>
                {waterL} / {waterTargetL} L
              </span>
              {waterDone && <Check className="h-3.5 w-3.5 text-emerald-accent" />}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleWater(-250)}
                aria-label="Subtract 250 ml water"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleWater(250)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 font-mono text-xs font-semibold text-ink hover:border-emerald-accent/50 hover:text-emerald-accent cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                <span>250ml</span>
              </button>
              <button
                type="button"
                onClick={() => handleWater(500)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-2.5 font-mono text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                <span>500ml</span>
              </button>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                waterDone ? 'bg-emerald-cta' : 'bg-emerald-accent/80'
              }`}
              style={{ width: `${waterPct}%` }}
            />
          </div>
        </div>

        {/* Primary Action Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenNutrition('food');
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
          >
            <Utensils className="h-4 w-4" />
            <span>Log meal ({FOOD_DATABASE.length} foods)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenNutrition('supplements');
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-4 text-sm font-medium text-ink hover:border-emerald-accent/45 hover:bg-surface-raised transition-colors cursor-pointer whitespace-nowrap"
          >
            <Pill className="h-4 w-4 text-emerald-accent" />
            <span>Supplements ({todayNutrition.supplementsDone.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenNutrition('water');
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-4 text-sm font-medium text-ink hover:border-emerald-accent/45 hover:bg-surface-raised transition-colors cursor-pointer whitespace-nowrap"
          >
            <Droplets className="h-4 w-4 text-emerald-accent" />
            <span>Hydration log</span>
          </button>
        </div>
      </section>

      {/* Today's Meals Breakdown */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-accent" />
            <h3 className="text-sm font-semibold text-ink">Today&apos;s Meals</h3>
          </div>
          <span className={`font-mono text-[11px] font-medium ${mealsDone ? 'text-emerald-accent' : 'text-ink-muted'}`}>
            {mealsDone ? 'All 3 main meals closed' : `${missingMainMeals.length} main meal${missingMainMeals.length > 1 ? 's' : ''} left`}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {MEAL_META.map((slot) => {
            const entries = entriesByMeal[slot.id];
            const yCount = yesterdayEntries.filter((e) => e.meal === slot.id).length;
            const slotCal = Math.round(entries.reduce((s, e) => s + e.calories, 0));
            const slotPro = Math.round(entries.reduce((s, e) => s + e.protein, 0));
            const isMain = slot.id !== 'snacks';
            const done = entries.length > 0;
            return (
              <div
                key={slot.id}
                className={`rounded-2xl border bg-surface obsidian-card p-4 space-y-3 ${
                  done && isMain ? 'border-emerald-accent/35' : 'border-hairline'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-semibold text-ink">{slot.label}</h4>
                      {done && isMain && (
                        <Check className="h-3.5 w-3.5 text-emerald-accent shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {done
                        ? `${slotCal} kcal · ${slotPro}g protein`
                        : slot.hint}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!done && yCount > 0 && onRepeatYesterdaySlot && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic([10, 14, 16]);
                          onRepeatYesterdaySlot(slot.id);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-canvas px-2 text-[11px] font-medium text-ink-soft hover:border-emerald-accent/45 hover:text-emerald-accent cursor-pointer whitespace-nowrap"
                        title={`Repeat yesterday's ${slot.label.toLowerCase()} (${yCount} items)`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Repeat yesterday</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onOpenNutrition('food', slot.id);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-xs font-medium text-emerald-accent hover:border-emerald-accent/50 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                {entries.length > 0 && (
                  <ul className="divide-y divide-hairline border-t border-hairline">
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
                )}
              </div>
            );
          })}
        </div>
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
