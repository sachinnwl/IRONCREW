import type {
  BiometricDayRecord,
  CardioActivityType,
  GeoPoint,
  LocalCardioSession,
} from '../types';

export const GYM_PRESENCE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours auto-expiry
export const MAX_GPS_ACCURACY_M = 30;
export const MIN_GPS_STEP_M = 8;

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Checks whether a crew member's opt-in gym check-in is still active (within 3h TTL).
 */
export function isMemberAtGymNow(
  member: { atGym?: boolean; gymCheckInAtMs?: number },
  nowMs: number = Date.now(),
): boolean {
  if (!member.atGym || !member.gymCheckInAtMs) return false;
  return nowMs - member.gymCheckInAtMs < GYM_PRESENCE_TTL_MS && member.gymCheckInAtMs <= nowMs + 60_000;
}

/**
 * Anti-jitter GPS filter:
 * - Drops noisy readings (> 30m accuracy)
 * - Drops micro-drift (< 8m)
 * - Drops implausible teleport spikes (> 3.5 m/s walk, > 9 m/s run)
 */
export function filterGpsPoint(
  prev: GeoPoint | null,
  next: GeoPoint,
  mode: CardioActivityType,
): { accepted: boolean; deltaMeters: number; reason?: string } {
  if (
    !Number.isFinite(next.lat) ||
    !Number.isFinite(next.lng) ||
    Math.abs(next.lat) > 90 ||
    Math.abs(next.lng) > 180
  ) {
    return { accepted: false, deltaMeters: 0, reason: 'invalid' };
  }

  if (typeof next.accuracy === 'number' && next.accuracy > MAX_GPS_ACCURACY_M) {
    return { accepted: false, deltaMeters: 0, reason: 'low-accuracy' };
  }

  if (!prev) {
    return { accepted: true, deltaMeters: 0 };
  }

  const deltaMeters = haversineMeters(prev, next);
  if (deltaMeters < MIN_GPS_STEP_M) {
    return { accepted: false, deltaMeters: 0, reason: 'drift' };
  }

  const dtSec = Math.max(0.5, (next.timestamp - prev.timestamp) / 1000);
  const speedMs = deltaMeters / dtSec;
  const maxSpeedMs = mode === 'run' ? 9 : 3.5;
  if (speedMs > maxSpeedMs) {
    return { accepted: false, deltaMeters: 0, reason: 'spike' };
  }

  return { accepted: true, deltaMeters };
}

export function estimateCardioMetrics(
  distanceMeters: number,
  durationSec: number,
  mode: CardioActivityType,
  weightKg = 72,
  heightCm?: number,
): {
  paceSecPerKm: number;
  approxSteps: number;
  caloriesBurned: number;
  speedKmh: number;
} {
  const safeDist = Math.max(0, distanceMeters);
  const safeDur = Math.max(0, durationSec);
  const safeWeight = Math.max(30, Math.min(220, Number.isFinite(weightKg) ? weightKg : 72));

  const distanceKm = safeDist / 1000;
  const speedKmh = safeDur > 0 ? distanceKm / (safeDur / 3600) : 0;
  const paceSecPerKm =
    safeDist >= 100 && safeDur > 0 ? Math.min(3599, Math.round(safeDur / distanceKm)) : 0;

  // Stride length scales gently with height when available
  const baseStrideWalk = heightCm && heightCm >= 120 && heightCm <= 230 ? (heightCm * 0.415) / 100 : 0.76;
  const baseStrideRun = heightCm && heightCm >= 120 && heightCm <= 230 ? (heightCm * 0.62) / 100 : 1.04;
  const strideM = mode === 'run' ? baseStrideRun : baseStrideWalk;
  const approxSteps = Math.max(0, Math.round(safeDist / Math.max(0.5, strideM)));

  // Speed-adjusted MET formula for realistic kcal estimate
  let met = mode === 'run' ? 8.8 : 3.6;
  if (mode === 'run') {
    if (speedKmh >= 12) met = 11.2;
    else if (speedKmh >= 10) met = 9.8;
    else if (speedKmh >= 8) met = 8.8;
    else if (speedKmh > 0) met = 7.4;
  } else {
    if (speedKmh >= 6.4) met = 4.8;
    else if (speedKmh >= 5.2) met = 3.9;
    else if (speedKmh >= 4) met = 3.4;
    else if (speedKmh > 0) met = 2.8;
  }

  const hours = safeDur / 3600;
  const caloriesBurned = Math.max(0, Math.round(met * safeWeight * hours));

  return { paceSecPerKm, approxSteps, caloriesBurned, speedKmh };
}

export interface DeduplicatedDailyTotals {
  steps: number;
  distanceMeters: number;
  activeCalories: number;
  hcSteps: number;
  gpsSteps: number;
  unsyncedGpsSteps: number;
  gpsDistanceMeters: number;
  gpsCalories: number;
  sessionCount: number;
  sourceBadge: 'Health Connect' | 'GPS Track' | 'Synced' | 'Manual' | 'None';
}

/**
 * Zero-duplicate step, distance, and active calorie aggregation for a single dateKey.
 *
 * Rules:
 * - Never blindly add Health Connect + GPS totals.
 * - When Health Connect synced today:
 *   - Sessions ending AFTER `bioRecord.syncedAtMs` haven't synced into HC yet -> add them immediately.
 *   - Sessions ending AT/BEFORE `bioRecord.syncedAtMs` may already live inside HC -> compare with max().
 * - Without Health Connect: use max(manualBio, sumOfGpsSessions) so manual entries never double-count.
 */
export function computeDeduplicatedDailyTotals(
  dateKey: string,
  bioRecord: BiometricDayRecord | null | undefined,
  localSessions: LocalCardioSession[],
): DeduplicatedDailyTotals {
  const daySessions = localSessions.filter((s) => s.dateKey === dateKey);
  const gpsSteps = daySessions.reduce((sum, s) => sum + Math.max(0, s.approxSteps), 0);
  const gpsDistanceMeters = daySessions.reduce((sum, s) => sum + Math.max(0, s.distanceMeters), 0);
  const gpsCalories = daySessions.reduce((sum, s) => sum + Math.max(0, s.caloriesBurned), 0);

  if (!bioRecord) {
    return {
      steps: gpsSteps,
      distanceMeters: gpsDistanceMeters,
      activeCalories: gpsCalories,
      hcSteps: 0,
      gpsSteps,
      unsyncedGpsSteps: gpsSteps,
      gpsDistanceMeters,
      gpsCalories,
      sessionCount: daySessions.length,
      sourceBadge: daySessions.length > 0 ? 'GPS Track' : 'None',
    };
  }

  const baseSteps = Math.max(0, bioRecord.steps || 0);
  const baseDistance = Math.max(0, bioRecord.distanceMeters || 0);
  const baseCalories = Math.max(0, bioRecord.activeCalories || 0);

  if (bioRecord.source === 'health-connect') {
    const syncMs = bioRecord.syncedAtMs || 0;
    const unsynced = daySessions.filter((s) => s.endMs > syncMs);
    const unsyncedGpsSteps = unsynced.reduce((sum, s) => sum + Math.max(0, s.approxSteps), 0);
    const unsyncedDist = unsynced.reduce((sum, s) => sum + Math.max(0, s.distanceMeters), 0);
    const unsyncedCal = unsynced.reduce((sum, s) => sum + Math.max(0, s.caloriesBurned), 0);

    const steps = Math.max(baseSteps + unsyncedGpsSteps, gpsSteps);
    const distanceMeters = Math.max(baseDistance + unsyncedDist, gpsDistanceMeters);
    const activeCalories = Math.max(baseCalories + unsyncedCal, gpsCalories);

    const hasBoth = baseSteps > 0 && daySessions.length > 0;
    return {
      steps,
      distanceMeters,
      activeCalories,
      hcSteps: baseSteps,
      gpsSteps,
      unsyncedGpsSteps,
      gpsDistanceMeters,
      gpsCalories,
      sessionCount: daySessions.length,
      sourceBadge: hasBoth ? 'Synced' : daySessions.length > 0 ? 'GPS Track' : 'Health Connect',
    };
  }

  // Manual biometrics entry — take max() so a GPS walk doesn't double-count
  const steps = Math.max(baseSteps, gpsSteps);
  const distanceMeters = Math.max(baseDistance, gpsDistanceMeters);
  const activeCalories = Math.max(baseCalories, gpsCalories);
  return {
    steps,
    distanceMeters,
    activeCalories,
    hcSteps: 0,
    gpsSteps,
    unsyncedGpsSteps: gpsSteps > baseSteps ? gpsSteps - baseSteps : 0,
    gpsDistanceMeters,
    gpsCalories,
    sessionCount: daySessions.length,
    sourceBadge:
      daySessions.length > 0 && gpsSteps >= baseSteps
        ? 'GPS Track'
        : baseSteps > 0
          ? 'Manual'
          : 'None',
  };
}

/**
 * Computes IronRank XP earned from a single walk/run session.
 * Base +35 XP for a meaningful effort (>= 300m or >= 5 min) + 15 XP per km + 50 XP daily target bonus.
 */
export function computeSessionRewardXp(
  session: { distanceMeters: number; durationSec: number },
  hitDailyStepTargetNow: boolean,
  alreadyClaimedTargetBonusToday: boolean,
): { totalXp: number; baseXp: number; distanceXp: number; targetBonusXp: number } {
  const hasRealEffort = session.distanceMeters >= 100 || session.durationSec >= 300;
  if (!hasRealEffort) {
    return { totalXp: 0, baseXp: 0, distanceXp: 0, targetBonusXp: 0 };
  }
  const meaningful = session.distanceMeters >= 300 || session.durationSec >= 300;
  const baseXp = meaningful ? 35 : 10;
  const distanceXp = Math.round((Math.max(0, session.distanceMeters) / 1000) * 15);
  const targetBonusXp = hitDailyStepTargetNow && !alreadyClaimedTargetBonusToday ? 50 : 0;
  return {
    totalXp: baseXp + distanceXp + targetBonusXp,
    baseXp,
    distanceXp,
    targetBonusXp,
  };
}

/**
 * Aggregates lifetime cardio XP for IronRank breakdown.
 */
export function computeTotalCardioXp(
  sessions: LocalCardioSession[],
  stepTarget = 8000,
): number {
  let xp = 0;
  const byDay = new Map<string, number>();

  for (const s of sessions) {
    const hasRealEffort = s.distanceMeters >= 100 || s.durationSec >= 300;
    if (!hasRealEffort) continue;
    const meaningful = s.distanceMeters >= 300 || s.durationSec >= 300;
    xp += meaningful ? 35 : 10;
    xp += Math.round((Math.max(0, s.distanceMeters) / 1000) * 15);
    byDay.set(s.dateKey, (byDay.get(s.dateKey) ?? 0) + Math.max(0, s.approxSteps));
  }

  for (const daySteps of byDay.values()) {
    if (daySteps >= stepTarget) xp += 50;
  }

  return xp;
}

export function formatDistanceKm(meters: number): string {
  const km = Math.max(0, meters) / 1000;
  return km < 10 ? km.toFixed(2) : km.toFixed(1);
}

export function formatDurationClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatPace(secPerKm: number): string {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3599) {
    return '--:--';
  }
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s === 60 ? 59 : s).padStart(2, '0')}`;
}
