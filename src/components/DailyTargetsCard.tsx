import React from 'react';
import { Beef, Droplets, Flame, Minus, Plus, Utensils } from 'lucide-react';

export interface DailyIntake {
  waterMl: number;
  proteinG: number;
}

interface Props {
  intake: DailyIntake;
  waterTargetMl: number;
  proteinTargetG: number;
  onChangeWater: (deltaMl: number) => void;
  compact?: boolean;
  progressOnly?: boolean;
  caloriesLogged?: number;
  calorieTarget?: number;
  carbsLogged?: number;
  carbsTargetG?: number;
  fatLogged?: number;
  fatTargetG?: number;
  mealCount?: number;
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
}

export const DailyTargetsCard: React.FC<Props> = ({
  intake,
  waterTargetMl,
  proteinTargetG,
  onChangeWater,
  compact = false,
  progressOnly = false,
  caloriesLogged = 0,
  calorieTarget = 2200,
  carbsLogged = 0,
  carbsTargetG = 240,
  fatLogged = 0,
  fatTargetG = 70,
  mealCount = 0,
  supplementsDoneCount,
  onOpenNutrition,
}) => {
  const waterPct = Math.min(100, Math.round((intake.waterMl / Math.max(1, waterTargetMl)) * 100));
  const proteinPct = Math.min(100, Math.round((intake.proteinG / Math.max(1, proteinTargetG)) * 100));
  const calPct = Math.min(100, Math.round((caloriesLogged / Math.max(1, calorieTarget)) * 100));
  const carbsPct = Math.min(100, Math.round((carbsLogged / Math.max(1, carbsTargetG)) * 100));
  const fatPct = Math.min(100, Math.round((fatLogged / Math.max(1, fatTargetG)) * 100));
  const waterL = (intake.waterMl / 1000).toFixed(2).replace(/\.00$/, '');
  const targetL = (waterTargetMl / 1000).toFixed(1);
  const mealsReady = mealCount >= 3;

  if (progressOnly) {
    const bars = [
      {
        label: 'Water',
        icon: Droplets,
        value: `${waterL} / ${targetL} L`,
        pct: waterPct,
        done: waterPct >= 100,
        barClass: waterPct >= 100 ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.45)]' : 'bg-emerald-accent/80',
      },
      {
        label: 'Protein',
        icon: Beef,
        value: `${intake.proteinG} / ${proteinTargetG} g`,
        pct: proteinPct,
        done: proteinPct >= 100,
        barClass: proteinPct >= 100 ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.45)]' : 'bg-emerald-accent/80',
      },
      {
        label: 'Calories',
        icon: Flame,
        value: `${caloriesLogged} / ${calorieTarget} kcal`,
        pct: calPct,
        done: mealsReady,
        barClass: mealsReady ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.45)]' : 'bg-amber-accent/85',
      },
    ];

    return (
      <div className="space-y-3.5">
        {bars.map((bar) => {
          const Icon = bar.icon;
          return (
            <div key={bar.label}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${bar.done ? 'text-emerald-accent' : 'text-ink-muted'}`} />
                  <span className="font-semibold text-ink">{bar.label}</span>
                </div>
                <span className={`font-medium tabular-nums ${bar.done ? 'text-emerald-accent' : 'text-ink-soft'}`}>
                  {bar.value}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${bar.barClass}`}
                  style={{ width: `${bar.pct}%` }}
                />
              </div>
            </div>
          );
        })}
        <div className="flex items-center justify-between gap-3 pt-1 text-[11px] font-mono tabular-nums text-ink-muted">
          <span>Carbs {carbsLogged}/{carbsTargetG}g</span>
          <span>Fat {fatLogged}/{fatTargetG}g</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${compact ? '' : 'pt-1'}`}>
      {/* Water Intake */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm">
            <Droplets className={`h-4 w-4 ${waterPct >= 100 ? 'text-emerald-accent' : 'text-ink-muted'}`} />
            <span className="font-semibold text-ink">Water</span>
            <span className="text-xs font-medium tabular-nums text-ink-muted">
              {waterL} / {targetL} L
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeWater(-250)}
              aria-label="Subtract 250 ml water"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-canvas text-ink-muted hover:bg-surface-raised hover:text-ink transition-colors cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeWater(250)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-xs font-semibold tabular-nums text-ink hover:border-emerald-accent/60 transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3 text-emerald-accent" />
              <span>250 ml</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeWater(500)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-surface-raised px-2.5 text-xs font-semibold tabular-nums text-emerald-accent hover:bg-hairline transition-colors cursor-pointer"
            >
              +500
            </button>
          </div>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ease-out ${
              waterPct >= 100 ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.4)]' : 'bg-emerald-accent/85'
            }`}
            style={{ width: `${waterPct}%` }}
          />
        </div>
      </div>

      {/* Protein */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm">
            <Beef className={`h-4 w-4 ${proteinPct >= 100 ? 'text-emerald-accent' : 'text-ink-muted'}`} />
            <span className="font-semibold text-ink">Protein</span>
            <span className="text-xs font-medium tabular-nums text-ink-muted">
              {intake.proteinG} / {proteinTargetG} g
            </span>
          </div>
          <span
            className={`text-xs font-medium tabular-nums ${
              mealCount >= 3 ? 'text-emerald-accent' : 'text-ink-muted'
            }`}
          >
            {mealCount}/3 main meals
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ease-out ${
              proteinPct >= 100 ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.4)]' : 'bg-emerald-accent/85'
            }`}
            style={{ width: `${proteinPct}%` }}
          />
        </div>
      </div>

      {/* Calories */}
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Flame className={`h-3.5 w-3.5 ${caloriesLogged >= calorieTarget * 0.9 ? 'text-emerald-accent' : 'text-ink-muted'}`} />
            <span className="font-semibold text-ink">Calories</span>
          </div>
          <span className="font-medium tabular-nums text-ink-soft">
            {caloriesLogged} / {calorieTarget} kcal
          </span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ease-out ${
              mealsReady ? 'bg-emerald-cta shadow-[0_0_12px_rgba(0,229,160,0.4)]' : 'bg-amber-accent/85'
            }`}
            style={{ width: `${calPct}%` }}
          />
        </div>
      </div>

      {/* Carbs & Fat split */}
      <div className="grid grid-cols-2 gap-3 pt-0.5">
        <div>
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Carbs</span>
            <span className="font-mono tabular-nums text-ink-soft">{carbsLogged}/{carbsTargetG}g</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-[#60A5FA]/85 transition-[width] duration-500 ease-out"
              style={{ width: `${carbsPct}%` }}
            />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Fat</span>
            <span className="font-mono tabular-nums text-ink-soft">{fatLogged}/{fatTargetG}g</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-amber-accent/80 transition-[width] duration-500 ease-out"
              style={{ width: `${fatPct}%` }}
            />
          </div>
        </div>
      </div>

      {onOpenNutrition && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
          <button
            type="button"
            onClick={() => onOpenNutrition('food')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-accent/45 bg-emerald-accent/12 px-3.5 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 transition-colors cursor-pointer"
          >
            <Utensils className="h-3.5 w-3.5" />
            <span>Log meal</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNutrition('supplements')}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-hairline bg-surface-raised px-3 text-xs font-medium text-ink hover:bg-hairline transition-colors cursor-pointer"
          >
            <span>
              Stack{typeof supplementsDoneCount === 'number' && supplementsDoneCount > 0 ? ` (${supplementsDoneCount})` : ''}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

