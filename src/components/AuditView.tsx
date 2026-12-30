import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  HeartPulse,
  Moon,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyLogRecord, UserSettings, WorkoutRecord } from '../types';
import { computeMuscleRecovery } from '../lib/analytics';
import { DailyTargetsCard, type DailyIntake } from './DailyTargetsCard';

interface Props {
  settings: UserSettings;
  todayLog: DailyLogRecord;
  dailyLogs: DailyLogRecord[];
  workouts: WorkoutRecord[];
  currentUid: string;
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

export const AuditView: React.FC<Props> = ({
  settings,
  todayLog,
  dailyLogs,
  workouts,
  currentUid,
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
  const [nudgeDismissed, setNudgeDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ironcrew_noisefit_nudge_dismissed') === todayLog.dateKey;
    } catch {
      return false;
    }
  });

  const [form, setForm] = useState({
    recoveryScore: todayLog.recoveryScore,
    restingHr: todayLog.restingHr,
    strain: todayLog.strain,
    sleepHours: todayLog.sleepHours,
    sleepQuality: todayLog.sleepQuality,
  });

  React.useEffect(() => {
    setForm({
      recoveryScore: todayLog.recoveryScore,
      restingHr: todayLog.restingHr,
      strain: todayLog.strain,
      sleepHours: todayLog.sleepHours,
      sleepQuality: todayLog.sleepQuality,
    });
  }, [
    todayLog.dateKey,
    todayLog.recoveryScore,
    todayLog.restingHr,
    todayLog.strain,
    todayLog.sleepHours,
    todayLog.sleepQuality,
  ]);

  const dismissNudge = () => {
    setNudgeDismissed(true);
    try {
      localStorage.setItem('ironcrew_noisefit_nudge_dismissed', todayLog.dateKey);
    } catch {
      // ignore storage errors
    }
  };

  const missingTasks = useMemo(() => {
    const out: { key: 'waterDone' | 'foodDone' | 'workoutDone'; label: string }[] = [];
    if (!todayLog.waterDone) out.push({ key: 'waterDone', label: 'Water intake' });
    if (!todayLog.foodDone) out.push({ key: 'foodDone', label: 'Meals & protein' });
    if (!todayLog.workoutDone) out.push({ key: 'workoutDone', label: 'Workout session' });
    return out;
  }, [todayLog]);

  const chartData = useMemo(() => {
    return [...dailyLogs]
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .slice(-7)
      .map((l) => ({
        date: l.dateKey.slice(5),
        recovery: l.recoveryScore,
        hr: l.restingHr,
        sleep: l.sleepQuality,
      }));
  }, [dailyLogs]);

  const muscleRecovery = useMemo(
    () =>
      computeMuscleRecovery(
        workouts.filter((w) => w.authorId === currentUid),
        form.recoveryScore,
      ),
    [workouts, currentUid, form.recoveryScore],
  );

  const currentHour = new Date().getHours();
  const isEveningAudit = currentHour >= settings.auditHour;

  const handleSaveMetrics = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTodayMetrics({
      recoveryScore: Number(form.recoveryScore),
      restingHr: Number(form.restingHr),
      strain: Number(form.strain),
      sleepHours: Number(form.sleepHours),
      sleepQuality: Number(form.sleepQuality),
    });
    onNotify('Today’s NoiseFit recovery metrics saved', 'success');
  };

  const recoveryCircumference = 2 * Math.PI * 52;
  const recoveryOffset =
    recoveryCircumference * (1 - Math.max(0, Math.min(100, form.recoveryScore)) / 100);

  return (
    <div className="space-y-6">
      {/* Proactive NoiseFit Sync Nudge Banner */}
      {!nudgeDismissed && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5">
          <div className="flex items-start gap-3.5">
            <Bell className="mt-0.5 h-5 w-5 shrink-0 text-[#00E5A0]" />
            <div>
              <h2 className="text-sm font-semibold text-[#F4F4F6]">Open NoiseFit before reading today’s numbers</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8E8EA0] max-w-2xl">
                Refreshing your wristband app first updates overnight sleep, resting heart rate, and strain cleanly so your log matches the band without background battery drain or fragile OAuth connections.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissNudge}
            aria-label="Dismiss reminder for today"
            className="inline-flex h-10 w-10 items-center justify-center self-end sm:self-center rounded-xl border border-[#232332] text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Pre-Sleep Streak Audit + Quick Metrics Overview */}
        <div className="space-y-6 lg:col-span-5">
          {/* Pre-Sleep Streak Audit */}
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

          {/* Recovery Readiness Ring Card */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <div className="flex items-center gap-6">
              <div className="relative h-32 w-32 shrink-0">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke="#232332"
                    strokeWidth="10"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke={form.recoveryScore >= 67 ? '#00E5A0' : form.recoveryScore >= 40 ? '#F59E0B' : '#EF4444'}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={recoveryCircumference}
                    strokeDashoffset={recoveryOffset}
                    className="transition-[stroke-dashoffset] duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
                    {form.recoveryScore}%
                  </span>
                  <span className="text-[11px] text-[#8E8EA0]">Recovery</span>
                </div>
              </div>

              <div className="grid flex-1 grid-cols-1 gap-3 text-sm">
                <div className="flex items-center justify-between border-b border-[#232332] pb-2">
                  <span className="inline-flex items-center gap-2 text-[#8E8EA0]">
                    <HeartPulse className="h-4 w-4 text-[#00E5A0]" /> Resting HR
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                    {form.restingHr} bpm
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#232332] pb-2">
                  <span className="inline-flex items-center gap-2 text-[#8E8EA0]">
                    <Activity className="h-4 w-4 text-[#00E5A0]" /> Strain
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                    {Number(form.strain).toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#8E8EA0]">
                    <Moon className="h-4 w-4 text-[#00E5A0]" /> Sleep
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#F4F4F6]">
                    {Number(form.sleepHours).toFixed(1)}h · {form.sleepQuality}%
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Per-Muscle Recovery Readiness */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#F4F4F6]">Muscle readiness</h3>
              <span className="text-xs text-[#8E8EA0]">Based on recent lifts</span>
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

        {/* Right: Fast NoiseFit Log Form + 7-Day Recovery Trend */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Log today’s wristband snapshot</h3>
            <p className="mt-1 text-xs text-[#8E8EA0]">
              Enter values straight from your NoiseFit app after syncing your band. Stored alongside your 8-day TTL daily record.
            </p>

            <form onSubmit={handleSaveMetrics} className="mt-5 space-y-5">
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
                label="Resting heart rate"
                value={form.restingHr}
                min={35}
                max={120}
                step={1}
                unit=" bpm"
                onChange={(v) => setForm({ ...form, restingHr: v })}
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
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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

              <button
                type="submit"
                className="min-h-[46px] w-full sm:w-auto rounded-xl bg-[#00E5A0] px-6 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] cursor-pointer"
              >
                Save recovery log
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#F4F4F6]">7-day recovery trend</h3>
              <span className="text-xs text-[#8E8EA0]">Recovery · Sleep quality</span>
            </div>

            {chartData.length < 2 ? (
              <p className="mt-6 text-sm text-[#8E8EA0]">
                Log two or more days of recovery metrics to view your trend line.
              </p>
            ) : (
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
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
                    <Area
                      type="monotone"
                      dataKey="recovery"
                      name="Recovery %"
                      stroke="#00E5A0"
                      strokeWidth={2}
                      fill="url(#recGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="sleep"
                      name="Sleep %"
                      stroke="#8E8EA0"
                      strokeWidth={1.5}
                      fill="transparent"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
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
