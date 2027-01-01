import type { FoodLogEntry, MealSlot, SavedMealCombo } from '../types';

export interface MacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function getComboServings(combo: SavedMealCombo): number {
  const s = Number(combo.servings);
  return Number.isFinite(s) && s >= 1 ? Math.round(s * 10) / 10 : 1;
}

export function computeRecipeTotals(
  items: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>[],
): MacroTotals {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const item of items) {
    calories += Number(item.calories) || 0;
    protein += Number(item.protein) || 0;
    carbs += Number(item.carbs) || 0;
    fat += Number(item.fat) || 0;
  }
  return {
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
  };
}

export function computeRecipePerServing(
  items: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>[],
  servings: number = 1,
): MacroTotals {
  const totals = computeRecipeTotals(items);
  const safeServings = Number.isFinite(servings) && servings > 0 ? servings : 1;
  return {
    calories: Math.round(totals.calories / safeServings),
    protein: Math.round((totals.protein / safeServings) * 10) / 10,
    carbs: Math.round((totals.carbs / safeServings) * 10) / 10,
    fat: Math.round((totals.fat / safeServings) * 10) / 10,
  };
}

/**
 * Scales a recipe/combo cleanly into loggable FoodLogEntry items.
 * When `servings > 1`, logging 1 serving produces a single neat summary entry
 * (so Fuel logs stay clean and easy to undo/remove!).
 * For legacy 1-serving meal combos, logs individual items or a scaled summary.
 */
export function buildEntriesFromRecipe(
  combo: SavedMealCombo,
  meal: MealSlot,
  servingFactor: number = 1,
): Omit<FoodLogEntry, 'id' | 'loggedAtMs'>[] {
  const yieldServings = getComboServings(combo);
  const factor = Number.isFinite(servingFactor) && servingFactor > 0 ? servingFactor : 1;

  if (yieldServings > 1 || combo.prepNote) {
    const perServing = computeRecipePerServing(combo.items, yieldServings);
    const label = factor === 1 ? '1 serving' : `${factor} servings`;
    return [
      {
        foodId: `recipe-${combo.id}`,
        name: combo.name,
        category: 'Homemade',
        meal,
        servingLabel: label,
        multiplier: factor,
        calories: Math.round(perServing.calories * factor),
        protein: Math.round(perServing.protein * factor * 10) / 10,
        carbs: Math.round(perServing.carbs * factor * 10) / 10,
        fat: Math.round(perServing.fat * factor * 10) / 10,
      },
    ];
  }

  return combo.items.map((item) => ({
    ...item,
    meal,
    multiplier: Math.round((item.multiplier || 1) * factor * 100) / 100,
    calories: Math.round(item.calories * factor),
    protein: Math.round(item.protein * factor * 10) / 10,
    carbs: Math.round(item.carbs * factor * 10) / 10,
    fat: Math.round(item.fat * factor * 10) / 10,
  }));
}
