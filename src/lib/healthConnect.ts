import { Health, type HealthDataType } from '@capgo/capacitor-health';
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
 * Requests read-only Health Connect permissions and pulls today's + past 7 days
 * of wearable biometrics strictly on-device.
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
    if (rec && s.value > 0) rec.restingHr = Math.round(s.value);
  }
  for (const s of hrvAgg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec && s.value > 0) rec.hrvMs = Math.round(s.value);
  }
  for (const s of spo2Agg) {
    const rec = byDay.get(toDayKey(s.startDate));
    if (rec && s.value > 0) {
      rec.spo2Pct = Math.round(Math.min(100, s.value) * 10) / 10;
    }
  }

  // Sleep sessions & stages (attributed to wake-up morning dateKey)
  if (granted.includes('sleep')) {
    try {
      const sleepRes = await Health.readSamples({
        dataType: 'sleep',
        startDate: startIso,
        endDate: endIso,
        limit: 40,
      });
      for (const sample of sleepRes.samples ?? []) {
        const wakeKey = toDayKey(sample.endDate || sample.startDate);
        const rec = byDay.get(wakeKey);
        if (!rec) continue;

        const stages: SleepStagesBreakdown = rec.sleepStages ?? {
          deepMin: 0,
          remMin: 0,
          lightMin: 0,
          awakeMin: 0,
        };

        if (sample.hasStageData && Array.isArray(sample.stages) && sample.stages.length > 0) {
          for (const seg of sample.stages) {
            const mins = Math.max(0, Math.round(seg.durationMinutes || 0));
            if (seg.stage === 'deep') stages.deepMin += mins;
            else if (seg.stage === 'rem') stages.remMin += mins;
            else if (seg.stage === 'awake') stages.awakeMin += mins;
            else if (seg.stage === 'light' || seg.stage === 'asleep') stages.lightMin += mins;
          }
          rec.sleepStages = stages;
          rec.sleepMinutes = Math.max(
            rec.sleepMinutes,
            stages.deepMin + stages.remMin + stages.lightMin,
          );
        } else {
          // Fallback to total asleep duration
          const mins = Math.max(
            0,
            Math.round(
              sample.unit === 'minute'
                ? sample.value
                : (new Date(sample.endDate).getTime() - new Date(sample.startDate).getTime()) / 60000,
            ),
          );
          if (sample.sleepState === 'awake') {
            stages.awakeMin += mins;
          } else {
            rec.sleepMinutes += mins;
            stages.lightMin += mins;
          }
          rec.sleepStages = stages;
        }
      }
    } catch {
      // Leave sleep blank cleanly if device provider throws
    }
  }

  // Derive estimated sleep quality from duration + restorative stages (Deep + REM)
  // and record exactly which fields came from verified Health Connect sensors.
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
      if (hasRichStages) {
        const ratio = restorativeMin / Math.max(1, rec.sleepMinutes); // ideal ~0.40
        const stageScore = Math.min(100, Math.round((ratio / 0.4) * 100));
        rec.sleepQuality = Math.min(100, Math.round(durationScore * 0.65 + stageScore * 0.35));
      } else {
        rec.sleepQuality = durationScore;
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

  if (typeof today.sleepQuality === 'number' && today.sleepQuality > 0) {
    components.push({ score: Math.min(100, today.sleepQuality), weight: 0.45 });
  } else if (typeof today.sleepMinutes === 'number' && today.sleepMinutes > 0) {
    components.push({
      score: Math.min(100, Math.round((today.sleepMinutes / 480) * 100)),
      weight: 0.45,
    });
  }

  if (typeof today.restingHr === 'number' && today.restingHr > 0) {
    if (baselineRhr && baselineRhr > 0) {
      // Lower RHR than baseline improves recovery; higher RHR lowers it
      const delta = baselineRhr - today.restingHr;
      const rhrScore = Math.max(20, Math.min(100, Math.round(80 + delta * 4)));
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
