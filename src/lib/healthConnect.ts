import { Health, type HealthDataType, type HealthSample, type SleepStage } from '@capgo/capacitor-health';
import type { BiometricDayRecord, SleepStagesBreakdown } from '../types';
import { formatDateKey } from '../data/exercises';
import { isNativePlatform } from './nativeBridge';

const READ_TYPES: HealthDataType[] = [
  'steps',
  'distance',
  'calories',
  'sleep',
  'restingHeartRate',
  'heartRateVariability',
  'oxygenSaturation',
];

export interface HealthAvailability {
  available: boolean;
  reason?: string;
}

export async function checkHealthConnectAvailability(): Promise<HealthAvailability> {
  if (!isNativePlatform()) {
    return {
      available: false,
      reason: 'Available inside the IronCrew Android APK via Health Connect.',
    };
  }
  try {
    const res = await Health.isAvailable();
    return {
      available: Boolean(res.available),
      reason: res.reason,
    };
  } catch {
    return {
      available: false,
      reason: 'Install or enable Health Connect in Android Settings.',
    };
  }
}

export async function openHealthConnectSettingsSafely(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await Health.openHealthConnectSettings();
  } catch {
    // ignore if unavailable
  }
}

/**
 * Pure helper: deduplicates overlapping sleep sessions written by multiple apps
 * (e.g. Noise Fit + Google Fit / Google Health writing the same overnight sleep
 * into Health Connect, which previously doubled 4h 25m into 8h 50m).
 *
 * Returns separated Main Sleep and Nap totals so IronCrew matches Google Health
 * and Noise to the minute.
 */
export function resolveDeduplicatedSleepForDay(samples: HealthSample[]): {
  mainSleepMinutes: number;
  napMinutes: number;
  sleepStages?: SleepStagesBreakdown;
} {
  if (!samples || samples.length === 0) {
    return { mainSleepMinutes: 0, napMinutes: 0 };
  }

  const getDurationMin = (s: HealthSample): number => {
    if (s.hasStageData && Array.isArray(s.stages) && s.stages.length > 0) {
      const seenSegs = new Set<string>();
      let asleep = 0;
      for (const seg of s.stages) {
        const key = `${seg.startDate || ''}|${seg.endDate || ''}|${seg.stage}`;
        if (seenSegs.has(key)) continue;
        seenSegs.add(key);
        if (seg.stage !== 'awake') {
          asleep += Math.max(0, Math.round(seg.durationMinutes || 0));
        }
      }
      if (asleep > 0) return asleep;
    }
    if (s.unit === 'minute' && Number.isFinite(s.value) && s.value > 0) {
      return Math.round(s.value);
    }
    const startMs = new Date(s.startDate).getTime();
    const endMs = new Date(s.endDate).getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      return Math.round((endMs - startMs) / 60000);
    }
    return 0;
  };

  const getSourcePriority = (s: HealthSample): number => {
    const id = `${s.sourceId ?? ''} ${s.sourceName ?? ''} ${s.deviceType ?? ''}`.toLowerCase();
    // Prefer direct band/watch hardware records over generic phone aggregators
    if (id.includes('watch') || id.includes('fitnessband') || id.includes('ring')) return 3;
    if (id.includes('noise') || id.includes('garmin') || id.includes('samsung') || id.includes('fitbit')) return 2;
    return 1;
  };

  const normalized = samples
    .map((s) => {
      const startMs = new Date(s.startDate).getTime();
      const endMs = new Date(s.endDate || s.startDate).getTime();
      const durationMin = getDurationMin(s);
      return {
        sample: s,
        startMs: Number.isFinite(startMs) ? startMs : 0,
        endMs: Number.isFinite(endMs) && endMs > startMs ? endMs : (Number.isFinite(startMs) ? startMs + durationMin * 60000 : 0),
        durationMin,
        hasStages: Boolean(s.hasStageData && Array.isArray(s.stages) && s.stages.length > 0),
        sourcePrio: getSourcePriority(s),
        isAwakeOnly: !s.hasStageData && s.sleepState === 'awake',
      };
    })
    .filter((item) => item.durationMin > 0 && !item.isAwakeOnly);

  if (normalized.length === 0) {
    return { mainSleepMinutes: 0, napMinutes: 0 };
  }

  // Sort best-first: stage data -> wearable band source -> longer duration
  normalized.sort((a, b) => {
    if (a.hasStages !== b.hasStages) return a.hasStages ? -1 : 1;
    if (a.sourcePrio !== b.sourcePrio) return b.sourcePrio - a.sourcePrio;
    return b.durationMin - a.durationMin;
  });

  // Drop overlapping duplicate sessions (>= 30% overlap of the shorter session)
  const unique: typeof normalized = [];
  for (const cand of normalized) {
    const overlapsExisting = unique.some((kept) => {
      if (cand.startMs === 0 || kept.startMs === 0) return false;
      const overlapMs = Math.max(0, Math.min(cand.endMs, kept.endMs) - Math.max(cand.startMs, kept.startMs));
      const shorterMs = Math.max(60_000, Math.min(cand.endMs - cand.startMs, kept.endMs - kept.startMs));
      return overlapMs / shorterMs >= 0.3;
    });
    if (!overlapsExisting) {
      unique.push(cand);
    }
  }

  // Pick longest unique session as Main Sleep; shorter non-overlapping sessions (< 3h) are Naps
  unique.sort((a, b) => b.durationMin - a.durationMin);
  const main = unique[0];
  const napSessions = unique.slice(1);
  const napMinutes = napSessions.reduce((acc, n) => acc + n.durationMin, 0);

  let sleepStages: SleepStagesBreakdown | undefined;
  if (main.hasStages && Array.isArray(main.sample.stages)) {
    const seenSegs = new Set<string>();
    const stages: SleepStagesBreakdown = { deepMin: 0, remMin: 0, lightMin: 0, awakeMin: 0 };
    const stageList: SleepStage[] = main.sample.stages;
    for (const seg of stageList) {
      const key = `${seg.startDate || ''}|${seg.endDate || ''}|${seg.stage}`;
      if (seenSegs.has(key)) continue;
      seenSegs.add(key);
      const mins = Math.max(0, Math.round(seg.durationMinutes || 0));
      if (seg.stage === 'deep') stages.deepMin += mins;
      else if (seg.stage === 'rem') stages.remMin += mins;
      else if (seg.stage === 'awake') stages.awakeMin += mins;
      else if (seg.stage === 'light' || seg.stage === 'asleep') stages.lightMin += mins;
    }
    const asleepSum = stages.deepMin + stages.remMin + stages.lightMin;
    if (asleepSum > 0) {
      sleepStages = stages;
    }
  }

  const mainSleepMinutes = sleepStages
    ? sleepStages.deepMin + sleepStages.remMin + sleepStages.lightMin
    : main.durationMin;

  return {
    mainSleepMinutes,
    napMinutes,
    sleepStages,
  };
}

/**
 * Pulls verified steps, distance, and active calories for a specific walk/run window
 * directly from Health Connect / Google Fit (no fake GPS step guessing).
 */
export async function queryHealthConnectWindow(
  startMs: number,
  endMs: number,
): Promise<{ steps: number; distanceMeters: number; activeCalories: number } | null> {
  if (!isNativePlatform()) return null;
  try {
    const availability = await Health.isAvailable();
    if (!availability.available) return null;

    const startDate = new Date(Math.max(0, startMs - 60_000)).toISOString();
    const endDate = new Date(endMs + 60_000).toISOString();

    const readSum = async (dataType: HealthDataType): Promise<number> => {
      try {
        const res = await Health.queryAggregated({
          dataType,
          startDate,
          endDate,
          bucket: 'hour',
          aggregation: 'sum',
        });
        return (res.samples ?? []).reduce((sum, s) => sum + (Number(s.value) || 0), 0);
      } catch {
        return 0;
      }
    };

    const [steps, distanceMeters, activeCalories] = await Promise.all([
      readSum('steps'),
      readSum('distance'),
      readSum('calories'),
    ]);

    return {
      steps: Math.max(0, Math.round(steps)),
      distanceMeters: Math.max(0, Math.round(distanceMeters)),
      activeCalories: Math.max(0, Math.round(activeCalories)),
    };
  } catch {
    return null;
  }
}

/**
 * Requests read-only Health Connect permissions and pulls today's + past 7 days
 * of wearable biometrics strictly on-device with strict sleep deduplication.
 */
export async function syncHealthConnectRange(days: number = 7): Promise<{
  records: BiometricDayRecord[];
  grantedTypes: HealthDataType[];
}> {
  if (!isNativePlatform()) {
    throw new Error('Health Connect is available inside the IronCrew Android APK.');
  }

  const availability = await Health.isAvailable();
  if (!availability.available) {
    throw new Error('Health Connect is not available on this device. Install it from the Play Store.');
  }

  const authStatus = await Health.requestAuthorization({
    read: READ_TYPES,
    requestHistoryAccess: false,
  });

  const granted = authStatus.readAuthorized ?? [];
  if (granted.length === 0) {
    throw new Error('No Health Connect read permissions granted.');
  }

  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);
  const startIso = start.toISOString();
  const endIso = now.toISOString();

  // Seed empty bucket per day key
  const byDay = new Map<string, BiometricDayRecord>();
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = formatDateKey(d);
    byDay.set(key, {
      dateKey: key,
      source: 'health-connect',
      steps: 0,
      distanceMeters: 0,
      activeCalories: 0,
      restingHr: null,
      hrvMs: null,
      spo2Pct: null,
      sleepMinutes: 0,
      napMinutes: 0,
      sleepQuality: null,
      recoveryScore: null,
      strainScore: null,
      syncedAtMs: Date.now(),
    });
  }

  const safeQueryAgg = async (
    dataType: HealthDataType,
    aggregation: 'sum' | 'average',
  ) => {
    if (!granted.includes(dataType)) return [];
    try {
      const res = await Health.queryAggregated({
        dataType,
        startDate: startIso,
        endDate: endIso,
        bucket: 'day',
        aggregation,
      });
      return res.samples ?? [];
    } catch {
      return [];
    }
  };

  const [stepsAgg, distAgg, calAgg, rhrAgg, hrvAgg, spo2Agg] = await Promise.all([
    safeQueryAgg('steps', 'sum'),
    safeQueryAgg('distance', 'sum'),
    safeQueryAgg('calories', 'sum'),
    safeQueryAgg('restingHeartRate', 'average'),
    safeQueryAgg('heartRateVariability', 'average'),
    safeQueryAgg('oxygenSaturation', 'average'),
  ]);

  const toDayKey = (iso: string) => formatDateKey(new Date(iso));

  for (const s of stepsAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec) rec.steps = Math.round(s.value || 0);
  }
  for (const s of distAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec) rec.distanceMeters = Math.round(s.value || 0);
  }
  for (const s of calAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec) rec.activeCalories = Math.round(s.value || 0);
  }
  for (const s of rhrAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec && s.value >= 35 && s.value <= 130) rec.restingHr = Math.round(s.value);
  }
  for (const s of hrvAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec && s.value >= 5 && s.value <= 250) rec.hrvMs = Math.round(s.value);
  }
  for (const s of spo2Agg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec && s.value >= 70 && s.value <= 100) {
      rec.spo2Pct = Math.round(s.value * 10) / 10;
    }
  }

  // Sleep sessions & stages — grouped by wake-up day and strictly deduplicated across providers
  if (granted.includes('sleep')) {
    try {
      const sleepRes = await Health.readSamples({
        dataType: 'sleep',
        startDate: startIso,
        endDate: endIso,
        limit: 80,
      });
      const sleepByDay = new Map<string, HealthSample[]>();
      for (const sample of sleepRes.samples ?? []) {
        const wakeKey = toDayKey(sample.endDate || sample.startDate);
        if (!byDay.has(wakeKey)) continue;
        const arr = sleepByDay.get(wakeKey) ?? [];
        arr.push(sample);
        sleepByDay.set(wakeKey, arr);
      }
      for (const [wakeKey, samples] of sleepByDay.entries()) {
        const rec = byDay.get(wakeKey);
        if (!rec) continue;
        const dedup = resolveDeduplicatedSleepForDay(samples);
        rec.sleepMinutes = dedup.mainSleepMinutes;
        rec.napMinutes = dedup.napMinutes;
        if (dedup.sleepStages) {
          rec.sleepStages = dedup.sleepStages;
        }
      }
    } catch {
      // Leave sleep blank cleanly if device provider throws
    }
  }

  // Derive realistic sleep quality from Main Sleep + restorative stages (Deep + REM) + tiny nap bonus
  for (const rec of byDay.values()) {
    const sf: string[] = [];
    if (rec.steps > 0) sf.push('steps');
    if (rec.activeCalories > 0) sf.push('activeCalories');
    if (rec.restingHr && rec.restingHr > 0) sf.push('restingHr');
    if (rec.hrvMs && rec.hrvMs > 0) sf.push('hrvMs');
    if (rec.spo2Pct && rec.spo2Pct > 0) sf.push('spo2Pct');
    if (rec.sleepMinutes > 0) {
      sf.push('sleepMinutes');
      const durationScore = Math.min(100, Math.round((rec.sleepMinutes / 480) * 100));
      const restorativeMin =
        (rec.sleepStages?.deepMin ?? 0) + (rec.sleepStages?.remMin ?? 0);
      const hasRichStages = restorativeMin > 0;
      const napBonus = rec.napMinutes && rec.napMinutes >= 20 ? Math.min(6, Math.round(rec.napMinutes / 20)) : 0;
      if (hasRichStages) {
        const ratio = restorativeMin / Math.max(1, rec.sleepMinutes); // ideal ~0.40
        const stageScore = Math.min(100, Math.round((ratio / 0.4) * 100));
        rec.sleepQuality = Math.min(100, Math.round(durationScore * 0.72 + stageScore * 0.28) + napBonus);
      } else {
        rec.sleepQuality = Math.min(100, durationScore + napBonus);
      }
      sf.push('sleepQuality');
    }
    rec.syncedFields = sf;
    rec.manualFields = [];
  }

  const sorted = Array.from(byDay.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return { records: sorted, grantedTypes: granted };
}

/**
 * Estimates Recovery Readiness (0–100%) transparently from sleep quality,
 * resting HR delta vs. baseline, and HRV delta vs. baseline.
 */
export function computeEstimatedRecovery(
  today: {
    sleepMinutes?: number;
    sleepQuality?: number | null;
    restingHr?: number | null;
    hrvMs?: number | null;
  },
  baselineRhr: number | null,
  baselineHrv: number | null,
): number {
  const components: { score: number; weight: number }[] = [];

  if (typeof today.sleepMinutes === 'number' && today.sleepMinutes > 0) {
    const durationScore = Math.min(100, Math.round((today.sleepMinutes / 480) * 100));
    const qualScore =
      typeof today.sleepQuality === 'number' && today.sleepQuality > 0
        ? Math.min(100, today.sleepQuality)
        : durationScore;
    // Penalize short sleep honestly even if stage ratio looks high
    const blended = Math.min(qualScore, Math.round(durationScore * 0.75 + qualScore * 0.25));
    components.push({ score: blended, weight: 0.48 });
  } else if (typeof today.sleepQuality === 'number' && today.sleepQuality > 0) {
    components.push({ score: Math.min(100, today.sleepQuality), weight: 0.48 });
  }

  if (typeof today.restingHr === 'number' && today.restingHr > 0) {
    if (baselineRhr && baselineRhr > 0) {
      const delta = baselineRhr - today.restingHr;
      const rhrScore = Math.max(20, Math.min(100, Math.round(80 + delta * 4.5)));
      components.push({ score: rhrScore, weight: 0.28 });
    } else {
      const rhrScore = Math.max(30, Math.min(100, Math.round(115 - today.restingHr)));
      components.push({ score: rhrScore, weight: 0.22 });
    }
  }

  if (typeof today.hrvMs === 'number' && today.hrvMs > 0) {
    if (baselineHrv && baselineHrv > 0) {
      const pct = today.hrvMs / baselineHrv;
      const hrvScore = Math.max(20, Math.min(100, Math.round(pct * 85)));
      components.push({ score: hrvScore, weight: 0.32 });
    } else {
      const hrvScore = Math.max(30, Math.min(100, Math.round((today.hrvMs / 75) * 85)));
      components.push({ score: hrvScore, weight: 0.25 });
    }
  }

  if (components.length === 0) return 0;
  const totalW = components.reduce((a, c) => a + c.weight, 0);
  const weighted = components.reduce((a, c) => a + c.score * c.weight, 0);
  return Math.max(0, Math.min(100, Math.round(weighted / totalW)));
}

/**
 * Estimates Daily Effort / Strain (0–21) blending IronCrew working volume,
 * wearable active calories, and daily steps.
 */
export function computeEstimatedStrain(
  workingVolume: number,
  activeCalories: number,
  steps: number,
): number {
  const liftLoad = Math.min(11, Math.log10(Math.max(1, workingVolume) / 500 + 1) * 7.2);
  const calLoad = Math.min(7, (Math.max(0, activeCalories) / 600) * 5.2);
  const stepLoad = Math.min(5, (Math.max(0, steps) / 10000) * 3.8);
  const total = Math.min(21, liftLoad + calLoad + stepLoad);
  return Math.round(total * 10) / 10;
}
