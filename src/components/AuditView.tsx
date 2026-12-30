import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Footprints,
  HeartPulse,
  Lock,
  Moon,
  RefreshCw,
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
  UserSettings,
  WorkoutRecord,
} from '../types';
import { computeMuscleRecovery } from '../lib/analytics';
import {
  checkHealthConnectAvailability,
  computeEstimatedRecovery,
  computeEstimatedStrain,
  openHealthConnectSettingsSafely,
} from '../lib/healthConnect';
import { isNativePlatform } from '../lib/nativeBridge';
import { DailyTargetsCard, type DailyIntake } from './DailyTargetsCard';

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
  onToggleDailyTask: (task: 'waterDone' | 'foodDone' | 'workoutDone') => void;
  onJumpToTrain: () => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  todayIntake: DailyIntake;
  onChangeWater: (deltaMl: number) => void;
  onChangeProtein: (deltaG: number) => void;
  caloriesLogged?: number;
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
}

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
  onToggleDailyTask,
  onJumpToTrain,
  onNotify,
  todayIntake,
  onChangeWater,
  onChangeProtein,
  caloriesLogged,
  supplementsDoneCount,
  onOpenNutrition,
}) => {
  const native = isNativePlatform();
  const [hcAvailable, setHcAvailable] = useState<boolean>(false);
  const [hcHint, setHcHint] = useState<string>('');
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

  // Manual override drawer stays collapsed by default when Health Connect data is present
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

  // Displayed live telemetry (prefers Health Connect / biometric record, falls back cleanly to dailyLog)
  const displaySteps = todayBio?.steps ?? 0;
  const displayDistKm = todayBio?.distanceMeters ? todayBio.distanceMeters / 1000 : 0;
  const displayActiveKcal = todayBio?.activeCalories ?? 0;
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

  // Manual Override Form
  const [form, setForm] = useState({
    recoveryScore: effectiveRecovery,
    restingHr: displayRhr ?? 58,
    strain: effectiveStrain,
    sleepHours: displaySleepMin > 0 ? Math.round((displaySleepMin / 60) * 10) / 10 : todayLog.sleepHours,
    sleepQuality: displaySleepQuality ?? todayLog.sleepQuality,
    steps: displaySteps,
    activeCalories: displayActiveKcal,
    hrvMs: displayHrv ?? 62,
    spo2Pct: displaySpo2 ?? 98,
  });

  useEffect(() => {
    setForm({
      recoveryScore: effectiveRecovery,
      restingHr: displayRhr ?? 58,
      strain: effectiveStrain,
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
    effectiveRecovery,
    displayRhr,
    effectiveStrain,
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
    const out: { key: 'waterDone' | 'foodDone' | 'workoutDone'; label: string }[] = [];
    if (!todayLog.waterDone) out.push({ key: 'waterDone', label: 'Water intake' });
    if (!todayLog.foodDone) out.push({ key: 'foodDone', label: 'Meals & protein' });
    if (!todayLog.workoutDone) out.push({ key: 'workoutDone', label: 'Workout session' });
    return out;
  }, [todayLog]);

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

  const muscleRecovery = useMemo(
    () =>
      computeMuscleRecovery(
        workouts.filter((w) => w.authorId === currentUid),
        effectiveRecovery,
      ),
    [workouts, currentUid, effectiveRecovery],
  );

  const currentHour = new Date().getHours();
  const isEveningAudit = currentHour >= settings.auditHour;

  const handleSaveManualOverride = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTodayBiometrics({
      source: 'manual',
      steps: Math.max(0, Math.round(Number(form.steps) || 0)),
      activeCalories: Math.max(0, Math.round(Number(form.activeCalories) || 0)),
      restingHr: Math.max(30, Math.min(200, Math.round(Number(form.restingHr) || 58))),
      hrvMs: Math.max(10, Math.min(250, Math.round(Number(form.hrvMs) || 60))),
      spo2Pct: Math.max(70, Math.min(100, Math.round((Number(form.spo2Pct) || 98) * 10) / 10)),
      sleepMinutes: Math.max(0, Math.round((Number(form.sleepHours) || 0) * 60)),
      sleepQuality: Math.max(0, Math.min(100, Math.round(Number(form.sleepQuality) || 0))),
      recoveryScore: Math.max(0, Math.min(100, Math.round(Number(form.recoveryScore) || 0))),
      strainScore: Math.max(0, Math.min(21, Math.round((Number(form.strain) || 0) * 10) / 10)),
      syncedAtMs: Date.now(),
    });
    onUpdateTodayMetrics({
      recoveryScore: Math.round(Number(form.recoveryScore)),
      restingHr: Math.round(Number(form.restingHr)),
      strain: Math.round(Number(form.strain) * 10) / 10,
      sleepHours: Math.round(Number(form.sleepHours) * 10) / 10,
      sleepQuality: Math.round(Number(form.sleepQuality)),
    });
    onNotify('Biometrics override saved on-device', 'success');
    setManualOpen(false);
  };

  const recoveryColor =
    effectiveRecovery >= 67 ? '#00E5A0' : effectiveRecovery >= 40 ? '#F59E0B' : '#EF4444';
  const recoveryLabel =
    effectiveRecovery >= 67 ? 'Primed' : effectiveRecovery >= 40 ? 'Moderate' : 'Deload';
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
    <div className="space-y-6">
      {/* Compact Top Health Connect Sync Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              todayBio?.source === 'health-connect'
                ? 'bg-[#00E5A0]'
                : native && hcAvailable
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#8E8EA0]'
            }`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold text-[#F4F4F6]">
                {todayBio?.source === 'health-connect'
                  ? `Health Connect · Synced ${formatSyncTime(todayBio.syncedAtMs)}`
                  : native && hcAvailable
                    ? 'Health Connect ready'
                    : native
                      ? 'Health Connect needs setup'
                      : 'Wearable metrics · Manual / Web preview'}
              </p>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8EA0]">
                <Lock className="h-3 w-3 text-[#00E5A0]" />
                <span>Private on-device</span>
              </span>
            </div>
            {hcHint && !hcAvailable && (
              <p className="mt-0.5 text-[11px] leading-snug text-[#8E8EA0]">{hcHint}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {native && !hcAvailable && (
            <button
              type="button"
              onClick={() => openHealthConnectSettingsSafely()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-[#8E8EA0]" />
              <span>Settings</span>
            </button>
          )}
          <button
            type="button"
            disabled={syncingHealth}
            onClick={onSyncHealthConnect}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00E5A0] px-4 text-xs font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingHealth ? 'animate-spin' : ''}`} />
            <span>{syncingHealth ? 'Syncing...' : 'Sync'}</span>
          </button>
        </div>
      </section>

      {/* Hero Dual-Metric Deck: Recovery Readiness Ring + Daily Effort / Strain */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-center gap-4 sm:gap-7">
            <div className="relative h-28 w-28 sm:h-36 sm:w-36 shrink-0">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke="#232332"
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
                <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#F4F4F6]">
                  {effectiveRecovery}%
                </span>
                <span className="text-[11px] font-medium" style={{ color: recoveryColor }}>
                  {recoveryLabel}
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <h2 className="text-base font-semibold text-[#F4F4F6]">Recovery readiness</h2>
                <p className="mt-0.5 text-xs text-[#8E8EA0]">
                  Estimated from sleep quality, resting HR, and HRV vs. 7-day baseline.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#232332]">
                <div>
                  <p className="text-[11px] text-[#8E8EA0]">Baseline RHR</p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">
                    {baselineStats.rhr !== null ? `${baselineStats.rhr} bpm` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#8E8EA0]">Baseline HRV</p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">
                    {baselineStats.hrv !== null ? `${baselineStats.hrv} ms` : '—'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#00E5A0] font-medium">
                <Activity className="h-3.5 w-3.5" />
                <span>Estimated daily effort</span>
              </div>
              <h2 className="mt-1 text-base font-semibold text-[#F4F4F6]">Strain index</h2>
            </div>
            <div className="text-right">
              <span className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-[#F4F4F6]">
                {effectiveStrain.toFixed(1)}
              </span>
              <span className="ml-1 font-mono text-xs text-[#8E8EA0]">/ 21</span>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#0A0A0F] border border-[#232332]">
              <div
                className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-300"
                style={{ width: `${strainPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8E8EA0]">
              <span>Recovery</span>
              <span>Optimal 10–14</span>
              <span>Peak 18+</span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#232332] pt-3 text-xs">
            <div>
              <p className="text-[11px] text-[#8E8EA0]">Lifting load</p>
              <p className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                {todayWorkoutVolume > 0 ? `${Math.round(todayWorkoutVolume).toLocaleString()} ${settings.weightUnit}` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#8E8EA0]">Active burn</p>
              <p className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                {displayActiveKcal > 0 ? `${displayActiveKcal} kcal` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#8E8EA0]">Steps</p>
              <p className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                {displaySteps > 0 ? displaySteps.toLocaleString() : '—'}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Vital Telemetry Row (4 crisp hairline cards) */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#8E8EA0]">
            <span>Steps &amp; distance</span>
            <Footprints className="h-3.5 w-3.5 text-[#00E5A0]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
            {displaySteps > 0 ? displaySteps.toLocaleString() : '—'}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0A0A0F]">
            <div
              className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-300"
              style={{ width: `${stepPct}%` }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#8E8EA0]">
            {displayDistKm > 0 ? `${displayDistKm.toFixed(1)} km · ` : ''}Goal {stepTarget.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#8E8EA0]">
            <span>Active energy</span>
            <Flame className="h-3.5 w-3.5 text-[#00E5A0]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
            {displayActiveKcal > 0 ? displayActiveKcal.toLocaleString() : '—'}
          </p>
          <p className="mt-1 text-[11px] font-mono text-[#8E8EA0]">kcal burned today</p>
        </div>

        <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#8E8EA0]">
            <span>RHR &amp; HRV</span>
            <HeartPulse className="h-3.5 w-3.5 text-[#00E5A0]" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#F4F4F6]">
              {displayRhr !== null ? `${displayRhr}` : '—'}
            </span>
            <span className="text-[11px] text-[#8E8EA0]">bpm</span>
            <span className="text-[#232332]">|</span>
            <span className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#00E5A0]">
              {displayHrv !== null ? `${displayHrv}` : '—'}
            </span>
            <span className="text-[11px] text-[#8E8EA0]">ms</span>
          </div>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-[#8E8EA0]">
            {rhrDelta !== null ? `RHR ${rhrDelta > 0 ? '+' : ''}${rhrDelta}` : 'RHR baseline —'}
            {' · '}
            {hrvDelta !== null ? `HRV ${hrvDelta > 0 ? '+' : ''}${hrvDelta}` : 'HRV baseline —'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#8E8EA0]">
            <span>SpO2</span>
            <Wind className="h-3.5 w-3.5 text-[#00E5A0]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
            {displaySpo2 !== null ? `${displaySpo2.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-[#8E8EA0]">
            {displaySpo2 === null
              ? 'Sync wearable for oxygen'
              : displaySpo2 >= 95
                ? 'Normal overnight range'
                : 'Slightly below baseline'}
          </p>
        </div>
      </section>

      {/* Sleep Architecture Strip */}
      <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Moon className="h-4 w-4 text-[#00E5A0]" />
            <h3 className="text-base font-semibold text-[#F4F4F6]">Sleep architecture</h3>
          </div>
          <div className="flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-lg font-bold text-[#F4F4F6]">{formatSleepDuration(displaySleepMin)}</span>
            {displaySleepQuality !== null && (
              <span className="text-xs font-semibold text-[#00E5A0]">{displaySleepQuality}% quality</span>
            )}
          </div>
        </div>

        {totalStageMin > 0 && displayStages ? (
          <div className="mt-4 space-y-2.5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#0A0A0F] gap-0.5">
              {displayStages.deepMin > 0 && (
                <div
                  className="h-full bg-[#00E5A0]"
                  style={{ width: `${(displayStages.deepMin / totalStageMin) * 100}%` }}
                  title={`Deep: ${displayStages.deepMin}m`}
                />
              )}
              {displayStages.remMin > 0 && (
                <div
                  className="h-full bg-[#00E5A0]/60"
                  style={{ width: `${(displayStages.remMin / totalStageMin) * 100}%` }}
                  title={`REM: ${displayStages.remMin}m`}
                />
              )}
              {displayStages.lightMin > 0 && (
                <div
                  className="h-full bg-[#8E8EA0]/45"
                  style={{ width: `${(displayStages.lightMin / totalStageMin) * 100}%` }}
                  title={`Light: ${displayStages.lightMin}m`}
                />
              )}
              {displayStages.awakeMin > 0 && (
                <div
                  className="h-full bg-[#F59E0B]/70"
                  style={{ width: `${(displayStages.awakeMin / totalStageMin) * 100}%` }}
                  title={`Awake: ${displayStages.awakeMin}m`}
                />
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-[#8E8EA0]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#00E5A0]" />
                Deep <span className="text-[#F4F4F6]">{formatSleepDuration(displayStages.deepMin)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#00E5A0]/60" />
                REM <span className="text-[#F4F4F6]">{formatSleepDuration(displayStages.remMin)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#8E8EA0]/45" />
                Light <span className="text-[#F4F4F6]">{formatSleepDuration(displayStages.lightMin)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F59E0B]/70" />
                Awake <span className="text-[#F4F4F6]">{formatSleepDuration(displayStages.awakeMin)}</span>
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#8E8EA0]">
            {displaySleepMin > 0
              ? 'Total sleep logged. Sync a Health Connect band that reports stages to break down Deep, REM, Light, and Awake.'
              : 'No sleep recorded yet for today. Sync Health Connect or open Manual override below.'}
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Pre-Sleep Audit + Daily Targets */}
        <div className="space-y-6 lg:col-span-5">
          <section
            className={`rounded-2xl border bg-[#14141C] obsidian-card p-5 sm:p-6 ${
              missingTasks.length > 0 && isEveningAudit
                ? 'border-[#F59E0B]/50'
                : 'border-[#232332]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#8E8EA0]">
                  {isEveningAudit ? 'Evening audit active' : `Scheduled after ${settings.auditHour}:00`}
                </p>
                <h3 className="mt-1 text-lg font-semibold text-[#F4F4F6]">Pre-sleep streak audit</h3>
              </div>
              <ShieldCheck
                className={`h-5 w-5 shrink-0 ${
                  missingTasks.length === 0 ? 'text-[#00E5A0]' : 'text-[#F59E0B]'
                }`}
              />
            </div>

            {missingTasks.length === 0 ? (
              <p className="mt-4 text-sm text-[#00E5A0]">
                All daily tasks are closed. Your 6-day cycle streak is protected for tonight.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                <p className="text-xs text-[#8E8EA0]">
                  {missingTasks.length} item{missingTasks.length > 1 ? 's' : ''} left before sleep to protect your streak:
                </p>
                <div className="divide-y divide-[#232332]">
                  {missingTasks.map((task) => (
                    <div key={task.key} className="flex min-h-[50px] items-center justify-between gap-3 py-2">
                      <span className="text-sm font-medium text-[#F4F4F6]">{task.label}</span>
                      <div className="flex items-center gap-2">
                        {task.key === 'workoutDone' && (
                          <button
                            type="button"
                            onClick={onJumpToTrain}
                            className="min-h-[38px] rounded-xl border border-[#232332] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
                          >
                            Log lift
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleDailyTask(task.key)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#00E5A0] px-3 text-xs font-semibold text-[#0A0A0F] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Done</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-[#232332] pt-4">
              <DailyTargetsCard
                intake={todayIntake}
                waterTargetMl={settings.waterTargetMl ?? 3500}
                proteinTargetG={settings.proteinTargetG ?? 150}
                onChangeWater={onChangeWater}
                onChangeProtein={onChangeProtein}
                caloriesLogged={caloriesLogged}
                calorieTarget={settings.calorieTarget ?? 2200}
                supplementsDoneCount={supplementsDoneCount}
                onOpenNutrition={onOpenNutrition}
                compact
              />
            </div>
          </section>

          {/* 2×3 Muscle Readiness Grid */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#F4F4F6]">Muscle readiness</h3>
              <span className="text-xs text-[#8E8EA0]">Scaled by recovery</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {muscleRecovery.map((m) => {
                const barColor =
                  m.status === 'Ready'
                    ? 'bg-[#00E5A0]'
                    : m.status === 'Recovering'
                      ? 'bg-[#F59E0B]'
                      : 'bg-[#EF4444]';
                const textColor =
                  m.status === 'Ready'
                    ? 'text-[#00E5A0]'
                    : m.status === 'Recovering'
                      ? 'text-[#F59E0B]'
                      : 'text-[#EF4444]';
                return (
                  <div
                    key={m.muscleGroup}
                    className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F4F4F6]">{m.muscleGroup}</span>
                      <span className={`font-mono text-[10px] font-medium ${textColor}`}>
                        {m.status}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#14141C]">
                      <div
                        className={`h-full rounded-full ${barColor} transition-[width] duration-300`}
                        style={{ width: `${m.readinessPct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 font-mono text-[10px] tabular-nums text-[#8E8EA0]">
                      {m.hoursSince === null
                        ? 'Fresh · ready'
                        : `${m.hoursSince}h ago · ${m.readinessPct}%`}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: 7-Day Biometric Trend + Collapsible Manual Override Drawer */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#F4F4F6]">7-day biometric trend</h3>
              <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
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
                        ? 'bg-[#1B1B26] text-[#00E5A0]'
                        : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {trendData.length < 2 ? (
              <p className="mt-6 text-sm text-[#8E8EA0]">
                Sync Health Connect or log two or more days of metrics to unlock your 7-day trend chart.
              </p>
            ) : (
              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {trendMode === 'recovery' ? (
                    <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="recGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00E5A0" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#00E5A0" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 100]} stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#14141C',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F4F4F6',
                        }}
                      />
                      <Area type="monotone" dataKey="recovery" name="Recovery %" stroke="#00E5A0" strokeWidth={2} fill="url(#recGrad)" />
                      <Area type="monotone" dataKey="sleep" name="Sleep %" stroke="#8E8EA0" strokeWidth={1.5} fill="transparent" />
                    </AreaChart>
                  ) : trendMode === 'steps' ? (
                    <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <XAxis dataKey="date" stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                        contentStyle={{
                          backgroundColor: '#14141C',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F4F4F6',
                        }}
                      />
                      <Bar dataKey="steps" name="Steps" fill="#00E5A0" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  ) : (
                    <LineChart data={trendData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <XAxis dataKey="date" stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#14141C',
                          borderColor: '#232332',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F4F4F6',
                        }}
                      />
                      <Line type="monotone" dataKey="hrv" name="HRV (ms)" stroke="#00E5A0" strokeWidth={2} dot={{ r: 3, fill: '#00E5A0' }} connectNulls />
                      <Line type="monotone" dataKey="rhr" name="Resting HR (bpm)" stroke="#F4F4F6" strokeWidth={1.75} strokeDasharray="4 4" dot={{ r: 3, fill: '#F4F4F6' }} connectNulls />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Collapsible Manual Override Drawer */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card overflow-hidden">
            <button
              type="button"
              onClick={() => setManualOpen((o) => !o)}
              className="flex min-h-[58px] w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-[#1B1B26]/50 cursor-pointer"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#00E5A0]" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#F4F4F6]">Manual override</h3>
                  <p className="text-xs leading-snug text-[#8E8EA0]">
                    Fine-tune recovery, HRV, steps, or sleep straight from your band app
                  </p>
                </div>
              </div>
              {manualOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#8E8EA0]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#8E8EA0]" />
              )}
            </button>

            {manualOpen && (
              <form
                onSubmit={handleSaveManualOverride}
                className="border-t border-[#232332] p-5 space-y-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <SliderField
                    label="Recovery score"
                    value={form.recoveryScore}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    onChange={(v) => setForm({ ...form, recoveryScore: v })}
                  />
                  <SliderField
                    label="Daily strain"
                    value={form.strain}
                    min={0}
                    max={21}
                    step={0.1}
                    unit=""
                    onChange={(v) => setForm({ ...form, strain: v })}
                  />
                  <SliderField
                    label="Sleep duration"
                    value={form.sleepHours}
                    min={0}
                    max={12}
                    step={0.1}
                    unit="h"
                    onChange={(v) => setForm({ ...form, sleepHours: v })}
                  />
                  <SliderField
                    label="Sleep quality"
                    value={form.sleepQuality}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    onChange={(v) => setForm({ ...form, sleepQuality: v })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-t border-[#232332] pt-4">
                  <NumField
                    label="Steps"
                    value={form.steps}
                    step={100}
                    min={0}
                    max={100000}
                    onChange={(v) => setForm({ ...form, steps: v })}
                  />
                  <NumField
                    label="Active kcal"
                    value={form.activeCalories}
                    step={10}
                    min={0}
                    max={10000}
                    onChange={(v) => setForm({ ...form, activeCalories: v })}
                  />
                  <NumField
                    label="RHR (bpm)"
                    value={form.restingHr}
                    step={1}
                    min={30}
                    max={180}
                    onChange={(v) => setForm({ ...form, restingHr: v })}
                  />
                  <NumField
                    label="HRV (ms)"
                    value={form.hrvMs}
                    step={1}
                    min={10}
                    max={250}
                    onChange={(v) => setForm({ ...form, hrvMs: v })}
                  />
                  <NumField
                    label="SpO2 (%)"
                    value={form.spo2Pct}
                    step={0.1}
                    min={70}
                    max={100}
                    onChange={(v) => setForm({ ...form, spo2Pct: v })}
                  />
                </div>

                <button
                  type="submit"
                  className="min-h-[44px] w-full sm:w-auto rounded-xl bg-[#00E5A0] px-6 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] cursor-pointer"
                >
                  Save biometric override
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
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
  onChange: (value: number) => void;
}

const SliderField: React.FC<SliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}) => (
  <div>
    <div className="mb-2 flex items-center justify-between text-xs">
      <span className="text-[#8E8EA0]">{label}</span>
      <span className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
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
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#232332] accent-[#00E5A0]"
    />
  </div>
);

const NumField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step, onChange }) => (
  <div>
    <label className="mb-1 block text-[11px] text-[#8E8EA0]">{label}</label>
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="min-h-[40px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 font-mono text-xs tabular-nums text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
    />
  </div>
);
