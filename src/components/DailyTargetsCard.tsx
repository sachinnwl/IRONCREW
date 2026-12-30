import React from 'react';
import { Beef, Droplets, Lock, Minus, Plus, Utensils } from 'lucide-react';

export interface DailyIntake {
  waterMl: number;
  proteinG: number;
}

interface Props {
  intake: DailyIntake;
  waterTargetMl: number;
  proteinTargetG: number;
  onChangeWater: (deltaMl: number) => void;
  onChangeProtein: (deltaG: number) => void;
  compact?: boolean;
  caloriesLogged?: number;
  calorieTarget?: number;
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
}

export const DailyTargetsCard: React.FC<Props> = ({
  intake,
  waterTargetMl,
  proteinTargetG,
  onChangeWater,
  onChangeProtein,
  compact = false,
  caloriesLogged,
  calorieTarget,
  supplementsDoneCount,
  onOpenNutrition,
}) => {
  const waterPct = Math.min(100, Math.round((intake.waterMl / Math.max(1, waterTargetMl)) * 100));
  const proteinPct = Math.min(100, Math.round((intake.proteinG / Math.max(1, proteinTargetG)) * 100));
  const waterL = (intake.waterMl / 1000).toFixed(2).replace(/\.00$/, '');
  const targetL = (waterTargetMl / 1000).toFixed(1);

  return (
    <div className={`space-y-4 ${compact ? '' : 'pt-1'}`}>
      {/* Water Intake Stepper */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm">
            <Droplets className={`h-4 w-4 ${waterPct >= 100 ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'}`} />
            <span className="font-medium text-[#F4F4F6]">Water</span>
            <span className="font-mono text-xs tabular-nums text-[#8E8EA0]">
              {waterL} / {targetL} L
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeWater(-250)}
              aria-label="Subtract 250 ml water"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeWater(250)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#232332] bg-[#0A0A0F] px-2.5 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:border-[#00E5A0]/60 cursor-pointer"
            >
              <Plus className="h-3 w-3 text-[#00E5A0]" />
              <span>250ml</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeWater(500)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1B1B26] px-2.5 font-mono text-xs font-medium tabular-nums text-[#00E5A0] hover:bg-[#232332] cursor-pointer"
            >
              +500
            </button>
          </div>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0A0A0F]">
          <div
            className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-300"
            style={{ width: `${waterPct}%` }}
          />
        </div>
      </div>

      {/* Protein Intake Stepper */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm">
            <Beef className={`h-4 w-4 ${proteinPct >= 100 ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'}`} />
            <span className="font-medium text-[#F4F4F6]">Protein</span>
            <span className="font-mono text-xs tabular-nums text-[#8E8EA0]">
              {intake.proteinG} / {proteinTargetG} g
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeProtein(-10)}
              aria-label="Subtract 10 grams protein"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeProtein(20)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#232332] bg-[#0A0A0F] px-2.5 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:border-[#00E5A0]/60 cursor-pointer"
            >
              <Plus className="h-3 w-3 text-[#00E5A0]" />
              <span>20g</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeProtein(40)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1B1B26] px-2.5 font-mono text-xs font-medium tabular-nums text-[#00E5A0] hover:bg-[#232332] cursor-pointer"
            >
              +40
            </button>
          </div>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0A0A0F]">
          <div
            className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-300"
            style={{ width: `${proteinPct}%` }}
          />
        </div>
      </div>

      {onOpenNutrition && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#232332] pt-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[#8E8EA0]">
            <Lock className="h-3 w-3 text-[#00E5A0] shrink-0" />
            <span className="font-mono tabular-nums">
              {typeof caloriesLogged === 'number' && typeof calorieTarget === 'number'
                ? `${caloriesLogged}/${calorieTarget} kcal · Private`
                : 'Private food & stack'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenNutrition('food')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#232332] bg-[#0A0A0F] px-2.5 text-xs font-medium text-[#F4F4F6] hover:border-[#00E5A0]/55 hover:text-[#00E5A0] cursor-pointer"
            >
              <Utensils className="h-3 w-3 text-[#00E5A0]" />
              <span>Log meal</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNutrition('supplements')}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#1B1B26] px-2.5 text-xs font-medium text-[#F4F4F6] hover:bg-[#232332] cursor-pointer"
            >
              <span>
                Stack{typeof supplementsDoneCount === 'number' && supplementsDoneCount > 0 ? ` (${supplementsDoneCount})` : ''}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
