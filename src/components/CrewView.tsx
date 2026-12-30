import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  Hand,
  Lock,
  LogIn,
  Share2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  CrewInfo,
  CrewMemberSummary,
  DailyLogRecord,
  MealSlot,
  ReactionKind,
  ReactionRecord,
  UserSettings,
  WorkoutRecord,
} from '../types';
import {
  computeStreaks,
  filterExpiredPosters,
  formatShortVolume,
  getTtlDaysRemaining,
} from '../lib/analytics';
import { downloadOrSharePoster, renderSummaryPosterBlob } from '../lib/poster';
import { DailyTargetsCard, type DailyIntake } from './DailyTargetsCard';
import posterTextureImg from '../assets/images/ironcrew_poster_texture_1798554706057.jpg';

interface Props {
  settings: UserSettings;
  userSignedIn: boolean;
  onSignIn: () => void;
  crew: CrewInfo | null;
  onCreateCrew: (name: string) => Promise<void>;
  onJoinCrew: (code: string) => Promise<void>;
  onLeaveCrew: () => Promise<void>;
  workouts: WorkoutRecord[];
  dailyLogs: DailyLogRecord[];
  todayLog: DailyLogRecord;
  reactions: ReactionRecord[];
  onReact: (targetId: string, kind: ReactionKind) => void;
  currentUid: string;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  todayIntake: DailyIntake;
  onChangeWater: (deltaMl: number) => void;
  caloriesLogged?: number;
  mealCount?: number;
  missingMainMeals?: MealSlot[];
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
  onJumpToTrain?: () => void;
}

export const CrewView: React.FC<Props> = ({
  settings,
  userSignedIn,
  onSignIn,
  crew,
  onCreateCrew,
  onJoinCrew,
  onLeaveCrew,
  workouts,
  dailyLogs,
  todayLog,
  reactions,
  onReact,
  currentUid,
  onNotify,
  todayIntake,
  onChangeWater,
  caloriesLogged = 0,
  mealCount = 0,
  missingMainMeals = [],
  supplementsDoneCount,
  onOpenNutrition,
  onJumpToTrain,
}) => {
  const [feedTab, setFeedTab] = useState<'leaderboard' | 'milestones'>('leaderboard');
  const [sortBy, setSortBy] = useState<'pr' | 'volume' | 'consistency'>('volume');
  const [crewNameInput, setCrewNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportingPoster, setExportingPoster] = useState(false);

  const streakData = useMemo(
    () => computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs.filter((d) => d.authorId === currentUid)),
    [workouts, dailyLogs, currentUid],
  );

  const leaderboard = useMemo<CrewMemberSummary[]>(() => {
    const map = new Map<string, { name: string; pr: number; vol: number; dates: Set<string> }>();
    map.set(currentUid, {
      name: settings.displayName,
      pr: 0,
      vol: 0,
      dates: new Set<string>(),
    });

    for (const w of workouts) {
      const entry = map.get(w.authorId) ?? {
        name: w.authorName,
        pr: 0,
        vol: 0,
        dates: new Set<string>(),
      };
      entry.name = w.authorName;
      entry.pr += w.prCount;
      entry.vol += w.totalVolume;
      entry.dates.add(w.dateKey);
      map.set(w.authorId, entry);
    }

    const rows: CrewMemberSummary[] = Array.from(map.entries()).map(([uid, e]) => ({
      uid,
      name: e.name,
      initial: e.name.slice(0, 1).toUpperCase(),
      prCount: e.pr,
      volume: Math.round(e.vol),
      consistency: Math.min(100, Math.round((e.dates.size / 14) * 100)),
      streak: uid === currentUid ? streakData.currentStreak : Math.max(1, Math.min(e.dates.size, 6)),
      isCurrentUser: uid === currentUid,
    }));

    return rows.sort((a, b) => {
      if (sortBy === 'pr') return b.prCount - a.prCount;
      if (sortBy === 'consistency') return b.consistency - a.consistency;
      return b.volume - a.volume;
    });
  }, [workouts, currentUid, settings.displayName, sortBy, streakData.currentStreak]);

  const activePosters = useMemo(
    () =>
      filterExpiredPosters(dailyLogs)
        .filter((l) => l.posterReady || (l.waterDone && l.foodDone && l.workoutDone))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 8),
    [dailyLogs],
  );

  // Storage-lean hype feed: strictly PR sessions & achievement milestones
  const milestoneFeed = useMemo(() => {
    const prSessions = workouts.filter((w) => w.prCount > 0);
    return (prSessions.length > 0 ? prSessions : workouts).slice(0, 6);
  }, [workouts]);

  const countReactions = (targetId: string, kind: ReactionKind) =>
    reactions.filter((r) => r.targetId === targetId && r.kind === kind).length;

  const hasReacted = (targetId: string, kind: ReactionKind) =>
    reactions.some((r) => r.targetId === targetId && r.kind === kind && r.authorId === currentUid);

  const allDailyComplete = todayLog.waterDone && todayLog.foodDone && todayLog.workoutDone;

  const handleCopyInvite = async () => {
    if (!crew) return;
    const link = `${window.location.origin}?join=${crew.inviteCode}`;
    try {
      await navigator.clipboard.writeText(link);
      onNotify(`Invite link copied (${crew.inviteCode})`, 'success');
    } catch {
      onNotify(`Code: ${crew.inviteCode}`, 'info');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crewNameInput.trim()) return;
    setBusy(true);
    try {
      await onCreateCrew(crewNameInput.trim());
      setCrewNameInput('');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setBusy(true);
    try {
      await onJoinCrew(joinCodeInput.trim());
      setJoinCodeInput('');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPoster = async (log: DailyLogRecord) => {
    setExportingPoster(true);
    try {
      const blob = await renderSummaryPosterBlob(
        log,
        crew?.name || 'IronCrew',
        settings.weightUnit,
        posterTextureImg,
      );
      const outcome = await downloadOrSharePoster(blob, log.dateKey);
      onNotify(outcome === 'shared' ? 'Summary poster shared' : 'Summary poster downloaded', 'success');
    } catch {
      onNotify('Could not render summary poster', 'warn');
    } finally {
      setExportingPoster(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Crew Hub + Leaderboard + Recent Feed */}
      <div className="space-y-6 lg:col-span-7">
        {/* Crew Hub (Max 5 members) */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#F4F4F6]">
                {crew ? crew.name : 'Crew Hub'}
              </h2>
            </div>

            {crew && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#00E5A0]/50 bg-[#00E5A0]/10 px-3.5 text-xs font-semibold text-[#00E5A0] hover:bg-[#00E5A0]/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span className="font-mono">{crew.inviteCode}</span>
                </button>
                {crew.ownerId !== currentUid && (
                  <button
                    type="button"
                    onClick={onLeaveCrew}
                    className="inline-flex min-h-[42px] items-center rounded-xl border border-[#232332] px-3 text-xs text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    Leave
                  </button>
                )}
              </div>
            )}
          </div>

          {!userSignedIn ? (
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#232332] pt-5">
              <div className="max-w-md">
                <p className="text-sm font-medium text-[#F4F4F6]">Sync live with up to 5 crew members</p>
                <p className="mt-1 text-xs text-[#8E8EA0]">
                  Sign in with Google to generate invite links, sync PRs, leaderboards, and live hype reactions. Progress photos never leave your device.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : !crew ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-[#232332] pt-5">
              <form onSubmit={handleCreate} className="space-y-2.5">
                <label className="text-xs font-medium text-[#8E8EA0]" htmlFor="new-crew">
                  Create a new 5-member crew
                </label>
                <input
                  id="new-crew"
                  type="text"
                  maxLength={48}
                  value={crewNameInput}
                  onChange={(e) => setCrewNameInput(e.target.value)}
                  placeholder="e.g. Morning Iron"
                  className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] disabled:opacity-50 cursor-pointer"
                >
                  <Users className="h-4 w-4" />
                  <span>Create crew</span>
                </button>
              </form>

              <form onSubmit={handleJoin} className="space-y-2.5">
                <label className="text-xs font-medium text-[#8E8EA0]" htmlFor="join-code">
                  Join with invite code
                </label>
                <input
                  id="join-code"
                  type="text"
                  maxLength={12}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. A7K9P2"
                  className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 font-mono text-sm uppercase tracking-wider text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#232332] bg-[#1B1B26] text-sm font-medium text-[#F4F4F6] hover:bg-[#232332] disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4 text-[#00E5A0]" />
                  <span>Join crew</span>
                </button>
              </form>
            </div>
          ) : (
            <div className="mt-5 flex items-center justify-between border-t border-[#232332] pt-4 text-xs text-[#8E8EA0]">
              <span>
                {crew.memberIds.length} of 5 member slots filled
              </span>
              <span className="font-medium tabular-nums text-[#F4F4F6]">
                {5 - crew.memberIds.length} invites remaining
              </span>
            </div>
          )}
        </section>

        {/* Clean Leaderboard / Milestones Switcher */}
        <div className="space-y-4">
          <div className="grid grid-cols-2 rounded-xl border border-[#232332] bg-[#14141C] p-1 sm:inline-flex">
            {(
              [
                { id: 'leaderboard', label: 'Leaderboard' },
                { id: 'milestones', label: 'Milestones' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFeedTab(tab.id)}
                className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  feedTab === tab.id
                    ? 'bg-[#1B1B26] text-[#F4F4F6]'
                    : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {feedTab === 'leaderboard' ? (
            <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#00E5A0]" />
                  <h3 className="text-base font-semibold text-[#F4F4F6]">Leaderboard</h3>
                </div>

                <div className="inline-flex rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
                  {([
                    { id: 'volume', label: 'Volume' },
                    { id: 'pr', label: 'PRs' },
                    { id: 'consistency', label: 'Active' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSortBy(tab.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        sortBy === tab.id ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 divide-y divide-[#232332]">
                {leaderboard.map((m, idx) => (
                  <div key={m.uid} className="flex min-h-[60px] items-center justify-between gap-3 py-2">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-5 text-xs font-semibold tabular-nums text-[#8E8EA0] shrink-0">{idx + 1}</span>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#232332] bg-[#1B1B26] text-sm font-semibold text-[#00E5A0] shrink-0">
                        {m.initial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">
                          {m.name} {m.isCurrentUser ? '· You' : ''}
                        </p>
                        <p className="text-xs leading-snug text-[#8E8EA0] tabular-nums">
                          {m.prCount} PRs · {m.consistency}% active · {m.streak}d streak
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-[#F4F4F6] shrink-0">
                      {sortBy === 'pr'
                        ? `${m.prCount} PR`
                        : sortBy === 'consistency'
                          ? `${m.consistency}%`
                          : formatShortVolume(m.volume, settings.weightUnit)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F4F4F6]">PRs &amp; Milestones</h3>
              </div>
              {milestoneFeed.length === 0 ? (
                <p className="mt-4 text-sm text-[#8E8EA0]">No milestones yet. Hit a PR or finish a session to show up here.</p>
              ) : (
                <div className="mt-4 divide-y divide-[#232332]">
                  {milestoneFeed.map((w) => {
                    const fbCount = countReactions(w.id, 'fistbump');
                    const fireCount = countReactions(w.id, 'fire');
                    const didFb = hasReacted(w.id, 'fistbump');
                    const didFire = hasReacted(w.id, 'fire');

                    return (
                      <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">{w.title}</p>
                          <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0] tabular-nums">
                            {w.authorName} · {w.dateKey} · {formatShortVolume(w.totalVolume, settings.weightUnit)}
                            {w.prCount > 0 ? ` · ${w.prCount} PR` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onReact(w.id, 'fistbump')}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              didFb
                                ? 'border-[#00E5A0] bg-[#00E5A0]/15 text-[#00E5A0]'
                                : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                            }`}
                          >
                            <Hand className="h-3.5 w-3.5" />
                            <span>{fbCount}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onReact(w.id, 'fire')}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              didFire
                                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                                : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                            }`}
                          >
                            <Flame className="h-3.5 w-3.5" />
                            <span>{fireCount}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Right Column: 6-Day Streak + Daily Checklist + 8-Day Poster */}
      <div className="space-y-6 lg:col-span-5">
        {/* 6-Day Weekly Streak (Sundays auto-skipped) */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <p className="text-xs text-[#8E8EA0]">6-day cycle</p>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums text-[#00E5A0]">
                {streakData.currentStreak}d
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#8E8EA0]">This month</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#F4F4F6]">
                {streakData.monthlySessions} sessions
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-2">
            {streakData.weeklyDays.map((d) => (
              <div
                key={d.dateKey}
                className={`flex flex-col items-center justify-center rounded-xl border py-2.5 text-center transition-colors ${
                  d.isSunday
                    ? 'border-[#232332]/60 bg-[#0A0A0F]/40 text-[#8E8EA0]/60'
                    : d.done
                      ? 'border-[#00E5A0]/50 bg-[#00E5A0]/12 text-[#00E5A0]'
                      : d.isToday
                        ? 'border-[#F4F4F6]/40 bg-[#1B1B26] text-[#F4F4F6]'
                        : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0]'
                }`}
              >
                <span className="text-[10px] font-medium">{d.label}</span>
                <span className="mt-1 text-xs font-semibold tabular-nums">
                  {d.isSunday ? 'Rest' : d.done ? '✓' : d.dateKey.slice(8)}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Daily Summary Poster: Progress Bars Only + 3 Action Rows */}
        <section className="relative overflow-hidden rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card">
          <img
            src={posterTextureImg}
            alt="Minimalist obsidian gym barbell backdrop"
            className="absolute inset-0 h-full w-full object-cover opacity-22"
          />
          <div className="relative bg-gradient-to-b from-[#14141C]/86 via-[#14141C]/84 to-[#0A0A0F]/96 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold tracking-tight text-[#F4F4F6]">Daily summary poster</h3>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  allDailyComplete ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'
                }`}
              >
                {[todayLog.waterDone, todayLog.foodDone, todayLog.workoutDone].filter(Boolean).length}/3 done
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#232332] bg-[#0A0A0F]/65 p-3.5 sm:p-4">
              <DailyTargetsCard
                intake={todayIntake}
                waterTargetMl={settings.waterTargetMl ?? 3500}
                proteinTargetG={settings.proteinTargetG ?? 150}
                onChangeWater={onChangeWater}
                caloriesLogged={caloriesLogged}
                calorieTarget={settings.calorieTarget ?? 2200}
                mealCount={mealCount}
                supplementsDoneCount={supplementsDoneCount}
                progressOnly
              />
            </div>

            <div className="mt-3 divide-y divide-[#232332]">
              {(() => {
                const waterTarget = settings.waterTargetMl ?? 3500;
                const waterLeft = Math.max(0, waterTarget - todayIntake.waterMl);
                const mealLabels: Record<MealSlot, string> = {
                  breakfast: 'Breakfast',
                  lunch: 'Lunch',
                  dinner: 'Dinner',
                  snacks: 'Snacks',
                };
                const formatMissing = (missing: MealSlot[]) => {
                  if (missing.length === 0) return 'Breakfast, Lunch & Dinner logged';
                  const names = missing.map((m) => mealLabels[m]);
                  if (names.length === 1) return `${names[0]} left`;
                  if (names.length === 2) return `${names[0]} & ${names[1]} left`;
                  return `${names[0]}, ${names[1]} & ${names[2]} left`;
                };
                const rows = [
                  {
                    key: 'waterDone',
                    label: 'Hydration target logged',
                    checked: todayLog.waterDone,
                    hint: todayLog.waterDone ? 'Target reached' : `${waterLeft} ml left`,
                    actionLabel: todayLog.waterDone ? 'Add more' : 'Add water',
                    onAction: () => onOpenNutrition?.('water'),
                  },
                  {
                    key: 'foodDone',
                    label: 'Main meals logged',
                    checked: todayLog.foodDone,
                    hint: todayLog.foodDone
                      ? 'Breakfast, Lunch & Dinner logged'
                      : `${formatMissing(missingMainMeals)} · snacks optional`,
                    actionLabel: todayLog.foodDone ? 'Add meal' : 'Log meal',
                    onAction: () => onOpenNutrition?.('food'),
                  },
                  {
                    key: 'workoutDone',
                    label: 'Training session completed',
                    checked: todayLog.workoutDone,
                    hint: todayLog.workoutDone ? 'Workout saved' : 'Finish a workout session',
                    actionLabel: 'Train',
                    onAction: () => onJumpToTrain?.(),
                  },
                ];
                return rows.map((item) => (
                  <div
                    key={item.key}
                    className="flex min-h-[58px] w-full items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${item.checked ? 'text-[#F4F4F6] font-semibold' : 'text-[#E0E0E8] font-medium'}`}>
                        {item.label}
                      </p>
                      <p className={`mt-0.5 text-xs tabular-nums ${item.checked ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'}`}>
                        {item.hint}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={item.onAction}
                        className="inline-flex min-h-[34px] items-center rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs font-semibold text-[#00E5A0] hover:border-[#00E5A0]/50 hover:bg-[#1B1B26] transition-colors cursor-pointer"
                      >
                        {item.actionLabel}
                      </button>
                      {item.checked && (
                        <span
                          aria-label={`${item.label} completed`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#00E5A0] text-[#0A0A0F] shadow-[0_0_12px_rgba(0,229,160,0.35)]"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                        </span>
                      )}
                    </div>
                  </div>
                ));
              })()}
            </div>

            <button
              type="button"
              disabled={!allDailyComplete || exportingPoster}
              onClick={() => handleExportPoster(todayLog)}
              className={`mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all ${
                allDailyComplete
                  ? 'bg-[#00E5A0] text-[#0A0A0F] hover:bg-[#19f0b0] shadow-[0_8px_24px_rgba(0,229,160,0.22)] cursor-pointer'
                  : 'border border-[#232332] bg-[#0A0A0F]/80 text-[#8E8EA0] cursor-not-allowed'
              }`}
            >
              {allDailyComplete ? <Share2 className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              <span>
                {allDailyComplete
                  ? exportingPoster
                    ? 'Rendering poster...'
                    : 'Share summary poster'
                  : 'Complete all 3 to unlock poster'}
              </span>
            </button>
          </div>
        </section>

        {/* Recent Posters */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#F4F4F6]">Recent posters</h3>
          {activePosters.length === 0 ? (
            <p className="mt-2.5 text-sm text-[#8E8EA0]">No posters yet. Shared posters clear automatically after 8 days.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#232332]">
              {activePosters.map((p) => (
                <div key={p.id} className="flex min-h-[54px] items-center justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-[#F4F4F6]">
                      {p.authorName} · {p.dateKey}
                    </p>
                    <p className="text-xs leading-snug tabular-nums text-[#8E8EA0]">
                      {formatShortVolume(p.totalVolume, settings.weightUnit)} · {p.streakDay}d · Expires in {getTtlDaysRemaining(p.expiresAtMs)}d
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportPoster(p)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#232332] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] shrink-0 cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[#00E5A0]" />
                    <span>PNG</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
