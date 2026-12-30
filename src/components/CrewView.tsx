import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  Hand,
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
  onToggleDailyTask: (task: 'waterDone' | 'foodDone' | 'workoutDone') => void;
  reactions: ReactionRecord[];
  onReact: (targetId: string, kind: ReactionKind) => void;
  currentUid: string;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  todayIntake: DailyIntake;
  onChangeWater: (deltaMl: number) => void;
  onChangeProtein: (deltaG: number) => void;
  caloriesLogged?: number;
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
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
  onToggleDailyTask,
  reactions,
  onReact,
  currentUid,
  onNotify,
  todayIntake,
  onChangeWater,
  onChangeProtein,
  caloriesLogged,
  supplementsDoneCount,
  onOpenNutrition,
}) => {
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
              <p className="text-xs text-[#8E8EA0]">5-member squad · Free Firestore JSON sync</p>
              <h2 className="mt-1 text-xl font-bold text-[#F4F4F6]">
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
              <span className="font-mono tabular-nums text-[#F4F4F6]">
                {5 - crew.memberIds.length} invites remaining
              </span>
            </div>
          )}
        </section>

        {/* Live Leaderboard */}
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
                  <span className="w-5 font-mono text-xs tabular-nums text-[#8E8EA0] shrink-0">{idx + 1}</span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#232332] bg-[#1B1B26] text-sm font-semibold text-[#00E5A0] shrink-0">
                    {m.initial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">
                      {m.name} {m.isCurrentUser ? '· You' : ''}
                    </p>
                    <p className="text-xs leading-snug text-[#8E8EA0] font-mono tabular-nums">
                      {m.prCount} PRs · {m.consistency}% active · {m.streak}d streak
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6] shrink-0">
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

        {/* PRs & Milestones Feed (Zero chat bloat to protect free Firestore quota) */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[#F4F4F6]">PRs &amp; Milestones</h3>
            <span className="text-[11px] text-[#8E8EA0]">Hype reactions only · zero chat bloat</span>
          </div>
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
                    <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0] font-mono tabular-nums">
                      {w.authorName} · {w.dateKey} · {formatShortVolume(w.totalVolume, settings.weightUnit)}
                      {w.prCount > 0 ? ` · ${w.prCount} PR` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onReact(w.id, 'fistbump')}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 font-mono text-xs tabular-nums transition-colors cursor-pointer ${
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
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 font-mono text-xs tabular-nums transition-colors cursor-pointer ${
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
        </section>
      </div>

      {/* Right Column: 6-Day Streak + Daily Checklist + 8-Day Poster */}
      <div className="space-y-6 lg:col-span-5">
        {/* 6-Day Weekly Streak (Sundays auto-skipped) */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <p className="text-xs text-[#8E8EA0]">6-day cycle · Sundays skipped</p>
              <p className="mt-1 font-mono text-4xl font-bold tabular-nums text-[#00E5A0]">
                {streakData.currentStreak}d
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#8E8EA0]">This month</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F4F4F6]">
                {streakData.monthlySessions} sessions
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-2">
            {streakData.weeklyDays.map((d) => (
              <div
                key={d.dateKey}
                className={`flex flex-col items-center justify-center rounded-xl border py-2.5 text-center ${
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
                <span className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {d.isSunday ? 'Rest' : d.done ? '✓' : d.dateKey.slice(8)}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Daily Cycle Tasks & Auto-Expiring 8-Day Summary Poster */}
        <section className="relative overflow-hidden rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card">
          <img
            src={posterTextureImg}
            alt="Minimalist obsidian gym barbell backdrop"
            className="absolute inset-0 h-full w-full object-cover opacity-25"
          />
          <div className="relative bg-gradient-to-b from-[#14141C]/85 via-[#14141C]/80 to-[#0A0A0F]/95 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs leading-snug text-[#8E8EA0]">Completion only · meals &amp; stack stay private</p>
                <h3 className="mt-1 text-base font-semibold text-[#F4F4F6]">Daily summary poster</h3>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#8E8EA0] shrink-0">
                {[todayLog.waterDone, todayLog.foodDone, todayLog.workoutDone].filter(Boolean).length}/3
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#232332] bg-[#0A0A0F]/55 p-3 sm:p-3.5">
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

            <div className="mt-3 divide-y divide-[#232332]">
              {([
                { key: 'waterDone', label: 'Hydration target logged' },
                { key: 'foodDone', label: 'Meals & protein logged' },
                { key: 'workoutDone', label: 'Training session completed' },
              ] as const).map((item) => {
                const checked = todayLog[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onToggleDailyTask(item.key)}
                    className="flex min-h-[50px] w-full items-center justify-between gap-3 py-2 text-left cursor-pointer"
                  >
                    <span className={`text-sm ${checked ? 'text-[#F4F4F6] font-medium' : 'text-[#8E8EA0]'}`}>
                      {item.label}
                    </span>
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                        checked
                          ? 'border-[#00E5A0] bg-[#00E5A0] text-[#0A0A0F]'
                          : 'border-[#232332] bg-[#0A0A0F] text-transparent'
                      }`}
                    >
                      <Check className="h-4 w-4 stroke-[2.5]" />
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!allDailyComplete || exportingPoster}
              onClick={() => handleExportPoster(todayLog)}
              className="mt-5 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] transition-opacity disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>
                {allDailyComplete
                  ? exportingPoster
                    ? 'Rendering poster...'
                    : 'Share summary poster'
                  : 'Complete all 3 tasks to unlock poster'}
              </span>
            </button>
          </div>
        </section>

        {/* Active 8-Day TTL Posters */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#F4F4F6]">Active posters (8-day TTL)</h3>
          {activePosters.length === 0 ? (
            <p className="mt-3 text-sm text-[#8E8EA0]">No active daily posters yet. Expired records purge automatically after 8 days.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#232332]">
              {activePosters.map((p) => (
                <div key={p.id} className="flex min-h-[54px] items-center justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-[#F4F4F6]">
                      {p.authorName} · {p.dateKey}
                    </p>
                    <p className="font-mono text-xs leading-snug tabular-nums text-[#8E8EA0]">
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
