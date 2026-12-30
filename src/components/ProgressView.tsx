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
import type { DailyLogRecord, NutritionDayState, UserSettings, WorkoutRecord } from '../types';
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

  const [activeTab, setActiveTab] = useState<'overview' | 'strength' | 'history'>('overview');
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
      <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#00E5A0] font-semibold">
              <Calendar className="h-3.5 w-3.5" />
              <span>Last 7 days</span>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-[#F4F4F6]">Weekly Recap</h2>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5">
            <p className="text-xs text-[#8E8EA0]">Sessions</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#F4F4F6]">{weeklyRecap.sessions}</p>
          </div>
          <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5">
            <p className="text-xs text-[#8E8EA0]">Working volume</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#00E5A0]">
              {formatShortVolume(weeklyRecap.totalVolume, settings.weightUnit)}
            </p>
          </div>
          <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5">
            <p className="text-xs text-[#8E8EA0]">PRs hit</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#F4F4F6]">{weeklyRecap.prCount}</p>
          </div>
          <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5">
            <p className="text-xs text-[#8E8EA0]">Daily avg</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-[#F4F4F6]">
              {weeklyRecap.avgCalories > 0
                ? `${weeklyRecap.avgCalories} kcal`
                : weeklyRecap.avgProtein > 0
                  ? `${weeklyRecap.avgProtein}g P`
                  : '—'}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-[#8E8EA0]">
              {weeklyRecap.avgProtein > 0 ? `${weeklyRecap.avgProtein}g P · ` : ''}
              {weeklyRecap.avgWaterMl > 0 ? `${(weeklyRecap.avgWaterMl / 1000).toFixed(1)}L H₂O` : 'No logs yet'}
            </p>
          </div>
        </div>

        {weeklyRecap.muscleSplit.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#0A0A0F] gap-0.5">
              {weeklyRecap.muscleSplit.map((seg, i) => (
                <div
                  key={seg.muscleGroup}
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${seg.pct}%`,
                    backgroundColor: '#00E5A0',
                    opacity: Math.max(0.28, 1 - i * 0.16),
                  }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#8E8EA0]">
              {weeklyRecap.muscleSplit.map((seg) => (
                <span key={seg.muscleGroup} className="tabular-nums">
                  {seg.muscleGroup} <span className="font-semibold text-[#F4F4F6]">{seg.pct}%</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Clean 3-tab switcher */}
      <div className="grid grid-cols-3 rounded-xl border border-[#232332] bg-[#14141C] p-1 sm:inline-flex">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'strength', label: 'Strength' },
            { id: 'history', label: 'History' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#1B1B26] text-[#F4F4F6]'
                : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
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
              <div key={kpi.label} className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-4 sm:p-5">
                <p className="text-xs text-[#8E8EA0]">{kpi.label}</p>
                <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-[#F4F4F6]">
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-[#8E8EA0]">{kpi.sub}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Recent session volume</h3>
            <p className="mt-1 text-xs text-[#8E8EA0]">Sets × Reps × Weight ({settings.weightUnit})</p>
            {volumeBySession.length === 0 ? (
              <p className="mt-6 text-sm text-[#8E8EA0]">Finish your first workout to chart working volume.</p>
            ) : (
              <div className="mt-5 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeBySession} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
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
                    <Bar dataKey="volume" name="Volume" fill="#00E5A0" radius={[6, 6, 0, 0]} />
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
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#00E5A0]" />
                <h2 className="text-base font-semibold text-[#F4F4F6]">Weight progression</h2>
              </div>

              {uniqueExercises.length > 0 && (
                <select
                  aria-label="Select exercise for progression chart"
                  value={selectedExId}
                  onChange={(e) => setSelectedExId(e.target.value)}
                  className="min-h-[40px] max-w-full truncate rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs font-medium text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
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
              <p className="mt-8 text-sm text-[#8E8EA0]">Complete a working set for this exercise to chart progress.</p>
            ) : (
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progression} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#232332" strokeDasharray="3 3" vertical={false} />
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
                    <Line
                      type="monotone"
                      dataKey="e1rm"
                      name={`Est. 1RM (${settings.weightUnit})`}
                      stroke="#00E5A0"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#00E5A0', stroke: '#0A0A0F', strokeWidth: 2 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="topWeight"
                      name={`Top weight (${settings.weightUnit})`}
                      stroke="#F4F4F6"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: '#F4F4F6' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-5">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Estimated 1RM by muscle</h3>
            <p className="mt-1 text-xs text-[#8E8EA0]">Computed from working sets only</p>

            <div className="mt-5 space-y-4">
              {muscleE1rm.map((item) => (
                <div key={item.muscleGroup}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-[#F4F4F6]">{item.muscleGroup}</span>
                    <span className="text-xs font-semibold tabular-nums text-[#00E5A0]">
                      {item.bestE1rm > 0 ? `${item.bestE1rm} ${settings.weightUnit}` : '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#0A0A0F]">
                    <div
                      className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-300"
                      style={{ width: `${(item.bestE1rm / maxMuscle1RM) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs leading-snug text-[#8E8EA0]">
                    {item.topExercise} · {item.workingSets} working sets
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* History: Searchable Session Log with Past-Day Locks */}
      {activeTab === 'history' && (
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Workout history</h3>
            {myWorkouts.length > 0 && (
              <span className="text-xs font-medium tabular-nums text-[#8E8EA0]">{myWorkouts.length} total</span>
            )}
          </div>

          {myWorkouts.length > 3 && (
            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search session name or date (e.g. Push, 2026-12)..."
              className="mt-3 min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
            />
          )}

          {filteredWorkouts.length === 0 ? (
            <p className="mt-5 text-sm text-[#8E8EA0]">
              {myWorkouts.length === 0
                ? 'Clean slate ready. Finish your first session in the Train tab to build your history here.'
                : 'No workouts match your search.'}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#232332]">
              {filteredWorkouts.slice(0, 30).map((w) => {
                const confirming = confirmDeleteId === w.id;
                const locked = w.dateKey < activeDateKey;
                return (
                  <div key={w.id} className="flex min-h-[60px] items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">{w.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0] tabular-nums">
                        {w.dateKey} · {formatTimer(w.durationSec)} · {formatShortVolume(w.totalVolume, settings.weightUnit)}
                        {w.backfilled ? ' · Backfilled' : ''}
                      </p>
                    </div>
                    {locked ? (
                      <span
                        title="Past days are locked after midnight"
                        aria-label="Locked past session"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#8E8EA0]/70 shrink-0"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Locked</span>
                      </span>
                    ) : confirming ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-xl border border-[#232332] px-2.5 text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteWorkout(w.id);
                          }}
                          className="min-h-[36px] rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/50 px-3 text-xs font-semibold text-[#EF4444] hover:bg-[#EF4444]/25 cursor-pointer"
                        >
                          Delete?
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(w.id)}
                        aria-label={`Delete ${w.title}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F59E0B] shrink-0 cursor-pointer"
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
