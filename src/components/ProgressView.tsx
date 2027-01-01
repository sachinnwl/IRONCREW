import React, { useMemo, useState } from 'react';
import { Calendar, Lock, Trash2, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BodyMeasurementEntry,
  DailyLogRecord,
  NutritionDayState,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { BodyMeasurementsSection } from './BodyMeasurementsSection';
import {
  computeStreaks,
  computeWeeklyRecap,
  formatShortVolume,
  formatTimer,
  getEstimated1RMByMuscle,
  getExerciseProgression,
  getUniqueExercisesFromHistory,
} from '../lib/analytics';

import { formatDateKey } from '../data/exercises';

interface Props {
  settings: UserSettings;
  workouts: WorkoutRecord[];
  dailyLogs: DailyLogRecord[];
  currentUid: string;
  todayKey?: string;
  onDeleteWorkout: (id: string) => void;
  nutritionDays: Record<string, NutritionDayState>;
  dailyIntakeMap: Record<string, { waterMl: number; proteinG: number }>;
  bodyMeasurements?: BodyMeasurementEntry[];
  onLogMeasurement?: () => void;
  onEditMeasurement?: (entry: BodyMeasurementEntry) => void;
  onDeleteMeasurement?: (id: string) => void;
}

export const ProgressView: React.FC<Props> = ({
  settings,
  workouts,
  dailyLogs,
  currentUid,
  todayKey,
  onDeleteWorkout,
  nutritionDays,
  dailyIntakeMap,
  bodyMeasurements = [],
  onLogMeasurement,
  onEditMeasurement,
  onDeleteMeasurement,
}) => {
  const activeDateKey = todayKey ?? formatDateKey();
  const myWorkouts = useMemo(
    () => workouts.filter((w) => w.authorId === currentUid),
    [workouts, currentUid],
  );

  const uniqueExercises = useMemo(
    () => getUniqueExercisesFromHistory(myWorkouts),
    [myWorkouts],
  );

  const [activeTab, setActiveTab] = useState<'overview' | 'strength' | 'body' | 'history'>('overview');
  const [selectedExId, setSelectedExId] = useState<string>(
    uniqueExercises[0]?.exerciseId || 'barbell-bench',
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  React.useEffect(() => {
    if (
      uniqueExercises.length > 0 &&
      !uniqueExercises.some((e) => e.exerciseId === selectedExId)
    ) {
      setSelectedExId(uniqueExercises[0].exerciseId);
    }
  }, [uniqueExercises, selectedExId]);

  const muscleE1rm = useMemo(() => getEstimated1RMByMuscle(myWorkouts), [myWorkouts]);

  const progression = useMemo(
    () => getExerciseProgression(myWorkouts, selectedExId),
    [myWorkouts, selectedExId],
  );

  const volumeBySession = useMemo(
    () =>
      [...myWorkouts]
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
        .slice(-10)
        .map((w) => ({
          date: w.dateKey.slice(5),
          volume: Math.round(w.totalVolume),
          title: w.title,
        })),
    [myWorkouts],
  );

  const totalVolume = useMemo(
    () => myWorkouts.reduce((acc, w) => acc + w.totalVolume, 0),
    [myWorkouts],
  );
  const totalPRs = useMemo(
    () => myWorkouts.reduce((acc, w) => acc + w.prCount, 0),
    [myWorkouts],
  );
  const topE1rm = useMemo(
    () => Math.max(0, ...muscleE1rm.map((m) => m.bestE1rm)),
    [muscleE1rm],
  );
  const streak = useMemo(
    () => computeStreaks(myWorkouts, dailyLogs.filter((d) => d.authorId === currentUid)),
    [myWorkouts, dailyLogs, currentUid],
  );

  const maxMuscle1RM = Math.max(1, ...muscleE1rm.map((m) => m.bestE1rm));

  const weeklyRecap = useMemo(
    () => computeWeeklyRecap(myWorkouts, nutritionDays, dailyIntakeMap),
    [myWorkouts, nutritionDays, dailyIntakeMap],
  );

  const filteredWorkouts = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return myWorkouts;
    return myWorkouts.filter(
      (w) => w.title.toLowerCase().includes(q) || w.dateKey.includes(q),
    );
  }, [myWorkouts, historySearch]);

  return (
    <div className="space-y-6">
      {/* Weekly Recap Card */}
      <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-emerald-accent font-semibold">
              <Calendar className="h-3.5 w-3.5" />
              <span>Last 7 days</span>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">Weekly Recap</h2>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <p className="text-xs text-ink-muted">Sessions</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-ink">{weeklyRecap.sessions}</p>
          </div>
          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <p className="text-xs text-ink-muted">Working volume</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-emerald-accent">
              {formatShortVolume(weeklyRecap.totalVolume, settings.weightUnit)}
            </p>
          </div>
          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <p className="text-xs text-ink-muted">PRs hit</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-ink">{weeklyRecap.prCount}</p>
          </div>
          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <p className="text-xs text-ink-muted">Daily avg</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-ink">
              {weeklyRecap.avgCalories > 0
                ? `${weeklyRecap.avgCalories} kcal`
                : weeklyRecap.avgProtein > 0
                  ? `${weeklyRecap.avgProtein}g P`
                  : '—'}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
              {weeklyRecap.avgProtein > 0 ? `${weeklyRecap.avgProtein}g P · ` : ''}
              {weeklyRecap.avgWaterMl > 0 ? `${(weeklyRecap.avgWaterMl / 1000).toFixed(1)}L H₂O` : 'No logs yet'}
            </p>
          </div>
        </div>

        {weeklyRecap.muscleSplit.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-canvas gap-0.5">
              {weeklyRecap.muscleSplit.map((seg, i) => (
                <div
                  key={seg.muscleGroup}
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${seg.pct}%`,
                    backgroundColor: 'var(--ic-emerald-cta)',
                    opacity: Math.max(0.28, 1 - i * 0.16),
                  }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
              {weeklyRecap.muscleSplit.map((seg) => (
                <span key={seg.muscleGroup} className="tabular-nums">
                  {seg.muscleGroup} <span className="font-semibold text-ink">{seg.pct}%</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Clean 4-tab switcher */}
      <div className="grid grid-cols-4 rounded-xl border border-hairline bg-surface p-1 sm:inline-flex">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'strength', label: 'Strength' },
            { id: 'body', label: 'Body' },
            { id: 'history', label: 'History' },
          ] as const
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

      {/* Overview: All-time KPI Strip + Session Volume Snapshot */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[
              { label: 'Working volume', value: formatShortVolume(totalVolume, settings.weightUnit), sub: 'Working sets only' },
              { label: 'Personal records', value: String(totalPRs), sub: 'Across history' },
              { label: 'Best est. 1RM', value: `${topE1rm} ${settings.weightUnit}`, sub: 'Estimated max' },
              { label: 'Monthly consistency', value: `${streak.consistencyPct}%`, sub: `${streak.monthlySessions} sessions` },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-2xl border border-hairline bg-surface obsidian-card p-4 sm:p-5">
                <p className="text-xs text-ink-muted">{kpi.label}</p>
                <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-ink">
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-ink-muted">{kpi.sub}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
            <h3 className="text-base font-semibold text-ink">Recent session volume</h3>
            <p className="mt-1 text-xs text-ink-muted">Sets × Reps × Weight ({settings.weightUnit})</p>
            {volumeBySession.length === 0 ? (
              <p className="mt-6 text-sm text-ink-muted">Finish your first workout to chart working volume.</p>
            ) : (
              <div className="mt-5 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeBySession} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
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
                    <Bar dataKey="volume" name="Volume" fill="var(--ic-emerald)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Strength: Exercise Progression + 1RM by Muscle Group */}
      {activeTab === 'strength' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-accent" />
                <h2 className="text-base font-semibold text-ink">Weight progression</h2>
              </div>

              {uniqueExercises.length > 0 && (
                <select
                  aria-label="Select exercise for progression chart"
                  value={selectedExId}
                  onChange={(e) => setSelectedExId(e.target.value)}
                  className="min-h-[40px] max-w-full truncate rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink focus:border-emerald-accent focus:outline-none"
                >
                  {uniqueExercises.map((ex) => (
                    <option key={ex.exerciseId} value={ex.exerciseId}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {progression.length === 0 ? (
              <p className="mt-8 text-sm text-ink-muted">Complete a working set for this exercise to chart progress.</p>
            ) : (
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progression} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="var(--ic-border)" strokeDasharray="3 3" vertical={false} />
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
                    <Line
                      type="monotone"
                      dataKey="e1rm"
                      name={`Est. 1RM (${settings.weightUnit})`}
                      stroke="var(--ic-emerald)"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: 'var(--ic-emerald)', stroke: '#0A0A0F', strokeWidth: 2 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="topWeight"
                      name={`Top weight (${settings.weightUnit})`}
                      stroke="var(--ic-ink)"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: 'var(--ic-ink)' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 lg:col-span-5">
            <h3 className="text-base font-semibold text-ink">Estimated 1RM by muscle</h3>
            <p className="mt-1 text-xs text-ink-muted">Computed from working sets only</p>

            <div className="mt-5 space-y-4">
              {muscleE1rm.map((item) => (
                <div key={item.muscleGroup}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-ink">{item.muscleGroup}</span>
                    <span className="text-xs font-semibold tabular-nums text-emerald-accent">
                      {item.bestE1rm > 0 ? `${item.bestE1rm} ${settings.weightUnit}` : '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-emerald-cta transition-[width] duration-300"
                      style={{ width: `${(item.bestE1rm / maxMuscle1RM) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs leading-snug text-ink-muted">
                    {item.topExercise} · {item.workingSets} working sets
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Body Tape Measurements & US Navy Body Fat % */}
      {activeTab === 'body' && (
        <BodyMeasurementsSection
          settings={settings}
          entries={bodyMeasurements}
          onLogNew={() => onLogMeasurement?.()}
          onEditEntry={(entry) => onEditMeasurement?.(entry)}
          onDeleteEntry={(id) => onDeleteMeasurement?.(id)}
        />
      )}

      {/* History: Searchable Session Log with Past-Day Locks */}
      {activeTab === 'history' && (
        <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-ink">Workout history</h3>
            {myWorkouts.length > 0 && (
              <span className="text-xs font-medium tabular-nums text-ink-muted">{myWorkouts.length} total</span>
            )}
          </div>

          {myWorkouts.length > 3 && (
            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search session name or date (e.g. Push, 2026-12)..."
              className="mt-3 min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
            />
          )}

          {filteredWorkouts.length === 0 ? (
            <p className="mt-5 text-sm text-ink-muted">
              {myWorkouts.length === 0
                ? 'Clean slate ready. Finish your first session in the Train tab to build your history here.'
                : 'No workouts match your search.'}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-hairline">
              {filteredWorkouts.slice(0, 30).map((w) => {
                const confirming = confirmDeleteId === w.id;
                const locked = w.dateKey < activeDateKey;
                return (
                  <div key={w.id} className="flex min-h-[60px] items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug text-ink">{w.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-ink-muted tabular-nums">
                        {w.dateKey} · {formatTimer(w.durationSec)} · {formatShortVolume(w.totalVolume, settings.weightUnit)}
                        {w.backfilled ? ' · Backfilled' : ''}
                      </p>
                    </div>
                    {locked ? (
                      <span
                        title="Past days are locked after midnight"
                        aria-label="Locked past session"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-ink-muted/70 shrink-0"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Locked</span>
                      </span>
                    ) : confirming ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-xl border border-hairline px-2.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteWorkout(w.id);
                          }}
                          className="min-h-[36px] rounded-xl bg-danger-accent/15 border border-danger-accent/50 px-3 text-xs font-semibold text-danger-accent hover:bg-danger-accent/25 cursor-pointer"
                        >
                          Delete?
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(w.id)}
                        aria-label={`Delete ${w.title}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-amber-accent shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
