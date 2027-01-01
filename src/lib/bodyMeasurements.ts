import type { BodyMeasurementEntry } from '../types';

export const CM_PER_INCH = 2.54;

export function toCm(value: number | undefined, unit: 'cm' | 'in'): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return unit === 'in' ? value * CM_PER_INCH : value;
}

export function fromCm(valueCm: number | undefined, targetUnit: 'cm' | 'in'): number | undefined {
  if (typeof valueCm !== 'number' || !Number.isFinite(valueCm) || valueCm <= 0) return undefined;
  const raw = targetUnit === 'in' ? valueCm / CM_PER_INCH : valueCm;
  return Math.round(raw * 10) / 10;
}

export function convertMeasurementValue(
  value: number | undefined,
  fromUnit: 'cm' | 'in',
  toUnit: 'cm' | 'in',
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  if (fromUnit === toUnit) return Math.round(value * 10) / 10;
  return fromCm(toCm(value, fromUnit), toUnit);
}

export interface NavyBodyFatResult {
  bodyFatPct: number | null;
  leanMassKg: number | null;
  fatMassKg: number | null;
  category: string | null;
  missingFields: string[];
}

export function classifyBodyFat(
  bfPct: number,
  sex: 'male' | 'female' | 'other' | undefined,
): string {
  const isFemale = sex === 'female';
  if (isFemale) {
    if (bfPct < 14) return 'Essential';
    if (bfPct < 21) return 'Athletic';
    if (bfPct < 25) return 'Fit';
    if (bfPct < 32) return 'Average';
    return 'High';
  }
  if (bfPct < 6) return 'Essential';
  if (bfPct < 14) return 'Athletic';
  if (bfPct < 18) return 'Fit';
  if (bfPct < 25) return 'Average';
  return 'High';
}

/**
 * Estimates body fat percentage via the validated US Navy circumference method.
 * Always normalizes inputs to centimeters internally.
 *
 * Male (cm):   86.010 * log10(waist - neck) - 70.041 * log10(height) + 30.295
 * Female (cm): 163.205 * log10(waist + hips - neck) - 97.684 * log10(height) - 104.912
 */
export function calculateNavyBodyFat(params: {
  heightCm?: number;
  weightKg?: number;
  sex?: 'male' | 'female' | 'other';
  unit: 'cm' | 'in';
  neck?: number;
  waist?: number;
  hips?: number;
}): NavyBodyFatResult {
  const isFemale = params.sex === 'female';
  const missingFields: string[] = [];

  const heightCm =
    typeof params.heightCm === 'number' && Number.isFinite(params.heightCm) && params.heightCm > 0
      ? params.heightCm
      : undefined;
  const neckCm = toCm(params.neck, params.unit);
  const waistCm = toCm(params.waist, params.unit);
  const hipsCm = toCm(params.hips, params.unit);

  if (!heightCm) missingFields.push('height (Body Profile)');
  if (!neckCm) missingFields.push('neck');
  if (!waistCm) missingFields.push('waist');
  if (isFemale && !hipsCm) missingFields.push('hips');

  if (missingFields.length > 0 || !heightCm || !neckCm || !waistCm) {
    return {
      bodyFatPct: null,
      leanMassKg: null,
      fatMassKg: null,
      category: null,
      missingFields,
    };
  }

  let rawPct: number;
  if (isFemale && hipsCm) {
    const diff = waistCm + hipsCm - neckCm;
    if (diff <= 0) {
      return {
        bodyFatPct: null,
        leanMassKg: null,
        fatMassKg: null,
        category: null,
        missingFields: ['waist + hips must exceed neck'],
      };
    }
    rawPct = 163.205 * Math.log10(diff) - 97.684 * Math.log10(heightCm) - 104.912;
  } else {
    const diff = waistCm - neckCm;
    if (diff <= 0) {
      return {
        bodyFatPct: null,
        leanMassKg: null,
        fatMassKg: null,
        category: null,
        missingFields: ['waist must exceed neck'],
      };
    }
    rawPct = 86.01 * Math.log10(diff) - 70.041 * Math.log10(heightCm) + 30.295;
  }

  if (!Number.isFinite(rawPct)) {
    return {
      bodyFatPct: null,
      leanMassKg: null,
      fatMassKg: null,
      category: null,
      missingFields: ['check measurement values'],
    };
  }

  const bodyFatPct = Math.round(Math.min(60, Math.max(3, rawPct)) * 10) / 10;
  const weightKg =
    typeof params.weightKg === 'number' && Number.isFinite(params.weightKg) && params.weightKg > 0
      ? params.weightKg
      : undefined;
  const fatMassKg = weightKg ? Math.round(((weightKg * bodyFatPct) / 100) * 10) / 10 : null;
  const leanMassKg = weightKg && fatMassKg !== null ? Math.round((weightKg - fatMassKg) * 10) / 10 : null;

  return {
    bodyFatPct,
    leanMassKg,
    fatMassKg,
    category: classifyBodyFat(bodyFatPct, params.sex),
    missingFields: [],
  };
}

export type BodyMetricKey = 'bodyFatPct' | 'waist' | 'chest' | 'bicep' | 'thighs' | 'neck' | 'hips' | 'weightKg';

export function getMeasurementDelta(
  current: number | undefined,
  previous: number | undefined,
): number | null {
  if (
    typeof current !== 'number' ||
    !Number.isFinite(current) ||
    typeof previous !== 'number' ||
    !Number.isFinite(previous)
  ) {
    return null;
  }
  const delta = Math.round((current - previous) * 10) / 10;
  return delta === 0 ? 0 : delta;
}

export function sortMeasurementsDesc(entries: BodyMeasurementEntry[]): BodyMeasurementEntry[] {
  return [...entries].sort(
    (a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAtMs - a.createdAtMs,
  );
}

export function buildMeasurementChartSeries(
  entries: BodyMeasurementEntry[],
  metric: BodyMetricKey,
  targetUnit: 'cm' | 'in',
  weightUnit: 'kg' | 'lb',
): { date: string; value: number; fullDate: string }[] {
  const sorted = [...entries].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAtMs - b.createdAtMs,
  );
  const points: { date: string; value: number; fullDate: string }[] = [];
  for (const e of sorted) {
    let val: number | undefined;
    if (metric === 'bodyFatPct') {
      val = e.computedBodyFatPct;
    } else if (metric === 'weightKg') {
      if (typeof e.weightKg === 'number' && e.weightKg > 0) {
        val = weightUnit === 'lb' ? Math.round(e.weightKg * 2.20462 * 10) / 10 : Math.round(e.weightKg * 10) / 10;
      }
    } else {
      val = convertMeasurementValue(e[metric], e.unit, targetUnit);
    }
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      points.push({ date: e.dateKey.slice(5), value: val, fullDate: e.dateKey });
    }
  }
  return points;
}
