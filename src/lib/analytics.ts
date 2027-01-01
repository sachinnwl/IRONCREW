import type {
  BiometricDayRecord,
  CrewChallengeSummary,
  CrewMemberSummary,
  DailyLogRecord,
  ExerciseCatalogItem,
  IronRankSummary,
  IronRankTierName,
  MuscleGroup,
  NutritionDayState,
  ReactionRecord,
  SessionExercise,
  TransformationPhoto,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { formatDateKey } from '../data/exercises';

export const EIGHT_DAYS_MS = 8 * 24 * 60 * 60 * 1000;

export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/**
 * Pure Working Volume: strictly excludes warm-up and cool-down sub-tracker sets.
 */
export function computeWorkoutMetrics(exercises: SessionExercise[]): {
  totalVolume: number;
  workingSetsCount: number;
  bestE1rm: number;
} {
  let totalVolume = 0;
  let workingSetsCount = 0;
  let bestE1rm = 0;

  for (const ex of exercises) {
    for (const s of ex.workingSets) {
      if (!s.completed) continue;
      workingSetsCount += 1;
      totalVolume += Math.max(0, s.weight) * Math.max(0, s.reps);
      const e1rm = estimate1RM(s.weight, s.reps);
      if (e1rm > bestE1rm) bestE1rm = e1rm;
    }
  }

  return {
    totalVolume: Math.round(totalVolume * 10) / 10,
    workingSetsCount,
    bestE1rm,
  };
}

export function countNewPRs(
  currentExercises: SessionExercise[],
  history: WorkoutRecord[],
): number {
  const bestByExercise = new Map<string, number>();
  for (const w of history) {
    for (const ex of w.exercises) {
      for (const s of ex.workingSets) {
        if (!s.completed) continue;
        const val = estimate1RM(s.weight, s.reps);
        if (val > (bestByExercise.get(ex.exerciseId) ?? 0)) {
          bestByExercise.set(ex.exerciseId, val);
        }
      }
    }
  }

  let prs = 0;
  const sessionSeen = new Set<string>();
  for (const ex of currentExercises) {
    if (sessionSeen.has(ex.exerciseId)) continue;
    let sessionBest = 0;
    for (const s of ex.workingSets) {
      if (!s.completed) continue;
      const val = estimate1RM(s.weight, s.reps);
      if (val > sessionBest) sessionBest = val;
    }
    const prev = bestByExercise.get(ex.exerciseId) ?? 0;
    if (sessionBest > prev && sessionBest > 0) {
      prs += 1;
      sessionSeen.add(ex.exerciseId);
    }
  }
  return prs;
}

export function getEstimated1RMByMuscle(history: WorkoutRecord[]): {
  muscleGroup: MuscleGroup;
  bestE1rm: number;
  topExercise: string;
  workingSets: number;
}[] {
  const groups: MuscleGroup[] = ['Legs', 'Back', 'Chest', 'Shoulders', 'Arms', 'Core'];
  const map = new Map<MuscleGroup, { best: number; exercise: string; sets: number }>();
  for (const g of groups) {
    map.set(g, { best: 0, exercise: '—', sets: 0 });
  }

  for (const w of history) {
    for (const ex of w.exercises) {
      const entry = map.get(ex.muscleGroup);
      if (!entry) continue;
      for (const s of ex.workingSets) {
        if (!s.completed) continue;
        entry.sets += 1;
        const e1rm = estimate1RM(s.weight, s.reps);
        if (e1rm > entry.best) {
          entry.best = e1rm;
          entry.exercise = ex.name;
        }
      }
    }
  }

  return groups
    .map((g) => {
      const entry = map.get(g)!;
      return {
        muscleGroup: g,
        bestE1rm: Math.round(entry.best * 10) / 10,
        topExercise: entry.exercise,
        workingSets: entry.sets,
      };
    })
    .sort((a, b) => b.bestE1rm - a.bestE1rm);
}

export function getExerciseProgression(
  history: WorkoutRecord[],
  exerciseId: string,
): { date: string; topWeight: number; e1rm: number; volume: number }[] {
  const sorted = [...history].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const points: { date: string; topWeight: number; e1rm: number; volume: number }[] = [];

  for (const w of sorted) {
    const matching = w.exercises.filter((e) => e.exerciseId === exerciseId);
    if (!matching.length) continue;
    let topWeight = 0;
    let e1rm = 0;
    let volume = 0;
    for (const ex of matching) {
      for (const s of ex.workingSets) {
        if (!s.completed) continue;
        if (s.weight > topWeight) topWeight = s.weight;
        const est = estimate1RM(s.weight, s.reps);
        if (est > e1rm) e1rm = est;
        volume += s.weight * s.reps;
      }
    }
    if (topWeight > 0) {
      points.push({
        date: w.dateKey.slice(5),
        topWeight: Math.round(topWeight * 10) / 10,
        e1rm: Math.round(e1rm * 10) / 10,
        volume: Math.round(volume),
      });
    }
  }
  return points;
}

export function getUniqueExercisesFromHistory(
  history: WorkoutRecord[],
): { exerciseId: string; name: string; muscleGroup: MuscleGroup }[] {
  const map = new Map<string, { exerciseId: string; name: string; muscleGroup: MuscleGroup }>();
  for (const w of history) {
    for (const ex of w.exercises) {
      if (!map.has(ex.exerciseId)) {
        map.set(ex.exerciseId, {
          exerciseId: ex.exerciseId,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
        });
      }
    }
  }
  return Array.from(map.values());
}

/**
 * 6-day weekly streak: automatically skips Sunday (day === 0).
 */
export function computeStreaks(
  workouts: WorkoutRecord[],
  dailyLogs: DailyLogRecord[],
  restDayKeys?: string[],
): {
  currentStreak: number;
  bestStreak: number;
  weeklyDays: { label: string; dateKey: string; done: boolean; isSunday: boolean; isToday: boolean }[];
  monthlySessions: number;
  consistencyPct: number;
} {
  const activeDates = new Set<string>();
  for (const w of workouts) {
    activeDates.add(w.dateKey);
  }
  for (const key of restDayKeys ?? []) {
    if (key) activeDates.add(key);
  }
  for (const l of dailyLogs) {
    // Trust real lifted days AND completed rest/recovery days (water + food done with workout auto-completed)
    if (
      (l.totalVolume > 0 && l.workoutDone) ||
      (l.workoutDone && ((l.waterDone && l.foodDone) || l.posterReady))
    ) {
      activeDates.add(l.dateKey);
    }
  }

  const today = new Date();
  const todayKey = formatDateKey(today);

  // Build current Monday–Sunday week strip
  const dayOfWeek = today.getDay(); // 0=Sun..6=Sat
  const offsetToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(today);
  monday.setDate(today.getDate() + offsetToMon);

  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weeklyDays = labels.map((label, i) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const key = formatDateKey(dt);
    return {
      label,
      dateKey: key,
      done: activeDates.has(key),
      isSunday: i === 6,
      isToday: key === todayKey,
    };
  });

  // Walk backwards skipping Sundays
  let currentStreak = 0;
  const cursor = new Date(today);
  for (let i = 0; i < 120; i++) {
    const isSun = cursor.getDay() === 0;
    const key = formatDateKey(cursor);
    if (isSun) {
      cursor.setDate(cursor.getDate() - 1);
      continue;
    }
    if (activeDates.has(key)) {
      currentStreak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // Today hasn't been logged yet — don't break yesterday's streak prematurely
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  const monthPrefix = todayKey.slice(0, 7);
  const monthlyActive = new Set<string>();
  let totalWorkoutDatesThisMonth = 0;
  for (const w of workouts) {
    if (w.dateKey.startsWith(monthPrefix)) monthlyActive.add(w.dateKey);
  }
  totalWorkoutDatesThisMonth = monthlyActive.size;

  // Expected non-Sunday days so far in the month (capped nicely)
  let elapsedTrainingDays = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), 1);
  while (d <= today) {
    if (d.getDay() !== 0) elapsedTrainingDays += 1;
    d.setDate(d.getDate() + 1);
  }
  const consistencyPct =
    elapsedTrainingDays > 0
      ? Math.min(100, Math.round((totalWorkoutDatesThisMonth / Math.max(1, Math.min(elapsedTrainingDays, 26))) * 100))
      : 0;

  // Compute true longest consecutive non-Sunday run across activeDates
  let bestStreak = currentStreak;
  if (activeDates.size > 0) {
    const sorted = Array.from(activeDates).sort((a, b) => a.localeCompare(b));
    let run = 0;
    let prevDate: Date | null = null;
    for (const key of sorted) {
      const dt = new Date(`${key}T12:00:00`);
      if (dt.getDay() === 0) continue; // skip Sunday rest days
      if (!prevDate) {
        run = 1;
      } else {
        // Check if every strictly intervening day is a Sunday
        const check = new Date(prevDate);
        check.setDate(check.getDate() + 1);
        let consecutive = true;
        while (check < dt) {
          if (check.getDay() !== 0) {
            consecutive = false;
            break;
          }
          check.setDate(check.getDate() + 1);
        }
        run = consecutive ? run + 1 : 1;
      }
      if (run > bestStreak) bestStreak = run;
      prevDate = dt;
    }
  }

  return {
    currentStreak,
    bestStreak,
    weeklyDays,
    monthlySessions: totalWorkoutDatesThisMonth,
    consistencyPct,
  };
}

/**
 * Hardware-Aware Time-Windowing: checks if current local clock falls within
 * the user's preferred gym window.
 */
export function isWithinTrainingWindow(settings: UserSettings, now: Date = new Date()): boolean {
  const parseMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const current = now.getHours() * 60 + now.getMinutes();
  const start = parseMin(settings.windowStart);
  const end = parseMin(settings.windowEnd);
  if (start <= end) {
    return current >= start && current <= end;
  }
  // Handles overnight windows like 22:00 - 01:00
  return current >= start || current <= end;
}

export function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRestClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatShortVolume(vol: number, unit: 'kg' | 'lb' = 'kg'): string {
  const rounded = Math.max(0, Math.round(Number.isFinite(vol) ? vol : 0));
  return `${rounded.toLocaleString('en-US')} ${unit}`;
}

export function filterExpiredPosters(logs: DailyLogRecord[], nowMs: number = Date.now()): DailyLogRecord[] {
  return logs.filter((l) => l.expiresAtMs > nowMs);
}

export function getTtlDaysRemaining(expiresAtMs: number, nowMs: number = Date.now()): number {
  const diff = expiresAtMs - nowMs;
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function getBodyMetricHistory(photos: TransformationPhoto[]) {
  return [...photos]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((p) => ({
      date: p.dateKey.slice(5),
      bicep: p.metrics.bicep,
      chest: p.metrics.chest,
      waist: p.metrics.waist,
      tummy: p.metrics.tummy,
      thighs: p.metrics.thighs,
      bodyweight: p.metrics.bodyweight ?? 0,
    }));
}

/**
 * Indexes each exerciseId to its most recent completed working sets
 * for inline "Prev 70 × 8" target hints inside the live session deck.
 */
export function getPreviousSessionMap(
  history: WorkoutRecord[],
): Map<string, { weight: number; reps: number }[]> {
  const sorted = [...history].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const map = new Map<string, { weight: number; reps: number }[]>();
  for (const w of sorted) {
    for (const ex of w.exercises) {
      if (map.has(ex.exerciseId)) continue;
      const done = ex.workingSets
        .filter((s) => s.completed && (s.weight > 0 || s.reps > 0))
        .map((s) => ({ weight: s.weight, reps: s.reps }));
      if (done.length > 0) {
        map.set(ex.exerciseId, done);
      }
    }
  }
  return map;
}

/**
 * Rounds any weight to realistic gym plate/dumbbell/cable stack increments:
 * - Bodyweight (<= 0) always stays 0.
 * - lb mode: nearest 5 lb.
 * - kg mode: nearest 5 kg for heavy/barbell lifts (>= 40 kg, or barbell >= 25 kg),
 *   and nearest 2.5 kg for lighter dumbbell/cable/isolation lifts.
 */
export function roundToGymWeight(
  value: number,
  unit: 'kg' | 'lb' = 'kg',
  equipment?: string,
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const isBarbell = Boolean(equipment && /barbell|ez-bar|smith|trap bar/i.test(equipment));
  if (unit === 'lb') {
    return Math.max(5, Math.round(value / 5) * 5);
  }
  const inc = value >= 40 || (isBarbell && value >= 25) ? 5 : 2.5;
  return Math.max(inc, Math.round(value / inc) * inc);
}

/**
 * Generates realistic progressive warm-up sets (40% x 10, 60% x 6, 80% x 3),
 * rounded cleanly to real gym rack weights and respecting equipment type.
 * Only enforces an empty-bar floor (20 kg / 45 lb) for barbell-family lifts.
 */
export function generateWarmupRamp(
  targetWorkingWeight: number,
  unit: 'kg' | 'lb' = 'kg',
  equipment?: string,
): { weight: number; reps: number }[] {
  if (!Number.isFinite(targetWorkingWeight) || targetWorkingWeight <= 0) {
    return [{ weight: 0, reps: 8 }];
  }

  const isBarbell = Boolean(equipment && /barbell|ez-bar|smith|trap bar/i.test(equipment));
  const minFloor = unit === 'lb' ? (isBarbell ? 45 : 5) : (isBarbell ? 20 : 2.5);

  if (targetWorkingWeight <= minFloor) {
    return [
      {
        weight: isBarbell ? minFloor : 0,
        reps: 10,
      },
    ];
  }

  const roundRamp = (v: number) => Math.max(minFloor, roundToGymWeight(v, unit, equipment));
  const raw = [
    { weight: roundRamp(targetWorkingWeight * 0.4), reps: 10 },
    { weight: roundRamp(targetWorkingWeight * 0.6), reps: 6 },
    { weight: roundRamp(targetWorkingWeight * 0.8), reps: 3 },
  ];

  const out: { weight: number; reps: number }[] = [];
  for (const s of raw) {
    if (s.weight >= targetWorkingWeight) continue;
    if (out.length === 0 || s.weight > out[out.length - 1].weight) {
      out.push(s);
    }
  }

  if (out.length > 0) return out;
  const half = roundToGymWeight(targetWorkingWeight * 0.5, unit, equipment);
  const fallbackWeight = isBarbell ? minFloor : half < targetWorkingWeight ? half : 0;
  return [{ weight: fallbackWeight, reps: 10 }];
}

/**
 * Picks an exact number of ascending warm-up sets for routine initialization.
 * - 0 -> []
 * - 1 -> single clean ~50% primer set
 * - 2 -> light + heavier primer from the ramp
 * - 3+ -> full ascending ramp (padded cleanly only if more requested)
 */
export function buildWarmupSets(
  targetWorkingWeight: number,
  count: number,
  unit: 'kg' | 'lb' = 'kg',
  equipment?: string,
): { weight: number; reps: number }[] {
  if (count <= 0) return [];
  if (!Number.isFinite(targetWorkingWeight) || targetWorkingWeight <= 0) {
    return Array.from({ length: count }, () => ({ weight: 0, reps: 8 }));
  }
  const ramp = generateWarmupRamp(targetWorkingWeight, unit, equipment);
  if (count === 1) {
    const isBarbell = Boolean(equipment && /barbell|ez-bar|smith|trap bar/i.test(equipment));
    const minFloor = unit === 'lb' ? (isBarbell ? 45 : 5) : (isBarbell ? 20 : 2.5);
    const fifty = roundToGymWeight(targetWorkingWeight * 0.5, unit, equipment);
    const weight =
      targetWorkingWeight <= minFloor
        ? isBarbell
          ? minFloor
          : 0
        : Math.max(minFloor, fifty) < targetWorkingWeight
          ? Math.max(minFloor, fifty)
          : ramp[0].weight;
    return [{ weight, reps: 10 }];
  }
  if (count === 2 && ramp.length >= 2) {
    return [ramp[0], ramp[ramp.length - 1]];
  }
  if (ramp.length >= count) {
    return ramp.slice(0, count);
  }
  const out = [...ramp];
  while (out.length < count) {
    out.unshift(out[0]);
  }
  return out;
}

/**
 * Computes a realistic cool-down weight (~40% of working load, rounded cleanly).
 * Returns 0 for bodyweight movements and never forces a barbell weight on light lifts.
 */
export function generateCooldownWeight(
  targetWorkingWeight: number,
  unit: 'kg' | 'lb' = 'kg',
  equipment?: string,
): number {
  if (!Number.isFinite(targetWorkingWeight) || targetWorkingWeight <= 0) return 0;
  const isBarbell = Boolean(equipment && /barbell|ez-bar|smith|trap bar/i.test(equipment));
  const minFloor = unit === 'lb' ? (isBarbell ? 45 : 5) : (isBarbell ? 20 : 2.5);
  if (targetWorkingWeight <= minFloor) return isBarbell ? minFloor : 0;
  const rounded = Math.max(minFloor, roundToGymWeight(targetWorkingWeight * 0.4, unit, equipment));
  if (rounded < targetWorkingWeight) return rounded;
  const half = roundToGymWeight(targetWorkingWeight * 0.5, unit, equipment);
  return half < targetWorkingWeight ? half : 0;
}

/**
 * Computes a gentle progressive overload suggestion from the previous working set.
 */
export function getOverloadNudge(
  prevTarget: { weight: number; reps: number },
  unit: 'kg' | 'lb' = 'kg',
): { weight: number; reps: number; text: string } {
  const inc = unit === 'lb' ? 5 : 2.5;
  if (prevTarget.weight <= 0) {
    const nextReps = prevTarget.reps + 1;
    return {
      weight: 0,
      reps: nextReps,
      text: `Last BW × ${prevTarget.reps} · Try ${nextReps} reps`,
    };
  }
  const bumpedWeight = roundToGymWeight(prevTarget.weight + inc, unit);
  const bumpedReps = prevTarget.reps + 1;
  return {
    weight: bumpedWeight,
    reps: prevTarget.reps,
    text: `Last ${prevTarget.weight} × ${prevTarget.reps} · Try ${bumpedWeight}×${prevTarget.reps} or ${prevTarget.weight}×${bumpedReps}`,
  };
}

/**
 * Smart rest duration by lift type:
 * - Heavy compound (squat/hinge/push/pull/carry): 150s
 * - Moderate compound: 105s
 * - Isolation / core / mobility: 60s
 */
export function getSmartRestSeconds(
  catalogItem: ExerciseCatalogItem | undefined,
  fallbackSec: number,
  smartRestEnabled: boolean = true,
): number {
  if (!smartRestEnabled || !catalogItem) return fallbackSec;
  if (typeof catalogItem.restSeconds === 'number' && catalogItem.restSeconds >= 30) {
    return catalogItem.restSeconds;
  }
  if (catalogItem.mechanics === 'compound') {
    const heavy =
      catalogItem.movementPattern === 'squat' ||
      catalogItem.movementPattern === 'hinge' ||
      catalogItem.equipment.toLowerCase().includes('barbell');
    return heavy ? 150 : 105;
  }
  return 60;
}

export interface MuscleRecoveryStatus {
  muscleGroup: MuscleGroup;
  status: 'Ready' | 'Recovering' | 'Fatigued';
  readinessPct: number;
  hoursSince: number | null;
  lastSets: number;
}

/**
 * Calculates per-muscle recovery readiness from time elapsed since last trained
 * and volume, scaled modestly by the user's latest wristband recovery score.
 */
export function computeMuscleRecovery(
  workouts: WorkoutRecord[],
  latestRecoveryScore: number = 80,
  nowMs: number = Date.now(),
): MuscleRecoveryStatus[] {
  const groups: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'];
  const latestByGroup = new Map<MuscleGroup, { ms: number; sets: number }>();

  for (const w of workouts) {
    for (const ex of w.exercises) {
      const doneCount = ex.workingSets.filter((s) => s.completed).length;
      if (doneCount === 0) continue;
      const existing = latestByGroup.get(ex.muscleGroup);
      if (!existing || w.createdAtMs > existing.ms) {
        latestByGroup.set(ex.muscleGroup, { ms: w.createdAtMs, sets: doneCount });
      }
    }
  }

  // Big muscle groups need slightly more recovery than core/arms
  const targetHours: Record<MuscleGroup, number> = {
    Legs: 72,
    Back: 60,
    Chest: 60,
    Shoulders: 48,
    Arms: 42,
    Core: 36,
  };

  const scoreFactor = 0.85 + Math.max(0, Math.min(100, latestRecoveryScore)) / 400; // 0.85..1.10

  return groups.map((g) => {
    const info = latestByGroup.get(g);
    if (!info) {
      return {
        muscleGroup: g,
        status: 'Ready',
        readinessPct: 100,
        hoursSince: null,
        lastSets: 0,
      };
    }
    const hoursSince = Math.max(0, Math.round((nowMs - info.ms) / (60 * 60 * 1000)));
    const needed = targetHours[g] * (1 + Math.min(0.25, Math.max(0, info.sets - 4) * 0.03));
    const rawPct = Math.round(Math.min(100, (hoursSince / needed) * 100 * scoreFactor));
    const status: 'Ready' | 'Recovering' | 'Fatigued' =
      rawPct >= 82 ? 'Ready' : rawPct >= 48 ? 'Recovering' : 'Fatigued';
    return {
      muscleGroup: g,
      status,
      readinessPct: rawPct,
      hoursSince,
      lastSets: info.sets,
    };
  });
}

export interface WeeklyRecapSummary {
  sessions: number;
  totalVolume: number;
  prCount: number;
  muscleSplit: { muscleGroup: MuscleGroup; sets: number; pct: number }[];
  avgCalories: number;
  avgProtein: number;
  avgWaterMl: number;
  nutritionDaysLogged: number;
}

/**
 * 7-day Weekly Recap combining training split/PRs with private nutrition averages.
 */
export function computeWeeklyRecap(
  workouts: WorkoutRecord[],
  nutritionDays: Record<string, NutritionDayState>,
  dailyIntakeMap: Record<string, { waterMl: number; proteinG: number }>,
  now: Date = new Date(),
): WeeklyRecapSummary {
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    keys.push(formatDateKey(d));
  }
  const keySet = new Set(keys);

  const recent = workouts.filter((w) => keySet.has(w.dateKey));
  let totalVolume = 0;
  let prCount = 0;
  const setsByGroup = new Map<MuscleGroup, number>();
  let totalSets = 0;

  for (const w of recent) {
    totalVolume += w.totalVolume;
    prCount += w.prCount;
    for (const ex of w.exercises) {
      const count = ex.workingSets.filter((s) => s.completed).length;
      if (count > 0) {
        setsByGroup.set(ex.muscleGroup, (setsByGroup.get(ex.muscleGroup) ?? 0) + count);
        totalSets += count;
      }
    }
  }

  const muscleSplit = Array.from(setsByGroup.entries())
    .map(([muscleGroup, sets]) => ({
      muscleGroup,
      sets,
      pct: totalSets > 0 ? Math.round((sets / totalSets) * 100) : 0,
    }))
    .sort((a, b) => b.sets - a.sets);

  let calSum = 0;
  let pSum = 0;
  let waterSum = 0;
  let nutDays = 0;
  let waterDays = 0;

  for (const k of keys) {
    const entries = nutritionDays[k]?.entries ?? [];
    const intake = dailyIntakeMap[k];
    if (entries.length > 0) {
      nutDays += 1;
      calSum += entries.reduce((acc, e) => acc + e.calories, 0);
      pSum += entries.reduce((acc, e) => acc + e.protein, 0);
    }
    if (intake && intake.waterMl > 0) {
      waterDays += 1;
      waterSum += intake.waterMl;
    }
  }

  return {
    sessions: recent.length,
    totalVolume: Math.round(totalVolume),
    prCount,
    muscleSplit,
    avgCalories: nutDays > 0 ? Math.round(calSum / nutDays) : 0,
    avgProtein: nutDays > 0 ? Math.round(pSum / nutDays) : 0,
    avgWaterMl: waterDays > 0 ? Math.round(waterSum / waterDays) : 0,
    nutritionDaysLogged: nutDays,
  };
}

/**
 * Computes consecutive daily creatine streak & 7-day boolean strip (on-device only).
 */
export function computeCreatineStreak(
  allDays: Record<string, NutritionDayState>,
  creatineIds: string[],
  todayKey: string = formatDateKey(),
): {
  streak: number;
  last7: { dateKey: string; label: string; done: boolean }[];
} {
  const idSet = new Set(creatineIds);
  const tookOn = (key: string) => {
    const done = allDays[key]?.supplementsDone ?? [];
    return done.some((id) => idSet.has(id));
  };

  const today = new Date(`${todayKey}T12:00:00`);
  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const last7: { dateKey: string; label: string; done: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const k = formatDateKey(d);
    last7.push({
      dateKey: k,
      label: dayLabels[d.getDay()],
      done: tookOn(k),
    });
  }

  let streak = 0;
  const cursor = new Date(today);
  for (let i = 0; i < 120; i++) {
    const k = formatDateKey(cursor);
    if (tookOn(k)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // Allow today to still be unchecked without breaking yesterday's streak
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  return { streak, last7 };
}

/**
 * Case-insensitive multi-word token matching across arbitrary searchable strings.
 * Ensures queries like "vada pav", "mcspicy paneer", or "tarri misal" match regardless of word order.
 */
export function matchesMultiWordQuery(
  query: string,
  ...fields: (string | undefined)[]
): boolean {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return true;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const haystack = fields.filter(Boolean).join(' ').toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

const IRON_RANK_TIERS: { name: IronRankTierName; minXp: number }[] = [
  { name: 'Bronze', minXp: 0 },
  { name: 'Silver', minXp: 400 },
  { name: 'Gold', minXp: 1100 },
  { name: 'Obsidian', minXp: 2400 },
  { name: 'Apex', minXp: 4500 },
];

/**
 * Computes transparent IronRank XP, Tier progression, and earned 6-day Cycle Streak Shields
 * strictly from real logged workouts, PRs, completed daily cycles, wearable syncs, and crew cheers.
 */
export function computeIronRank(
  myWorkouts: WorkoutRecord[],
  myDailyLogs: DailyLogRecord[],
  myBiometricsMap: Record<string, BiometricDayRecord>,
  myReactionsGiven: ReactionRecord[],
  currentStreak: number,
  cardioXp = 0,
): IronRankSummary {
  const workoutXp = myWorkouts.length * 60;
  const totalPrs = myWorkouts.reduce((acc, w) => acc + Math.max(0, w.prCount || 0), 0);
  const prXp = totalPrs * 45;
  const perfectDays = myDailyLogs.filter(
    (d) => d.waterDone && d.foodDone && d.workoutDone,
  ).length;
  const perfectDayXp = perfectDays * 50;
  const syncCount = Object.values(myBiometricsMap).filter(
    (b) => b.steps > 0 || b.sleepMinutes > 0 || b.restingHr !== null,
  ).length;
  const syncXp = Math.min(syncCount, 365) * 15;
  const crewSupportXp = Math.min(myReactionsGiven.length, 200) * 10;
  const safeCardioXp = Math.max(0, Math.round(cardioXp));

  const xp = workoutXp + prXp + perfectDayXp + syncXp + crewSupportXp + safeCardioXp;

  let currentIdx = 0;
  for (let i = IRON_RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (xp >= IRON_RANK_TIERS[i].minXp) {
      currentIdx = i;
      break;
    }
  }
  const currentTier = IRON_RANK_TIERS[currentIdx];
  const next = IRON_RANK_TIERS[currentIdx + 1] ?? null;
  const span = next ? next.minXp - currentTier.minXp : 1;
  const progressPct = next
    ? Math.max(0, Math.min(100, Math.round(((xp - currentTier.minXp) / span) * 100)))
    : 100;

  const shieldsEarned = Math.floor(Math.max(0, currentStreak) / 6);
  const cycleProgressDays = Math.max(0, currentStreak) % 6;

  return {
    xp,
    tier: currentTier.name,
    nextTier: next?.name ?? null,
    tierFloorXp: currentTier.minXp,
    nextTierXp: next?.minXp ?? currentTier.minXp,
    progressPct,
    shieldsEarned,
    cycleProgressDays,
    xpBreakdown: {
      workouts: workoutXp,
      prs: prXp,
      perfectDays: perfectDayXp,
      syncs: syncXp,
      crewSupport: crewSupportXp,
      cardio: safeCardioXp,
    },
  };
}

/**
 * Generates contextual, human daily coaching copy based on clock hour and remaining targets.
 */
export function getDailyMomentumCopy(
  waterDone: boolean,
  foodDone: boolean,
  workoutDone: boolean,
  streakDays: number,
  waterLeftMl: number,
  missingMealLabels: string[],
): string {
  const hr = new Date().getHours();
  if (waterDone && foodDone && workoutDone) {
    return streakDays > 0
      ? `All 3 rings locked · Day ${streakDays} protected & alerts silenced.`
      : 'All 3 rings locked · Today’s poster is live in Crew Hub.';
  }
  const parts: string[] = [];
  if (!workoutDone) parts.push('Workout');
  if (!foodDone) {
    parts.push(
      missingMealLabels.length > 0 ? missingMealLabels.slice(0, 2).join(' & ') : 'Meals',
    );
  }
  if (!waterDone) parts.push(`${Math.max(0, waterLeftMl).toLocaleString('en-US')} ml water`);

  const prefix =
    hr < 12 ? 'Strong morning start' : hr < 17 ? 'Afternoon check-in' : 'Evening push';
  return `${prefix} · ${parts.join(' · ')} left to close today.`;
}

/**
 * Computes the shared Weekly Crew Challenge scoreboard & podium crowns (current Mon–Sat window).
 */
export function computeCrewChallenge(
  workouts: WorkoutRecord[],
  dailyLogs: DailyLogRecord[],
  leaderboard: CrewMemberSummary[],
  memberCount: number,
  unit: 'kg' | 'lb' = 'kg',
): CrewChallengeSummary {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day + 6) % 7;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - diffToMon);
  const weekStartKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;

  const weekWorkouts = workouts.filter((w) => w.dateKey >= weekStartKey);
  const weekPerfectLogs = dailyLogs.filter(
    (l) => l.dateKey >= weekStartKey && l.waterDone && l.foodDone && l.workoutDone,
  );

  const squad = Math.max(1, memberCount);
  const sessionGoal = squad * 4;
  const volumeGoal = unit === 'lb' ? squad * 28000 : squad * 12500;
  const perfectDayGoal = squad * 4;

  const totalSessions = weekWorkouts.length;
  const totalVolume = Math.round(weekWorkouts.reduce((acc, w) => acc + w.totalVolume, 0));
  const perfectDays = weekPerfectLogs.length;

  const byVol = [...leaderboard].filter((m) => m.volume > 0).sort((a, b) => b.volume - a.volume);
  const byPr = [...leaderboard].filter((m) => m.prCount > 0).sort((a, b) => b.prCount - a.prCount);
  const byStreak = [...leaderboard].filter((m) => m.streak > 0).sort((a, b) => b.streak - a.streak);

  return {
    weekStartKey,
    totalSessions,
    sessionGoal,
    totalVolume,
    volumeGoal,
    perfectDays,
    perfectDayGoal,
    volumeCrownUid: byVol[0]?.uid ?? null,
    prCrownUid: byPr[0]?.uid ?? null,
    streakCrownUid: byStreak[0]?.uid ?? null,
  };
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete';
export type FitnessGoal = 'lose' | 'maintain' | 'gain';
export type BiologicalSex = 'male' | 'female' | 'other';
export type BuildTarget = 'standard' | 'athletic';

export interface BodyPlanInput {
  heightCm: number;
  weightKg: number;
  age?: number;
  sex?: BiologicalSex;
  activityLevel?: ActivityLevel;
  fitnessGoal?: FitnessGoal;
  buildTarget?: BuildTarget;
}

export interface BodyPlanResult {
  bmi: number;
  idealBmi: number;
  bmiCategory: 'Underweight' | 'Healthy' | 'Overweight' | 'Obese';
  buildTarget: BuildTarget;
  healthyMinKg: number;
  healthyMaxKg: number;
  southAsianMaxKg: number;
  idealWeightMinKg: number;
  idealWeightMaxKg: number;
  idealWeightKg: number;
  weightDiffKg: number; // positive = above target, negative = below target
  bmr: number;
  tdee: number;
  targetCalories: number;
  dailyDelta: number; // negative = deficit, positive = surplus
  weeklyRateKg: number; // realistic kg/week toward goal (0 if maintaining or at target)
  estimatedWeeksToIdeal: number;
  estimatedGoalDateLabel: string | null;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterTargetMl: number;
  recommendedGoal: FitnessGoal;
}

/**
 * Calibrated for real desk-job lifters rather than manual laborers so calorie
 * targets for fat loss aren't inflated.
 */
const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.32,
  moderate: 1.45,
  active: 1.55,
  athlete: 1.75,
};

/**
 * Computes BMI, WHO global & South Asian healthy ranges, goal-aware ideal weight
 * (Standard healthy vs Lean & Muscular physique), calibrated Mifflin-St Jeor TDEE,
 * sustainable calorie deficit/surplus, realistic timeline, and daily macro/water targets.
 */
export function computeBodyPlan(input: BodyPlanInput): BodyPlanResult | null {
  const heightCm = Number(input.heightCm);
  const weightKg = Number(input.weightKg);
  if (
    !Number.isFinite(heightCm) ||
    !Number.isFinite(weightKg) ||
    heightCm < 120 ||
    heightCm > 240 ||
    weightKg < 30 ||
    weightKg > 250
  ) {
    return null;
  }

  const age = Math.min(90, Math.max(14, Math.round(Number(input.age) || 26)));
  const sex: BiologicalSex = input.sex ?? 'male';
  const activity: ActivityLevel = input.activityLevel ?? 'moderate';
  const buildTarget: BuildTarget =
    input.buildTarget ??
    (activity === 'moderate' || activity === 'active' || activity === 'athlete'
      ? 'athletic'
      : 'standard');

  const hM = heightCm / 100;
  const hSq = hM * hM;
  const bmi = Math.round((weightKg / hSq) * 10) / 10;
  const bmiCategory: BodyPlanResult['bmiCategory'] =
    bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy' : bmi < 30 ? 'Overweight' : 'Obese';

  // WHO global healthy range (BMI 18.5–24.9) & South Asian healthy cutoff (22.9)
  const healthyMinKg = Math.round(18.5 * hSq * 10) / 10;
  const healthyMaxKg = Math.round(24.9 * hSq * 10) / 10;
  const southAsianMaxKg = Math.round(22.9 * hSq * 10) / 10;

  // Target range adapts to chosen build so muscular lifters get practical goals
  let idealWeightMinKg = healthyMinKg;
  let idealWeightMaxKg = healthyMaxKg;
  let idealWeightKg = 0;

  if (buildTarget === 'athletic') {
    const minBmi = sex === 'female' ? 20.8 : sex === 'male' ? 22.8 : 21.8;
    const maxBmi = sex === 'female' ? 23.0 : sex === 'male' ? 24.9 : 24.0;
    idealWeightMinKg = Math.round(minBmi * hSq * 10) / 10;
    idealWeightMaxKg = Math.round(maxBmi * hSq * 10) / 10;
    idealWeightKg = Math.round(((idealWeightMinKg + idealWeightMaxKg) / 2) * 10) / 10;
  } else {
    // Classic Devine formula blended with BMI 21.8 midpoint, clamped inside healthy range
    const heightInches = heightCm / 2.54;
    const over60 = Math.max(0, heightInches - 60);
    const devineRaw =
      sex === 'female'
        ? 45.5 + 2.3 * over60
        : sex === 'male'
          ? 50 + 2.3 * over60
          : 47.75 + 2.3 * over60;
    const midBmi = 21.8 * hSq;
    idealWeightKg =
      Math.round(
        Math.min(healthyMaxKg - 1, Math.max(healthyMinKg + 1, (devineRaw + midBmi) / 2)) * 10,
      ) / 10;
  }

  const idealBmi = Math.round((idealWeightKg / hSq) * 10) / 10;

  const weightDiffKg = Math.round((weightKg - idealWeightKg) * 10) / 10;
  const recommendedGoal: FitnessGoal =
    bmi >= 25.2 || weightDiffKg > 2.5 ? 'lose' : bmi < 19.2 ? 'gain' : 'maintain';
  const goal: FitnessGoal = input.fitnessGoal ?? recommendedGoal;

  // Mifflin-St Jeor BMR & calibrated TDEE
  const sexOffset = sex === 'female' ? -161 : sex === 'male' ? 5 : -78;
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset);
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[activity]);

  const minSafeCalories = sex === 'female' ? 1200 : sex === 'male' ? 1500 : 1350;
  let dailyDelta = 0;
  if (goal === 'lose') {
    // Steady ~0.3–0.5 kg/week deficit; tapers smoothly as user nears target weight
    dailyDelta = weightDiffKg > 10 ? -550 : weightDiffKg > 4 ? -450 : -350;
  } else if (goal === 'gain') {
    dailyDelta = 260;
  }

  const targetCalories = Math.max(
    minSafeCalories,
    Math.round((tdee + dailyDelta) / 10) * 10,
  );
  const actualDelta = targetCalories - tdee;

  const absDiff = Math.abs(weightDiffKg);
  const movingTowardIdeal =
    absDiff >= 0.8 &&
    ((goal === 'lose' && weightDiffKg > 0 && actualDelta < 0) ||
      (goal === 'gain' && weightDiffKg < 0 && actualDelta > 0));

  // 1 kg body tissue ~ 7,700 kcal; clamp pace to safe realistic bounds
  const rawWeeklyRate = movingTowardIdeal ? (Math.abs(actualDelta) * 7) / 7700 : 0;
  const weeklyRateKg = movingTowardIdeal
    ? Math.round(Math.min(0.8, Math.max(0.2, rawWeeklyRate)) * 100) / 100
    : 0;
  const estimatedWeeksToIdeal =
    movingTowardIdeal && weeklyRateKg > 0
      ? Math.max(1, Math.min(156, Math.ceil(absDiff / weeklyRateKg)))
      : 0;

  let estimatedGoalDateLabel: string | null = null;
  if (estimatedWeeksToIdeal > 0) {
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + estimatedWeeksToIdeal * 7);
    estimatedGoalDateLabel = targetDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: targetDate.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  }

  // Macro targets anchored to target lean weight (higher protein when preserving dense muscle on a cut)
  const proteinPerKg =
    buildTarget === 'athletic'
      ? goal === 'lose'
        ? 2.2
        : goal === 'gain'
          ? 2.0
          : 1.9
      : goal === 'lose'
        ? 1.9
        : 1.6;
  const refWeight =
    goal === 'lose'
      ? Math.max(idealWeightKg, Math.min(weightKg, idealWeightKg * 1.05))
      : Math.max(weightKg, idealWeightKg * 0.96);
  const proteinTargetG = Math.min(260, Math.max(75, Math.round((refWeight * proteinPerKg) / 5) * 5));

  const fatKcal = Math.max(Math.round(targetCalories * 0.25), 40 * 9);
  const fatTargetG = Math.min(150, Math.max(40, Math.round(fatKcal / 9 / 5) * 5));

  const remainingKcal = Math.max(240, targetCalories - proteinTargetG * 4 - fatTargetG * 9);
  const carbsTargetG = Math.max(60, Math.round(remainingKcal / 4 / 5) * 5);

  // Hydration: 35 ml/kg + activity bonus, cleanly rounded to 250 ml increments
  const activityWaterBonus =
    activity === 'athlete' ? 750 : activity === 'active' ? 500 : activity === 'moderate' ? 350 : 200;
  const rawWater = weightKg * 35 + activityWaterBonus;
  const waterTargetMl = Math.min(6000, Math.max(2000, Math.round(rawWater / 250) * 250));

  return {
    bmi,
    idealBmi,
    bmiCategory,
    buildTarget,
    healthyMinKg,
    healthyMaxKg,
    southAsianMaxKg,
    idealWeightMinKg,
    idealWeightMaxKg,
    idealWeightKg,
    weightDiffKg,
    bmr,
    tdee,
    targetCalories,
    dailyDelta: actualDelta,
    weeklyRateKg,
    estimatedWeeksToIdeal,
    estimatedGoalDateLabel,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    waterTargetMl,
    recommendedGoal,
  };
}

export interface PosterSessionSummary {
  title: string | null;
  musclesLabel: string | null;
  combinedLabel: string | null;
  workingSetsCount: number;
  prCount: number;
}

/**
 * Extracts the routine/workout title and targeted muscle groups for a daily poster
 * directly from matching synced workouts (works retroactively with zero schema change).
 */
export function getPosterSessionSummary(
  log: Pick<DailyLogRecord, 'authorId' | 'dateKey'>,
  workouts: WorkoutRecord[],
): PosterSessionSummary {
  const matches = workouts.filter(
    (w) => w.authorId === log.authorId && w.dateKey === log.dateKey,
  );
  if (matches.length === 0) {
    return {
      title: null,
      musclesLabel: null,
      combinedLabel: null,
      workingSetsCount: 0,
      prCount: 0,
    };
  }

  const primary = matches.reduce((best, cur) =>
    cur.totalVolume >= best.totalVolume ? cur : best,
  );
  const muscleCounts = new Map<string, number>();
  let workingSetsCount = 0;
  let prCount = 0;
  for (const w of matches) {
    workingSetsCount += w.workingSetsCount || 0;
    prCount += w.prCount || 0;
    for (const ex of w.exercises || []) {
      const doneSets = (ex.workingSets || []).filter((s) => s.completed).length || 1;
      if (ex.muscleGroup) {
        muscleCounts.set(ex.muscleGroup, (muscleCounts.get(ex.muscleGroup) ?? 0) + doneSets);
      }
    }
  }
  const topMuscles = Array.from(muscleCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m);

  const title = matches.length > 1
    ? `${primary.title} +${matches.length - 1}`
    : primary.title?.trim() || null;
  const musclesLabel = topMuscles.length > 0 ? topMuscles.join(', ') : null;
  const combinedLabel =
    title && musclesLabel ? `${title} · ${musclesLabel}` : title || musclesLabel || null;

  return { title, musclesLabel, combinedLabel, workingSetsCount, prCount };
}

export function isPlaceholderDisplayName(name?: string | null): boolean {
  const cleaned = (name ?? '').trim().toLowerCase();
  return (
    cleaned.length === 0 ||
    cleaned === 'you' ||
    cleaned === 'member' ||
    cleaned === 'lifter' ||
    cleaned === 'teammate' ||
    cleaned === 'captain'
  );
}


