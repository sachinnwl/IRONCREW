import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  RefreshCw,
  Scale,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Wind,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BiometricDayRecord,
  DailyLogRecord,
  LocalCardioSession,
  MealSlot,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { computeBodyPlan, computeMuscleRecovery } from '../lib/analytics';
import { computeDeduplicatedDailyTotals } from '../lib/geoActivity';
import {
  checkHealthConnectAvailability,
  computeEstimatedRecovery,
  computeEstimatedStrain,
  openHealthConnectSettingsSafely,
} from '../lib/healthConnect';
import { isNativePlatform } from '../lib/nativeBridge';
import type { DailyIntake } from './DailyTargetsCard';

interface Props {
  settings: UserSettings;
  todayLog: DailyLogRecord;
  dailyLogs: DailyLogRecord[];
  workouts: WorkoutRecord[];
  currentUid: string;
  biometricsMap: Record<string, BiometricDayRecord>;
  syncingHealth: boolean;
  onSyncHealthConnect: () => Promise<void>;
  onUpdateTodayBiometrics: (patch: Partial<BiometricDayRecord>) => void;
  onUpdateTodayMetrics: (
    patch: Partial<
      Pick<DailyLogRecord, 'recoveryScore' | 'restingHr' | 'strain' | 'sleepHours' | 'sleepQuality'>
    >,
  ) => void;
  onToggleDailyTask?: never;
  onJumpToTrain: () => void;
  onOpenBodyProfile?: () => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  todayIntake: DailyIntake;
  onChangeWater: (deltaMl: number) => void;
  caloriesLogged?: number;
  mealCount?: number;
  missingMainMeals?: MealSlot[];
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
  localCardioSessions?: LocalCardioSession[];
  onOpenRunTracker?: () => void;
}

type RecoveryTab = 'overview' | 'body' | 'trends';
type TrendMode = 'recovery' | 'steps' | 'cardio';

function formatSleepDuration(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '—';
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatSyncTime(ms?: number): string {
  if (!ms) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString();
}

export const AuditView: React.FC<Props> = ({
  settings,
  todayLog,
  dailyLogs,
  workouts,
  currentUid,
  biometricsMap,
  syncingHealth,
  onSyncHealthConnect,
  onUpdateTodayBiometrics,
  onUpdateTodayMetrics,
  onJumpToTrain,
  onOpenBodyProfile,
  onNotify,
  todayIntake,
  missingMainMeals = [],
  onOpenNutrition,
  localCardioSessions = [],
  onOpenRunTracker,
}) => {
  const native = isNativePlatform();
  const [hcAvailable, setHcAvailable] = useState<boolean>(false);
  const [hcHint, setHcHint] = useState<string>('');
  const [showFitGuide, setShowFitGuide] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<RecoveryTab>('overview');
  const [trendMode, setTrendMode] = useState<TrendMode>('recovery');

  const todayBio = biometricsMap[todayLog.dateKey];
  const hasHealthData = Boolean(
    todayBio &&
      (todayBio.source === 'health-connect' ||
        todayBio.steps > 0 ||
        todayBio.sleepMinutes > 0 ||
        todayBio.hrvMs !== null ||
        todayBio.spo2Pct !== null),
  );

  // Manual backup drawer stays collapsed by default when Health Connect data is present
  const [manualOpen, setManualOpen] = useState<boolean>(!hasHealthData);

  useEffect(() => {
    checkHealthConnectAvailability()
      .then((res) => {
        setHcAvailable(res.available);
        setHcHint(res.reason || '');
      })
      .catch(() => {});
  }, []);

  const baselineStats = useMemo(() => {
    const recent = Object.values(biometricsMap)
      .filter((r) => r.dateKey !== todayLog.dateKey)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 7);
    const rhrs = recent.map((r) => r.restingHr).filter((v): v is number => typeof v === 'number' && v > 0);
    const hrvs = recent.map((r) => r.hrvMs).filter((v): v is number => typeof v === 'number' && v > 0);
    return {
      rhr: rhrs.length > 0 ? Math.round(rhrs.reduce((a, b) => a + b, 0) / rhrs.length) : null,
      hrv: hrvs.length > 0 ? Math.round(hrvs.reduce((a, b) => a + b, 0) / hrvs.length) : null,
    };
  }, [biometricsMap, todayLog.dateKey]);

  const todayWorkoutVolume = useMemo(
    () =>
      workouts
        .filter((w) => w.authorId === currentUid && w.dateKey === todayLog.dateKey)
        .reduce((acc, w) => acc + w.totalVolume, 0),
    [workouts, currentUid, todayLog.dateKey],
  );

  const stepTarget = settings.stepTarget ?? 10000;
  const waterTargetMl = settings.waterTargetMl ?? 3500;
  const waterLeftMl = Math.max(0, waterTargetMl - todayIntake.waterMl);

  const dedupToday = useMemo(
    () => computeDeduplicatedDailyTotals(todayLog.dateKey, todayBio, localCardioSessions),
    [todayLog.dateKey, todayBio, localCardioSessions],
  );
  const displaySteps = dedupToday.steps;
  const displayDistKm = dedupToday.distanceMeters > 0 ? dedupToday.distanceMeters / 1000 : 0;
  const displayActiveKcal = dedupToday.activeCalories;
  const displayRhr = todayBio?.restingHr ?? (todayLog.restingHr > 0 ? todayLog.restingHr : null);
  const displayHrv = todayBio?.hrvMs ?? null;
  const displaySpo2 = todayBio?.spo2Pct ?? null;
  const displaySleepMin =
    todayBio && todayBio.sleepMinutes > 0
      ? todayBio.sleepMinutes
      : todayLog.sleepHours > 0
        ? Math.round(todayLog.sleepHours * 60)
        : 0;
  const displaySleepQuality = todayBio?.sleepQuality ?? (todayLog.sleepQuality > 0 ? todayLog.sleepQuality : null);
  const displayStages = todayBio?.sleepStages;

  const estimatedRecovery = useMemo(() => {
    const computed = computeEstimatedRecovery(
      {
        sleepMinutes: displaySleepMin,
        sleepQuality: displaySleepQuality,
        restingHr: displayRhr,
        hrvMs: displayHrv,
      },
      baselineStats.rhr,
      baselineStats.hrv,
    );
    return computed > 0 ? computed : todayLog.recoveryScore;
  }, [displaySleepMin, displaySleepQuality, displayRhr, displayHrv, baselineStats, todayLog.recoveryScore]);

  const effectiveRecovery =
    todayBio?.recoveryScore !== null && todayBio?.recoveryScore !== undefined
      ? todayBio.recoveryScore
      : todayLog.recoveryScore > 0
        ? todayLog.recoveryScore
        : estimatedRecovery;

  const estimatedStrain = useMemo(
    () => computeEstimatedStrain(todayWorkoutVolume, displayActiveKcal, displaySteps),
    [todayWorkoutVolume, displayActiveKcal, displaySteps],
  );

  const effectiveStrain =
    todayBio?.strainScore !== null && todayBio?.strainScore !== undefined
      ? todayBio.strainScore
      : todayLog.strain > 0 && displayActiveKcal === 0 && displaySteps === 0
        ? todayLog.strain
        : estimatedStrain;

  const syncedSet = useMemo(
    () => new Set(todayBio?.syncedFields ?? []),
    [todayBio?.syncedFields],
  );
  const isFieldLocked = (field: string) =>
    todayBio?.source === 'health-connect' && syncedSet.has(field);

  const [form, setForm] = useState({
    restingHr: displayRhr ?? 58,
    sleepHours: displaySleepMin > 0 ? Math.round((displaySleepMin / 60) * 10) / 10 : todayLog.sleepHours,
    sleepQuality: displaySleepQuality ?? todayLog.sleepQuality,
    steps: displaySteps,
    activeCalories: displayActiveKcal,
    hrvMs: displayHrv ?? 62,
    spo2Pct: displaySpo2 ?? 98,
  });

  useEffect(() => {
    setForm({
      restingHr: displayRhr ?? 58,
      sleepHours: displaySleepMin > 0 ? Math.round((displaySleepMin / 60) * 10) / 10 : todayLog.sleepHours,
      sleepQuality: displaySleepQuality ?? todayLog.sleepQuality,
      steps: displaySteps,
      activeCalories: displayActiveKcal,
      hrvMs: displayHrv ?? 62,
      spo2Pct: displaySpo2 ?? 98,
    });
  }, [
    todayLog.dateKey,
    todayBio?.syncedAtMs,
    displayRhr,
    displaySleepMin,
    displaySleepQuality,
    displaySteps,
    displayActiveKcal,
    displayHrv,
    displaySpo2,
    todayLog.sleepHours,
    todayLog.sleepQuality,
  ]);

  const missingTasks = useMemo(() => {
    const out: {
      key: 'waterDone' | 'foodDone' | 'workoutDone';
      label: string;
      hint: string;
      actionLabel: string;
      onAction: () => void;
    }[] = [];

    if (!todayLog.waterDone) {
      out.push({
        key: 'waterDone',
        label: 'Water intake',
        hint: `${waterLeftMl} ml left`,
        actionLabel: 'Add water',
        onAction: () => onOpenNutrition?.('water'),
      });
    }
    if (!todayLog.foodDone) {
      const mealLabels: Record<MealSlot, string> = {
        breakfast: 'Breakfast',
        lunch: 'Lunch',
        dinner: 'Dinner',
        snacks: 'Snacks',
      };
      const names = missingMainMeals.map((m) => mealLabels[m]);
      const mealHint =
        names.length === 1
          ? `${names[0]} left`
          : names.length === 2
            ? `${names[0]} & ${names[1]} left`
            : 'Breakfast, Lunch & Dinner left';
      out.push({
        key: 'foodDone',
        label: 'Main meals',
        hint: mealHint,
        actionLabel: 'Log meal',
        onAction: () => onOpenNutrition?.('food'),
      });
    }
    if (!todayLog.workoutDone) {
      out.push({
        key: 'workoutDone',
        label: 'Workout session',
        hint: 'Not logged today',
        actionLabel: 'Train',
        onAction: onJumpToTrain,
      });
    }
    return out;
  }, [todayLog, missingMainMeals, waterLeftMl, onOpenNutrition, onJumpToTrain]);

  const trendData = useMemo(() => {
    const keySet = new Set<string>([
      ...dailyLogs.filter((l) => l.authorId === currentUid).map((l) => l.dateKey),
      ...Object.keys(biometricsMap),
    ]);
    const keys = Array.from(keySet).sort((a, b) => a.localeCompare(b)).slice(-7);
    return keys.map((k) => {
      const log = dailyLogs.find((l) => l.dateKey === k && l.authorId === currentUid);
      const bio = biometricsMap[k];
      return {
        date: k.slice(5),
        recovery: bio?.recoveryScore ?? log?.recoveryScore ?? 0,
        sleep: bio?.sleepQuality ?? log?.sleepQuality ?? 0,
        steps: bio?.steps ?? 0,
        rhr: bio?.restingHr ?? log?.restingHr ?? null,
        hrv: bio?.hrvMs ?? null,
      };
    });
  }, [dailyLogs, biometricsMap, currentUid]);

  const trendAverages = useMemo(() => {
    const avg = (vals: number[]) =>
      vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    return {
      recovery: avg(trendData.map((d) => d.recovery).filter((v) => v > 0)),
      sleep: avg(trendData.map((d) => d.sleep).filter((v) => v > 0)),
      steps: avg(trendData.map((d) => d.steps).filter((v) => v > 0)),
      hrv: avg(trendData.map((d) => d.hrv).filter((v): v is number => typeof v === 'number' && v > 0)),
      rhr: avg(trendData.map((d) => d.rhr).filter((v): v is number => typeof v === 'number' && v > 0)),
    };
  }, [trendData]);

  const muscleRecovery = useMemo(
    () =>
      computeMuscleRecovery(
        workouts.filter((w) => w.authorId === currentUid),
        effectiveRecovery,
      ),
    [workouts, currentUid, effectiveRecovery],
  );

  const readyMuscles = useMemo(
    () => muscleRecovery.filter((m) => m.status === 'Ready').map((m) => m.muscleGroup),
    [muscleRecovery],
  );

  const currentHour = new Date().getHours();
  const isEveningAudit = currentHour >= settings.auditHour;

  const handleSaveManualBackup = (e: React.FormEvent) => {
    e.preventDefault();
    const nextSteps = isFieldLocked('steps')
      ? displaySteps
      : Math.max(0, Math.round(Number(form.steps) || 0));
    const nextActiveKcal = isFieldLocked('activeCalories')
      ? displayActiveKcal
      : Math.max(0, Math.round(Number(form.activeCalories) || 0));
    const nextRhr = isFieldLocked('restingHr')
      ? displayRhr
      : Math.max(30, Math.min(200, Math.round(Number(form.restingHr) || 58)));
    const nextHrv = isFieldLocked('hrvMs')
      ? displayHrv
      : Math.max(10, Math.min(250, Math.round(Number(form.hrvMs) || 60)));
    const nextSpo2 = isFieldLocked('spo2Pct')
      ? displaySpo2
      : Math.max(70, Math.min(100, Math.round((Number(form.spo2Pct) || 98) * 10) / 10));
    const nextSleepMin = isFieldLocked('sleepMinutes')
      ? displaySleepMin
      : Math.max(0, Math.round((Number(form.sleepHours) || 0) * 60));
    const nextSleepQ = isFieldLocked('sleepQuality')
      ? displaySleepQuality
      : Math.max(0, Math.min(100, Math.round(Number(form.sleepQuality) || 0)));

    const manualFields: string[] = [];
    if (!isFieldLocked('steps') && nextSteps > 0) manualFields.push('steps');
    if (!isFieldLocked('activeCalories') && nextActiveKcal > 0) manualFields.push('activeCalories');
    if (!isFieldLocked('restingHr') && nextRhr) manualFields.push('restingHr');
    if (!isFieldLocked('hrvMs') && nextHrv) manualFields.push('hrvMs');
    if (!isFieldLocked('spo2Pct') && nextSpo2) manualFields.push('spo2Pct');
    if (!isFieldLocked('sleepMinutes') && nextSleepMin > 0) manualFields.push('sleepMinutes');
    if (!isFieldLocked('sleepQuality') && nextSleepQ) manualFields.push('sleepQuality');

    const derivedRecovery = computeEstimatedRecovery(
      {
        sleepMinutes: nextSleepMin,
        sleepQuality: nextSleepQ,
        restingHr: nextRhr,
        hrvMs: nextHrv,
      },
      baselineStats.rhr,
      baselineStats.hrv,
    );
    const derivedStrain = computeEstimatedStrain(todayWorkoutVolume, nextActiveKcal, nextSteps);

    onUpdateTodayBiometrics({
      source: todayBio?.source === 'health-connect' ? 'health-connect' : 'manual',
      steps: nextSteps,
      activeCalories: nextActiveKcal,
      restingHr: nextRhr,
      hrvMs: nextHrv,
      spo2Pct: nextSpo2,
      sleepMinutes: nextSleepMin,
      sleepQuality: nextSleepQ,
      recoveryScore: derivedRecovery > 0 ? derivedRecovery : null,
      strainScore: derivedStrain,
      manualFields,
      syncedAtMs: Date.now(),
    });
    onUpdateTodayMetrics({
      recoveryScore: derivedRecovery > 0 ? derivedRecovery : todayLog.recoveryScore,
      restingHr: nextRhr ?? todayLog.restingHr,
      strain: derivedStrain,
      sleepHours: Math.round((nextSleepMin / 60) * 10) / 10,
      sleepQuality: nextSleepQ ?? todayLog.sleepQuality,
    });
    onNotify('Saved manual inputs · Recovery & Strain recalculated', 'success');
    setManualOpen(false);
  };

  const recoveryColor =
    effectiveRecovery >= 67 ? '#00E5A0' : effectiveRecovery >= 40 ? '#F59E0B' : '#EF4444';
  const recoveryLabel =
    effectiveRecovery >= 67 ? 'Primed' : effectiveRecovery >= 40 ? 'Moderate' : 'Deload';
  const recoveryCoaching =
    effectiveRecovery >= 67
      ? 'Primed for heavy compounds. Push your top sets today.'
      : effectiveRecovery >= 40
        ? 'Moderate readiness. Keep effort controlled around RPE 7–8.'
        : 'Low recovery. Favor lighter volume, mobility, or extra sleep.';

  const recoveryCircumference = 2 * Math.PI * 52;
  const recoveryOffset =
    recoveryCircumference * (1 - Math.max(0, Math.min(100, effectiveRecovery)) / 100);

  const strainPct = Math.max(0, Math.min(100, (effectiveStrain / 21) * 100));
  const stepPct = Math.max(0, Math.min(100, (displaySteps / Math.max(1000, stepTarget)) * 100));

  const rhrDelta =
    displayRhr !== null && baselineStats.rhr !== null ? displayRhr - baselineStats.rhr : null;
  const hrvDelta =
    displayHrv !== null && baselineStats.hrv !== null ? displayHrv - baselineStats.hrv : null;

  const totalStageMin = displayStages
    ? displayStages.deepMin + displayStages.remMin + displayStages.lightMin + displayStages.awakeMin
    : 0;

  return (
    <div className="space-y-5">
      {/* Unified Recovery Hero Card: Sync Row + Readiness Ring + Strain + Coaching Cue */}
      <section className="rounded-2xl border border-hairline bg-surface obsidian-card overflow-hidden">
        {/* Compact integrated sync strip */}
        <div className="border-b border-hairline px-4 py-3 sm:px-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink">
                {todayBio?.source === 'health-connect'
                  ? `Health Connect · Synced ${formatSyncTime(todayBio.syncedAtMs)}`
                  : native && hcAvailable
                    ? 'Health Connect ready'
                    : native
                      ? 'Health Connect needs setup'
                      : 'Biometrics overview'}
              </p>
              <button
                type="button"
                onClick={() => setShowFitGuide((v) => !v)}
                className="mt-0.5 text-[11px] font-medium text-emerald-accent hover:underline cursor-pointer"
              >
                {showFitGuide ? 'Hide phone-step guide' : 'No wearable? Connect Google Fit steps'}
              </button>
              {hcHint && !hcAvailable && (
                <p className="mt-0.5 text-[11px] text-ink-muted">{hcHint}</p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {native && (
                <button
                  type="button"
                  onClick={() => openHealthConnectSettingsSafely()}
                  aria-label="Health Connect settings"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                disabled={syncingHealth}
                onClick={onSyncHealthConnect}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingHealth ? 'animate-spin' : ''}`} />
                <span>{syncingHealth ? 'Syncing...' : 'Sync'}</span>
              </button>
            </div>
          </div>

          {showFitGuide && (
            <div className="border-t border-hairline/80 pt-2.5 text-xs leading-relaxed text-ink-soft space-y-1">
              <p className="font-medium text-ink">Get real steps without a smartwatch:</p>
              <ol className="list-decimal pl-5 space-y-0.5 text-ink-muted">
                <li>Open <span className="text-ink">Google Fit</span> (or Samsung Health) and turn on step tracking.</li>
                <li>Enable <span className="text-ink">Sync Fit with Health Connect</span> in its settings.</li>
                <li>Tap <span className="text-emerald-accent font-medium">Sync</span> above to pull phone steps, distance &amp; active energy.</li>
              </ol>
            </div>
          )}
        </div>

        {/* Hero Metrics: Ring + Coaching + Strain */}
        <div className="grid grid-cols-1 gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
          <div className="flex items-center gap-4 sm:gap-6 lg:col-span-7">
            <div className="relative h-24 w-24 sm:h-32 sm:w-32 shrink-0">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke="var(--ic-border)"
                  strokeWidth="9"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke={recoveryColor}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={recoveryCircumference}
                  strokeDashoffset={recoveryOffset}
                  className="transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl sm:text-3xl font-bold tabular-nums text-ink">
                  {effectiveRecovery}%
                </span>
                <span className="text-[11px] font-semibold" style={{ color: recoveryColor }}>
                  {recoveryLabel}
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-ink">
                Recovery readiness
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-ink-soft">
                {recoveryCoaching}
              </p>
              <p className="text-[11px] tabular-nums text-ink-muted">
                Baseline {baselineStats.rhr !== null ? `${baselineStats.rhr} bpm RHR` : '— RHR'}
                {' · '}
                {baselineStats.hrv !== null ? `${baselineStats.hrv} ms HRV` : '— HRV'}
              </p>
            </div>
          </div>

          <div className="border-t border-hairline pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 lg:col-span-5 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Activity className="h-3.5 w-3.5 text-emerald-accent" />
                <span>Daily strain</span>
              </div>
              <div className="tabular-nums">
                <span className="text-2xl font-bold text-ink">
                  {effectiveStrain.toFixed(1)}
                </span>
                <span className="ml-1 text-xs text-ink-muted">/ 21</span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
              <div
                className="h-full rounded-full bg-emerald-cta transition-[width] duration-300"
                style={{ width: `${strainPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] tabular-nums text-ink-muted">
              <span>
                {todayWorkoutVolume > 0
                  ? `${Math.round(todayWorkoutVolume).toLocaleString()} ${settings.weightUnit} lifted`
                  : 'No lift logged yet'}
              </span>
              <span>Optimal 10–14</span>
            </div>
          </div>
        </div>
      </section>

      {/* Clean 3-tab segmented switcher */}
      <div className="grid grid-cols-3 rounded-xl border border-hairline bg-surface p-1 sm:inline-flex">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'body', label: 'Body' },
            { id: 'trends', label: 'Trends' },
          ] as { id: RecoveryTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-surface-raised text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview — Vitals + Sleep + Streamlined Pre-Sleep Audit */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 Vital Telemetry Cards */}
          <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  Steps
                  {dedupToday.sourceBadge !== 'None' && (
                    <span className="rounded bg-canvas px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-accent">
                      {dedupToday.sourceBadge}
                    </span>
                  )}
                </span>
                <Footprints className="h-3.5 w-3.5 text-emerald-accent" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {displaySteps > 0 ? displaySteps.toLocaleString() : '—'}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div
                  className="h-full rounded-full bg-emerald-cta transition-[width] duration-300"
                  style={{ width: `${stepPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-ink-muted">
                <span>
                  {displayDistKm > 0 ? `${displayDistKm.toFixed(1)} km · ` : ''}Goal {stepTarget.toLocaleString()}
                </span>
                {onOpenRunTracker && (
                  <button
                    type="button"
                    onClick={onOpenRunTracker}
                    className="shrink-0 font-semibold text-emerald-accent hover:underline cursor-pointer"
                  >
                    Track
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Active energy</span>
                <Flame className="h-3.5 w-3.5 text-emerald-accent" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {displayActiveKcal > 0 ? displayActiveKcal.toLocaleString() : '—'}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">kcal burned today</p>
            </div>

            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                <span>RHR &amp; HRV</span>
                <HeartPulse className="h-3.5 w-3.5 text-emerald-accent" />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                <span className="text-xl sm:text-2xl font-bold text-ink">
                  {displayRhr !== null ? `${displayRhr}` : '—'}
                </span>
                <span className="text-[11px] text-ink-muted">bpm</span>
                <span className="text-hairline">/</span>
                <span className="text-lg sm:text-xl font-bold text-emerald-accent">
                  {displayHrv !== null ? `${displayHrv}` : '—'}
                </span>
                <span className="text-[11px] text-ink-muted">ms</span>
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-ink-muted">
                {rhrDelta !== null ? `RHR ${rhrDelta > 0 ? '+' : ''}${rhrDelta}` : 'No RHR delta'}
                {' · '}
                {hrvDelta !== null ? `HRV ${hrvDelta > 0 ? '+' : ''}${hrvDelta}` : 'No HRV delta'}
              </p>
            </div>

            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                <span>SpO2</span>
                <Wind className="h-3.5 w-3.5 text-emerald-accent" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {displaySpo2 !== null ? `${displaySpo2.toFixed(1)}%` : '—'}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">
                {displaySpo2 === null
                  ? 'Sync wearable'
                  : displaySpo2 >= 95
                    ? 'Normal overnight'
                    : 'Below baseline'}
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sleep Architecture */}
            <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-emerald-accent" />
                  <h3 className="text-base font-semibold text-ink">Sleep architecture</h3>
                </div>
                <div className="flex flex-wrap items-baseline justify-end gap-x-2.5 gap-y-0.5 tabular-nums">
                  <span className="text-lg font-bold text-ink">
                    {formatSleepDuration(displaySleepMin)}
                  </span>
                  {todayBio?.napMinutes && todayBio.napMinutes > 0 ? (
                    <span className="text-[11px] font-medium text-ink-muted">
                      + {formatSleepDuration(todayBio.napMinutes)} nap
                    </span>
                  ) : null}
                  {displaySleepQuality !== null && (
                    <span className="text-xs font-semibold text-emerald-accent">
                      {displaySleepQuality}% quality
                    </span>
                  )}
                </div>
              </div>

              {totalStageMin > 0 && displayStages ? (
                <div className="mt-4 space-y-3">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-canvas gap-0.5">
                    {displayStages.deepMin > 0 && (
                      <div
                        className="h-full bg-emerald-cta"
                        style={{ width: `${(displayStages.deepMin / totalStageMin) * 100}%` }}
                        title={`Deep: ${displayStages.deepMin}m`}
                      />
                    )}
                    {displayStages.remMin > 0 && (
                      <div
                        className="h-full bg-emerald-accent/60"
                        style={{ width: `${(displayStages.remMin / totalStageMin) * 100}%` }}
                        title={`REM: ${displayStages.remMin}m`}
                      />
                    )}
                    {displayStages.lightMin > 0 && (
                      <div
                        className="h-full bg-ink-muted/45"
                        style={{ width: `${(displayStages.lightMin / totalStageMin) * 100}%` }}
                        title={`Light: ${displayStages.lightMin}m`}
                      />
                    )}
                    {displayStages.awakeMin > 0 && (
                      <div
                        className="h-full bg-amber-accent/70"
                        style={{ width: `${(displayStages.awakeMin / totalStageMin) * 100}%` }}
                        title={`Awake: ${displayStages.awakeMin}m`}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums text-ink-muted">
                    <span>
                      Deep <span className="font-semibold text-ink ml-1">{formatSleepDuration(displayStages.deepMin)}</span>
                    </span>
                    <span>
                      REM <span className="font-semibold text-ink ml-1">{formatSleepDuration(displayStages.remMin)}</span>
                    </span>
                    <span>
                      Light <span className="font-semibold text-ink ml-1">{formatSleepDuration(displayStages.lightMin)}</span>
                    </span>
                    <span>
                      Awake <span className="font-semibold text-ink ml-1">{formatSleepDuration(displayStages.awakeMin)}</span>
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                  {displaySleepMin > 0
                    ? 'Total sleep logged. Sync a band reporting stages to view Deep, REM, Light, and Awake.'
                    : 'No sleep logged for today yet. Sync Health Connect or enter it in the Body tab.'}
                </p>
              )}
            </section>

            {/* Streamlined Pre-Sleep Streak Audit (no duplicate full DailyTargetsCard) */}
            <section
              className={`rounded-2xl border bg-surface obsidian-card p-5 sm:p-6 lg:col-span-5 ${
                missingTasks.length > 0 && isEveningAudit
                  ? 'border-amber-accent/50'
                  : 'border-hairline'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-ink-muted">
                    {isEveningAudit ? 'Evening audit active' : `Scheduled after ${settings.auditHour}:00`}
                  </p>
                  <h3 className="mt-0.5 text-base font-semibold text-ink">Pre-sleep audit</h3>
                </div>
                <ShieldCheck
                  className={`h-5 w-5 shrink-0 ${
                    missingTasks.length === 0 ? 'text-emerald-accent' : 'text-amber-accent'
                  }`}
                />
              </div>

              {missingTasks.length === 0 ? (
                <p className="mt-4 text-sm text-emerald-accent">
                  All daily logs are closed. Your streak is protected for tonight.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-hairline">
                  {missingTasks.map((task) => (
                    <div
                      key={task.key}
                      className="flex min-h-[52px] items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink truncate">{task.label}</p>
                        <p className="text-xs tabular-nums text-amber-accent truncate">{task.hint}</p>
                      </div>
                      <button
                        type="button"
                        onClick={task.onAction}
                        className="inline-flex min-h-[36px] shrink-0 items-center rounded-xl border border-hairline bg-canvas px-3 text-xs font-semibold text-emerald-accent hover:border-emerald-accent/50 hover:bg-surface-raised transition-colors cursor-pointer"
                      >
                        {task.actionLabel}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Tab 2: Body — BMI & Targets + Muscle Readiness + Hybrid Manual Backup */}
      {activeTab === 'body' && (
        <div className="space-y-5">
          {onOpenBodyProfile && (() => {
            const bodyPlan =
              settings.heightCm && settings.weightKg
                ? computeBodyPlan({
                    heightCm: settings.heightCm,
                    weightKg: settings.weightKg,
                    age: settings.age ?? 26,
                    sex: settings.sex ?? 'male',
                    activityLevel: settings.activityLevel ?? 'moderate',
                    fitnessGoal: settings.fitnessGoal,
                    buildTarget: settings.buildTarget,
                  })
                : null;
            return (
              <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-accent/30 bg-emerald-accent/10">
                    <Scale className="h-4 w-4 text-emerald-accent" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-ink">
                      {bodyPlan ? `BMI ${bodyPlan.bmi.toFixed(1)} · ${bodyPlan.bmiCategory}` : 'Body Profile & BMI'}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                      {bodyPlan
                        ? `Ideal ${bodyPlan.idealWeightKg} kg · Target ${bodyPlan.targetCalories.toLocaleString('en-US')} kcal · ${bodyPlan.proteinTargetG}P / ${bodyPlan.carbsTargetG}C / ${bodyPlan.fatTargetG}F · ${(bodyPlan.waterTargetMl / 1000).toFixed(2).replace(/\.00$/, '')} L`
                        : 'Enter height & weight to compute ideal weight, calories, macros & water.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenBodyProfile}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-emerald-cta px-4 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {bodyPlan ? 'Update profile' : 'Calculate BMI'}
                </button>
              </section>
            );
          })()}
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-ink">Muscle readiness</h3>
                <p className="mt-1 text-xs text-ink-muted">
                  {readyMuscles.length > 0
                    ? `Best to train today: ${readyMuscles.slice(0, 3).join(', ')}`
                    : 'Most muscle groups are still recovering. Light mobility or rest recommended.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onJumpToTrain}
                className="inline-flex min-h-[36px] items-center rounded-xl border border-emerald-accent/45 bg-emerald-accent/10 px-3 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer shrink-0"
              >
                Open Train
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
              {muscleRecovery.map((m) => {
                const barColor =
                  m.status === 'Ready'
                    ? 'bg-emerald-cta'
                    : m.status === 'Recovering'
                      ? 'bg-amber-accent'
                      : 'bg-danger-accent';
                const textColor =
                  m.status === 'Ready'
                    ? 'text-emerald-accent'
                    : m.status === 'Recovering'
                      ? 'text-amber-accent'
                      : 'text-danger-accent';
                return (
                  <div
                    key={m.muscleGroup}
                    className="rounded-xl border border-hairline bg-canvas p-3.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{m.muscleGroup}</span>
                      <span className={`text-[11px] font-semibold ${textColor}`}>
                        {m.status}
                      </span>
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                      <div
                        className={`h-full rounded-full ${barColor} transition-[width] duration-500 ease-out`}
                        style={{ width: `${m.readinessPct}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] tabular-nums text-ink-muted">
                      {m.hoursSince === null
                        ? 'Fresh · ready'
                        : `${m.hoursSince}h ago · ${m.readinessPct}%`}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Hybrid Manual Backup Drawer (synced fields locked; scores auto-calculated) */}
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card overflow-hidden">
            <button
              type="button"
              onClick={() => setManualOpen((o) => !o)}
              className="flex min-h-[58px] w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-surface-raised/50 cursor-pointer"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-accent" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-ink">Manual backup (missing fields only)</h3>
                  <p className="text-xs leading-snug text-ink-muted">
                    Synced sensors stay locked · Recovery % &amp; Strain auto-calculate
                  </p>
                </div>
              </div>
              {manualOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
              )}
            </button>

            {manualOpen && (
              <form
                onSubmit={handleSaveManualBackup}
                className="border-t border-hairline p-5 space-y-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <SliderField
                    label="Sleep duration"
                    value={form.sleepHours}
                    min={0}
                    max={12}
                    step={0.1}
                    unit="h"
                    badge={isFieldLocked('sleepMinutes') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('sleepMinutes')}
                    onChange={(v) => setForm({ ...form, sleepHours: v })}
                  />
                  <SliderField
                    label="Sleep quality"
                    value={form.sleepQuality}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    badge={isFieldLocked('sleepQuality') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('sleepQuality')}
                    onChange={(v) => setForm({ ...form, sleepQuality: v })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-t border-hairline pt-4">
                  <NumField
                    label="Steps"
                    value={form.steps}
                    step={100}
                    min={0}
                    max={100000}
                    badge={isFieldLocked('steps') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('steps')}
                    onChange={(v) => setForm({ ...form, steps: v })}
                  />
                  <NumField
                    label="Active kcal"
                    value={form.activeCalories}
                    step={10}
                    min={0}
                    max={10000}
                    badge={isFieldLocked('activeCalories') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('activeCalories')}
                    onChange={(v) => setForm({ ...form, activeCalories: v })}
                  />
                  <NumField
                    label="RHR (bpm)"
                    value={form.restingHr}
                    step={1}
                    min={30}
                    max={180}
                    badge={isFieldLocked('restingHr') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('restingHr')}
                    onChange={(v) => setForm({ ...form, restingHr: v })}
                  />
                  <NumField
                    label="HRV (ms)"
                    value={form.hrvMs}
                    step={1}
                    min={10}
                    max={250}
                    badge={isFieldLocked('hrvMs') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('hrvMs')}
                    onChange={(v) => setForm({ ...form, hrvMs: v })}
                  />
                  <NumField
                    label="SpO2 (%)"
                    value={form.spo2Pct}
                    step={0.1}
                    min={70}
                    max={100}
                    badge={isFieldLocked('spo2Pct') ? 'Synced' : 'Manual'}
                    disabled={isFieldLocked('spo2Pct')}
                    onChange={(v) => setForm({ ...form, spo2Pct: v })}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-ink-muted">
                    Recovery % and Strain recalculate automatically on save.
                  </p>
                  <button
                    type="submit"
                    className="min-h-[44px] w-full sm:w-auto rounded-xl bg-emerald-cta px-6 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                  >
                    Save manual entries
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Trends — 7-Day Averages + Spacious Chart */}
      {activeTab === 'trends' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <p className="text-xs text-ink-muted">Avg recovery</p>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-emerald-accent">
                {trendAverages.recovery !== null ? `${trendAverages.recovery}%` : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <p className="text-xs text-ink-muted">Avg sleep</p>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                {trendAverages.sleep !== null ? `${trendAverages.sleep}%` : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <p className="text-xs text-ink-muted">Avg steps</p>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                {trendAverages.steps !== null ? trendAverages.steps.toLocaleString() : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
              <p className="text-xs text-ink-muted">Avg HRV / RHR</p>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                {trendAverages.hrv !== null ? `${trendAverages.hrv}ms` : '—'}
                <span className="mx-1 text-xs font-normal text-ink-muted">/</span>
                <span className="text-base font-semibold text-ink-soft">
                  {trendAverages.rhr !== null ? `${trendAverages.rhr}` : '—'}
                </span>
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-ink">7-day biometric trend</h3>
              <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-hairline bg-canvas p-1">
                {(
                  [
                    { id: 'recovery', label: 'Recovery · Sleep' },
                    { id: 'steps', label: 'Steps' },
                    { id: 'cardio', label: 'RHR · HRV' },
                  ] as { id: TrendMode; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTrendMode(tab.id)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      trendMode === tab.id
                        ? 'bg-surface-raised text-emerald-accent'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {trendData.length < 2 ? (
              <p className="mt-6 text-sm text-ink-muted">
                Sync Health Connect or log two or more days of metrics to unlock your 7-day trend chart.
              </p>
            ) : (
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {trendMode === 'recovery' ? (
                    <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="recGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--ic-emerald)" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="var(--ic-emerald)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 100]} stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--ic-surface)',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: 'var(--ic-ink)',
                        }}
                      />
                      <Area type="monotone" dataKey="recovery" name="Recovery %" stroke="var(--ic-emerald)" strokeWidth={2} fill="url(#recGrad)" />
                      <Area type="monotone" dataKey="sleep" name="Sleep %" stroke="var(--ic-ink-muted)" strokeWidth={1.5} fill="transparent" />
                    </AreaChart>
                  ) : trendMode === 'steps' ? (
                    <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <XAxis dataKey="date" stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                        contentStyle={{
                          backgroundColor: 'var(--ic-surface)',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: 'var(--ic-ink)',
                        }}
                      />
                      <Bar dataKey="steps" name="Steps" fill="var(--ic-emerald)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  ) : (
                    <LineChart data={trendData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <XAxis dataKey="date" stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--ic-surface)',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: 'var(--ic-ink)',
                        }}
                      />
                      <Line type="monotone" dataKey="hrv" name="HRV (ms)" stroke="var(--ic-emerald)" strokeWidth={2} dot={{ r: 3, fill: 'var(--ic-emerald)' }} connectNulls />
                      <Line type="monotone" dataKey="rhr" name="Resting HR (bpm)" stroke="var(--ic-ink)" strokeWidth={1.75} strokeDasharray="4 4" dot={{ r: 3, fill: 'var(--ic-ink)' }} connectNulls />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  badge?: 'Synced' | 'Manual';
  disabled?: boolean;
  onChange: (value: number) => void;
}

const SliderField: React.FC<SliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  badge,
  disabled,
  onChange,
}) => (
  <div className={disabled ? 'opacity-65' : ''}>
    <div className="mb-2 flex items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-1.5">
        <span className="text-ink-muted">{label}</span>
        {badge && (
          <span
            className={`text-[10px] font-medium ${
              badge === 'Synced' ? 'text-emerald-accent' : 'text-amber-accent'
            }`}
          >
            {badge === 'Synced' ? '· Verified' : '· Manual'}
          </span>
        )}
      </div>
      <span className="font-semibold tabular-nums text-ink">
        {step < 1 ? Number(value).toFixed(1) : Math.round(value)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-hairline accent-[#00E5A0] disabled:cursor-not-allowed"
    />
  </div>
);

const NumField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  badge?: 'Synced' | 'Manual';
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step, badge, disabled, onChange }) => (
  <div className={disabled ? 'opacity-65' : ''}>
    <label className="mb-1 flex items-center justify-between gap-1 text-[11px] text-ink-muted">
      <span>{label}</span>
      {badge && (
        <span
          className={`text-[9px] font-medium ${
            badge === 'Synced' ? 'text-emerald-accent' : 'text-amber-accent'
          }`}
        >
          {badge === 'Synced' ? 'Synced' : 'Manual'}
        </span>
      )}
    </label>
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="min-h-[40px] w-full rounded-xl border border-hairline bg-canvas px-2.5 text-xs tabular-nums text-ink focus:border-emerald-accent focus:outline-none disabled:cursor-not-allowed"
    />
  </div>
);
