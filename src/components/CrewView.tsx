import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Crown,
  Flame,
  Hand,
  Lock,
  LogIn,
  Megaphone,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  CrewAlertItem,
  CrewInfo,
  CrewMemberSummary,
  DailyLogRecord,
  IronRankSummary,
  MealSlot,
  ReactionKind,
  ReactionRecord,
  UserSettings,
  WorkoutRecord,
} from '../types';
import {
  computeCrewChallenge,
  computeStreaks,
  filterExpiredPosters,
  formatShortVolume,
  getTtlDaysRemaining,
} from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';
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
  todayKey: string;
  reactions: ReactionRecord[];
  onReact: (targetId: string, kind: ReactionKind) => void;
  onNudgeMember: (memberUid: string, memberName: string) => void;
  onOpenPoster: (log: DailyLogRecord) => void;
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
  ironRank: IronRankSummary;
  momentumCopy: string;
  crewAlerts: CrewAlertItem[];
  unreadAlertCount: number;
  onMarkAlertsRead: () => void;
}

const TIER_ACCENT: Record<IronRankSummary['tier'], string> = {
  Bronze: 'text-[#CD7F32] border-[#CD7F32]/40 bg-[#CD7F32]/10',
  Silver: 'text-[#C0C8D4] border-[#C0C8D4]/40 bg-[#C0C8D4]/10',
  Gold: 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10',
  Obsidian: 'text-[#A78BFA] border-[#A78BFA]/40 bg-[#A78BFA]/10',
  Apex: 'text-[#00E5A0] border-[#00E5A0]/45 bg-[#00E5A0]/12',
};

function formatAlertTime(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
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
  todayKey,
  reactions,
  onReact,
  onNudgeMember,
  onOpenPoster,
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
  ironRank,
  momentumCopy,
  crewAlerts,
  unreadAlertCount,
  onMarkAlertsRead,
}) => {
  const [feedTab, setFeedTab] = useState<'leaderboard' | 'milestones'>('leaderboard');
  const [sortBy, setSortBy] = useState<'pr' | 'volume' | 'consistency'>('volume');
  const [crewNameInput, setCrewNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const streakData = useMemo(
    () =>
      computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        dailyLogs.filter((d) => d.authorId === currentUid),
      ),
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

  const challenge = useMemo(
    () =>
      computeCrewChallenge(
        workouts,
        dailyLogs,
        leaderboard,
        crew ? crew.memberIds.length : leaderboard.length,
        settings.weightUnit,
      ),
    [workouts, dailyLogs, leaderboard, crew, settings.weightUnit],
  );

  const activePosters = useMemo(
    () =>
      filterExpiredPosters(dailyLogs)
        .filter((l) => l.posterReady || (l.waterDone && l.foodDone && l.workoutDone))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 8),
    [dailyLogs],
  );

  const closedTodayByUid = useMemo(() => {
    const map = new Set<string>();
    for (const l of dailyLogs) {
      if (l.dateKey === todayKey && l.waterDone && l.foodDone && l.workoutDone) {
        map.add(l.authorId);
      }
    }
    return map;
  }, [dailyLogs, todayKey]);

  const milestoneFeed = useMemo(() => {
    const prSessions = workouts.filter((w) => w.prCount > 0);
    return (prSessions.length > 0 ? prSessions : workouts).slice(0, 8);
  }, [workouts]);

  const countReactions = (targetId: string, kind: ReactionKind) =>
    reactions.filter((r) => r.targetId === targetId && r.kind === kind).length;

  const hasReacted = (targetId: string, kind: ReactionKind) =>
    reactions.some((r) => r.targetId === targetId && r.kind === kind && r.authorId === currentUid);

  const hasNudgedToday = (memberUid: string) =>
    reactions.some(
      (r) =>
        r.kind === 'nudge' &&
        r.authorId === currentUid &&
        r.targetId === `nudge-${todayKey}-${memberUid}`,
    );

  const allDailyComplete = todayLog.waterDone && todayLog.foodDone && todayLog.workoutDone;
  const podium = leaderboard.slice(0, 3);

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

  const openAlertsSheet = () => {
    triggerHaptic(8);
    setAlertsOpen(true);
    onMarkAlertsRead();
  };

  const pct = (val: number, goal: number) => Math.min(100, Math.round((val / Math.max(1, goal)) * 100));

  return (
    <div className="space-y-6">
      {/* Top Crew Hub Header Card + Alert Bell */}
      <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold tracking-tight text-[#F4F4F6]">
              {crew ? crew.name : 'Crew Hub'}
            </h2>
            <p className="mt-1 text-xs leading-snug text-[#8E8EA0]">{momentumCopy}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAlertsSheet}
              aria-label="Open crew alerts"
              className="relative inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[#232332] bg-[#0A0A0F] text-[#F4F4F6] hover:border-[#00E5A0]/50 hover:bg-[#1B1B26] cursor-pointer"
            >
              <Bell className="h-4 w-4 text-[#00E5A0]" />
              {unreadAlertCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F59E0B] px-1 font-mono text-[10px] font-bold text-[#0A0A0F]">
                  {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                </span>
              )}
            </button>

            {crew && (
              <>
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
              </>
            )}
          </div>
        </div>

        {!userSignedIn ? (
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#232332] pt-5">
            <div className="max-w-md">
              <p className="text-sm font-medium text-[#F4F4F6]">Sync live with up to 5 crew members</p>
              <p className="mt-1 text-xs text-[#8E8EA0]">
                Sign in with Google for invite links, PR alerts, rivalry crowns, hype cheers, and streak nudges. Progress photos stay strictly on-device.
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
          <div className="mt-4 flex items-center justify-between border-t border-[#232332] pt-3.5 text-xs text-[#8E8EA0]">
            <span>{crew.memberIds.length} of 5 member slots filled</span>
            <span className="font-medium tabular-nums text-[#F4F4F6]">
              {5 - crew.memberIds.length} invites remaining
            </span>
          </div>
        )}
      </section>

      {/* Active 8-Day Poster Showcase — FRONT & CENTER at top of Crew Hub */}
      {activePosters.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#00E5A0]" />
              <h3 className="text-sm font-semibold text-[#F4F4F6]">Daily Poster Feed</h3>
            </div>
            <span className="font-mono text-[11px] text-[#8E8EA0]">
              Tap to view, save &amp; share · 8d TTL
            </span>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
            {activePosters.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenPoster(p)}
                className="group relative w-[206px] shrink-0 overflow-hidden rounded-2xl border border-[#232332] bg-[#14141C] text-left transition-colors hover:border-[#00E5A0]/55 cursor-pointer"
              >
                <img
                  src={posterTextureImg}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-22 transition-transform duration-300 group-hover:scale-105"
                />
                <div className="relative bg-gradient-to-b from-[#0A0A0F]/80 via-[#14141C]/78 to-[#0A0A0F]/95 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-[#00E5A0]">
                      CLOSED
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[#8E8EA0]">
                      TTL {getTtlDaysRemaining(p.expiresAtMs)}d
                    </span>
                  </div>

                  <div>
                    <p className="truncate text-sm font-bold text-[#F4F4F6]">{p.authorName}</p>
                    <p className="font-mono text-[11px] tabular-nums text-[#8E8EA0]">{p.dateKey}</p>
                  </div>

                  <div className="flex items-baseline justify-between border-t border-[#232332] pt-2.5">
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#00E5A0]">
                      {p.streakDay}d
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#F4F4F6]">
                      {formatShortVolume(p.totalVolume, settings.weightUnit)}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-Column Competitive Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Weekly Challenge + Rivalry Podium + Leaderboard / Milestones */}
        <div className="space-y-6 lg:col-span-7">
          {/* Weekly Crew Challenge Scoreboard */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#F59E0B]" />
                <h3 className="text-base font-semibold text-[#F4F4F6]">Weekly Crew Challenge</h3>
              </div>
              <span className="font-mono text-[11px] text-[#8E8EA0]">
                Week of {challenge.weekStartKey.slice(5)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  label: 'Sessions',
                  value: `${challenge.totalSessions} / ${challenge.sessionGoal}`,
                  pct: pct(challenge.totalSessions, challenge.sessionGoal),
                },
                {
                  label: 'Squad Volume',
                  value: formatShortVolume(challenge.totalVolume, settings.weightUnit),
                  sub: `Goal ${formatShortVolume(challenge.volumeGoal, settings.weightUnit)}`,
                  pct: pct(challenge.totalVolume, challenge.volumeGoal),
                },
                {
                  label: 'Perfect Days',
                  value: `${challenge.perfectDays} / ${challenge.perfectDayGoal}`,
                  pct: pct(challenge.perfectDays, challenge.perfectDayGoal),
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5 space-y-2"
                >
                  <p className="text-[11px] font-medium text-[#8E8EA0]">{stat.label}</p>
                  <p className="font-mono text-sm font-bold tabular-nums text-[#F4F4F6]">
                    {stat.value}
                  </p>
                  {stat.sub && (
                    <p className="font-mono text-[10px] tabular-nums text-[#8E8EA0]">{stat.sub}</p>
                  )}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#14141C]">
                    <div
                      className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-500"
                      style={{ width: `${stat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Clean Leaderboard / Milestones Switcher */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-xl border border-[#232332] bg-[#14141C] p-1 sm:inline-flex">
              {(
                [
                  { id: 'leaderboard', label: 'Rivalry Board' },
                  { id: 'milestones', label: 'PRs & Hype Feed' },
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
              <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Crown className="h-4 w-4 text-[#F59E0B]" />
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

                {/* Top 3 Podium Strip */}
                {podium.length >= 2 && (
                  <div className="grid grid-cols-3 gap-2.5">
                    {podium.map((m, idx) => (
                      <div
                        key={`pod-${m.uid}`}
                        className={`rounded-xl border p-3 text-center ${
                          idx === 0
                            ? 'border-[#F59E0B]/45 bg-[#F59E0B]/[0.07]'
                            : 'border-[#232332] bg-[#0A0A0F]'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 font-mono text-[10px] font-bold text-[#8E8EA0]">
                          {idx === 0 && <Crown className="h-3 w-3 text-[#F59E0B]" />}
                          <span>#{idx + 1}</span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[#F4F4F6]">
                          {m.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] font-bold tabular-nums text-[#00E5A0]">
                          {sortBy === 'pr'
                            ? `${m.prCount} PR`
                            : sortBy === 'consistency'
                              ? `${m.consistency}%`
                              : formatShortVolume(m.volume, settings.weightUnit)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-[#232332]">
                  {leaderboard.map((m, idx) => {
                    const crowns: string[] = [];
                    if (m.uid === challenge.volumeCrownUid) crowns.push('Vol');
                    if (m.uid === challenge.prCrownUid) crowns.push('PR');
                    if (m.uid === challenge.streakCrownUid) crowns.push('Streak');
                    const teammateOpenToday = !m.isCurrentUser && !closedTodayByUid.has(m.uid);
                    const nudged = hasNudgedToday(m.uid);

                    return (
                      <div key={m.uid} className="flex min-h-[64px] items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="w-5 text-xs font-semibold tabular-nums text-[#8E8EA0] shrink-0">
                            {idx + 1}
                          </span>
                          <div className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#232332] bg-[#1B1B26] text-sm font-semibold text-[#00E5A0] shrink-0">
                            {m.initial}
                            {crowns.length > 0 && (
                              <Crown className="absolute -right-1 -top-1 h-3.5 w-3.5 text-[#F59E0B] fill-[#F59E0B]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold leading-snug text-[#F4F4F6] truncate">
                              {m.name} {m.isCurrentUser ? '· You' : ''}
                            </p>
                            <p className="text-xs leading-snug text-[#8E8EA0] tabular-nums">
                              {m.prCount} PRs · {m.consistency}% active · {m.streak}d streak
                              {crowns.length > 0 ? ` · ${crowns.join('/')} crown` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {teammateOpenToday && (
                            <button
                              type="button"
                              disabled={nudged}
                              onClick={() => {
                                triggerHaptic(12);
                                onNudgeMember(m.uid, m.name);
                              }}
                              className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold cursor-pointer ${
                                nudged
                                  ? 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] cursor-default'
                                  : 'border-[#F59E0B]/45 bg-[#F59E0B]/10 text-[#F59E0B] hover:bg-[#F59E0B]/20'
                              }`}
                            >
                              <Megaphone className="h-3 w-3" />
                              <span>{nudged ? 'Nudged' : 'Nudge'}</span>
                            </button>
                          )}
                          <span className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">
                            {sortBy === 'pr'
                              ? `${m.prCount} PR`
                              : sortBy === 'consistency'
                                ? `${m.consistency}%`
                                : formatShortVolume(m.volume, settings.weightUnit)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#F4F4F6]">PRs &amp; Milestones</h3>
                  <span className="font-mono text-[11px] text-[#8E8EA0]">1-tap hype cheers</span>
                </div>
                {milestoneFeed.length === 0 ? (
                  <p className="mt-4 text-sm text-[#8E8EA0]">
                    No milestones yet. Hit a PR or finish a session to show up here.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#232332]">
                    {milestoneFeed.map((w) => {
                      const fbCount = countReactions(w.id, 'fistbump');
                      const fireCount = countReactions(w.id, 'fire');
                      const hypeCount = countReactions(w.id, 'hype');
                      const didFb = hasReacted(w.id, 'fistbump');
                      const didFire = hasReacted(w.id, 'fire');
                      const didHype = hasReacted(w.id, 'hype');

                      return (
                        <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">
                              {w.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0] tabular-nums">
                              {w.authorName} · {w.dateKey} ·{' '}
                              {formatShortVolume(w.totalVolume, settings.weightUnit)}
                              {w.prCount > 0 ? ` · ${w.prCount} PR` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onReact(w.id, 'fistbump')}
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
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
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                                didFire
                                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                                  : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                              }`}
                            >
                              <Flame className="h-3.5 w-3.5" />
                              <span>{fireCount}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onReact(w.id, 'hype')}
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                                didHype
                                  ? 'border-[#A78BFA] bg-[#A78BFA]/15 text-[#A78BFA]'
                                  : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0] hover:text-[#F4F4F6]'
                              }`}
                            >
                              <Zap className="h-3.5 w-3.5" />
                              <span>{hypeCount}</span>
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

        {/* Right Column: IronRank + 6-Day Streak + Daily Summary Poster */}
        <div className="space-y-6 lg:col-span-5">
          {/* Compact IronRank Progression & Earned Streak Shields */}
          <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#8E8EA0]">IronRank</p>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-xs font-bold tracking-wide ${TIER_ACCENT[ironRank.tier]}`}
                  >
                    {ironRank.tier}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-[#F4F4F6]">
                    {ironRank.xp.toLocaleString('en-US')} XP
                  </span>
                </div>
              </div>

              <div className="text-right">
                <p className="text-[11px] text-[#8E8EA0]">Streak shields</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums text-[#00E5A0]">
                  <Shield className="h-4 w-4" />
                  <span>{ironRank.shieldsEarned}</span>
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8E8EA0]">
                <span>
                  {ironRank.nextTier
                    ? `${Math.max(0, ironRank.nextTierXp - ironRank.xp).toLocaleString('en-US')} XP to ${ironRank.nextTier}`
                    : 'Max tier reached'}
                </span>
                <span>{ironRank.cycleProgressDays}/6 to next shield</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0A0A0F]">
                <div
                  className="h-full rounded-full bg-[#00E5A0] transition-[width] duration-500"
                  style={{ width: `${ironRank.progressPct}%` }}
                />
              </div>
            </div>
          </section>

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
                        <p
                          className={`text-sm ${
                            item.checked ? 'text-[#F4F4F6] font-semibold' : 'text-[#E0E0E8] font-medium'
                          }`}
                        >
                          {item.label}
                        </p>
                        <p
                          className={`mt-0.5 text-xs tabular-nums ${
                            item.checked ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'
                          }`}
                        >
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
                disabled={!allDailyComplete}
                onClick={() => onOpenPoster(todayLog)}
                className={`mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all ${
                  allDailyComplete
                    ? 'bg-[#00E5A0] text-[#0A0A0F] hover:bg-[#19f0b0] shadow-[0_8px_24px_rgba(0,229,160,0.22)] cursor-pointer'
                    : 'border border-[#232332] bg-[#0A0A0F]/80 text-[#8E8EA0] cursor-not-allowed'
                }`}
              >
                {allDailyComplete ? <Share2 className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                <span>
                  {allDailyComplete
                    ? 'Preview & share poster'
                    : 'Complete all 3 to unlock poster'}
                </span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Crew Alerts Sheet */}
      {alertsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Crew alerts"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 pb-safe sm:pb-5 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#F4F4F6]">Crew Alerts</h3>
                <p className="text-xs text-[#8E8EA0]">PR hits, posters unlocked, hype cheers &amp; nudges</p>
              </div>
              <button
                type="button"
                onClick={() => setAlertsOpen(false)}
                aria-label="Close crew alerts"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {crewAlerts.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#8E8EA0]">
                Quiet locker room for now. PRs, completed posters, and nudges appear here live.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#232332]">
                {crewAlerts.map((alert) => (
                  <div key={alert.id} className="flex items-start gap-3 py-3">
                    <span
                      className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                        alert.kind === 'pr'
                          ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                          : alert.kind === 'poster'
                            ? 'border-[#00E5A0]/40 bg-[#00E5A0]/10 text-[#00E5A0]'
                            : alert.kind === 'nudge'
                              ? 'border-[#F43F5E]/40 bg-[#F43F5E]/10 text-[#FB7185]'
                              : 'border-[#A78BFA]/40 bg-[#A78BFA]/10 text-[#A78BFA]'
                      }`}
                    >
                      {alert.kind === 'pr' ? (
                        <Trophy className="h-4 w-4" />
                      ) : alert.kind === 'poster' ? (
                        <Sparkles className="h-4 w-4" />
                      ) : alert.kind === 'nudge' ? (
                        <Megaphone className="h-4 w-4" />
                      ) : (
                        <Zap className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug text-[#F4F4F6]">{alert.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0]">{alert.subtitle}</p>
                    </div>
                    <span className="font-mono text-[10px] text-[#8E8EA0] shrink-0">
                      {formatAlertTime(alert.createdAtMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
