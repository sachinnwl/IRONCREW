import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Crown,
  Flame,
  Footprints,
  Hand,
  Lock,
  LogIn,
  MapPin,
  Megaphone,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  CardioActivityRecord,
  CrewAlertItem,
  CrewInfo,
  CrewMemberProfile,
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
  getPosterSessionSummary,
  getTtlDaysRemaining,
  isPlaceholderDisplayName,
} from '../lib/analytics';
import {
  formatDistanceKm,
  formatDurationClock,
  formatPace,
  isMemberAtGymNow,
} from '../lib/geoActivity';
import { triggerHaptic } from '../lib/feedback';
import posterTextureImg from '../assets/images/ironcrew_poster_texture_1798554706057.jpg';

interface Props {
  settings: UserSettings;
  userSignedIn: boolean;
  onSignIn: () => void;
  crew: CrewInfo | null;
  crewMembers?: CrewMemberProfile[];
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
  todayIntake: { waterMl: number; proteinG: number };
  onChangeWater: (deltaMl: number) => void;
  caloriesLogged?: number;
  carbsLogged?: number;
  fatLogged?: number;
  mealCount?: number;
  missingMainMeals?: MealSlot[];
  supplementsDoneCount?: number;
  onOpenNutrition?: (initialTab?: 'food' | 'supplements' | 'water') => void;
  onJumpToTrain?: () => void;
  onJumpToFuel?: () => void;
  ironRank: IronRankSummary;
  momentumCopy: string;
  crewAlerts: CrewAlertItem[];
  unreadAlertCount: number;
  onMarkAlertsRead: () => void;
  cardioActivities?: CardioActivityRecord[];
  onOpenGymPin?: () => void;
  onOpenRunTracker?: () => void;
  onDeleteCardioActivity?: (id: string) => void;
  isAtGymNow?: boolean;
}

const TIER_ACCENT: Record<IronRankSummary['tier'], string> = {
  Bronze: 'text-bronze-accent border-bronze-accent/40 bg-bronze-accent/10',
  Silver: 'text-silver-accent border-silver-accent/40 bg-silver-accent/10',
  Gold: 'text-amber-accent border-amber-accent/40 bg-amber-accent/10',
  Obsidian: 'text-violet-accent border-violet-accent/40 bg-violet-accent/10',
  Apex: 'text-emerald-accent border-emerald-accent/45 bg-emerald-accent/12',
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
  crewMembers = [],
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
  caloriesLogged = 0,
  missingMainMeals = [],
  onOpenNutrition,
  onJumpToTrain,
  onJumpToFuel,
  ironRank,
  momentumCopy,
  crewAlerts,
  unreadAlertCount,
  onMarkAlertsRead,
  cardioActivities = [],
  onOpenGymPin,
  onOpenRunTracker,
  onDeleteCardioActivity,
  isAtGymNow = false,
}) => {
  const [feedTab, setFeedTab] = useState<'leaderboard' | 'milestones' | 'cardio'>('leaderboard');
  const [sortBy, setSortBy] = useState<'pr' | 'volume' | 'consistency'>('volume');
  const [crewNameInput, setCrewNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);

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

  // Build unified 5-slot Crew Roster uniting crew.memberIds, crewMembers, workouts, and today's dailyLogs
  const crewRoster = useMemo(() => {
    if (!crew) return [];
    const uidOrder = Array.from(new Set([crew.ownerId, ...crew.memberIds]));
    const memberDocMap = new Map(crewMembers.map((m) => [m.uid, m]));

    // Latest real display name fallback from workouts / dailyLogs (skipping generic placeholders)
    const nameFallback = new Map<string, string>();
    for (const w of workouts) {
      if (w.authorName && !isPlaceholderDisplayName(w.authorName) && !nameFallback.has(w.authorId)) {
        nameFallback.set(w.authorId, w.authorName.trim());
      }
    }
    for (const l of dailyLogs) {
      if (l.authorName && !isPlaceholderDisplayName(l.authorName) && !nameFallback.has(l.authorId)) {
        nameFallback.set(l.authorId, l.authorName.trim());
      }
    }

    const todayLogByUid = new Map<string, DailyLogRecord>();
    for (const l of dailyLogs) {
      if (l.dateKey === todayKey) todayLogByUid.set(l.authorId, l);
    }
    todayLogByUid.set(currentUid, todayLog);

    const workoutDatesByUid = new Map<string, Set<string>>();
    for (const w of workouts) {
      const set = workoutDatesByUid.get(w.authorId) ?? new Set<string>();
      set.add(w.dateKey);
      workoutDatesByUid.set(w.authorId, set);
    }

    const items = uidOrder.slice(0, 5).map((uid, idx) => {
      const isMe = uid === currentUid;
      const isOwner = uid === crew.ownerId;
      const docMeta = memberDocMap.get(uid);
      const docName = docMeta?.displayName && !isPlaceholderDisplayName(docMeta.displayName)
        ? docMeta.displayName.trim()
        : '';
      const fallbackName = nameFallback.get(uid) || '';
      const myName = !isPlaceholderDisplayName(settings.displayName)
        ? settings.displayName.trim()
        : docName || fallbackName || 'You';
      const displayName = isMe
        ? myName
        : docName || fallbackName || `Member ${idx + 1}`;
      const firstName = displayName.split(/\s+/)[0] || displayName;
      const initial = (
        (isMe ? settings.avatarInitial : docMeta?.avatarInitial) ||
        displayName.slice(0, 1) ||
        'M'
      )
        .trim()
        .toUpperCase()
        .slice(0, 2);

      const logToday = todayLogByUid.get(uid);
      const waterDone = Boolean(logToday?.waterDone);
      const foodDone = Boolean(logToday?.foodDone);
      const workoutDone = Boolean(logToday?.workoutDone);
      const allDoneToday = waterDone && foodDone && workoutDone;
      const streak = isMe
        ? streakData.currentStreak
        : logToday?.streakDay && logToday.streakDay > 0
          ? logToday.streakDay
          : Math.min(workoutDatesByUid.get(uid)?.size ?? 0, 6);

      const atGym = isMe
        ? isAtGymNow || isMemberAtGymNow(docMeta ?? {})
        : isMemberAtGymNow(docMeta ?? {});

      return {
        uid,
        displayName,
        firstName,
        initial,
        isMe,
        isOwner,
        waterDone,
        foodDone,
        workoutDone,
        allDoneToday,
        streak,
        atGym,
      };
    });

    // Sort: Captain first, then You, then At Gym, then highest streak
    return items.sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      if (a.atGym !== b.atGym) return a.atGym ? -1 : 1;
      return b.streak - a.streak;
    });
  }, [crew, crewMembers, workouts, dailyLogs, todayKey, currentUid, todayLog, settings.displayName, settings.avatarInitial, streakData.currentStreak, isAtGymNow]);

  const atGymCount = useMemo(
    () => crewRoster.filter((m) => m.atGym).length,
    [crewRoster],
  );

  const cardioLeaderboard = useMemo(() => {
    const map = new Map<
      string,
      { uid: string; name: string; distanceMeters: number; approxSteps: number; calories: number; count: number }
    >();
    for (const a of cardioActivities) {
      const prev = map.get(a.authorId) ?? {
        uid: a.authorId,
        name: a.authorName,
        distanceMeters: 0,
        approxSteps: 0,
        calories: 0,
        count: 0,
      };
      prev.name = a.authorName;
      prev.distanceMeters += a.distanceMeters;
      prev.approxSteps += a.approxSteps;
      prev.calories += a.caloriesBurned;
      prev.count += 1;
      map.set(a.authorId, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.distanceMeters - a.distanceMeters);
  }, [cardioActivities]);

  const selectedMember = useMemo(
    () => (selectedMemberUid ? crewRoster.find((m) => m.uid === selectedMemberUid) ?? null : null),
    [selectedMemberUid, crewRoster],
  );

  const openSlotCount = crew ? Math.max(0, 5 - crewRoster.length) : 0;

  const handleCopyInvite = async () => {
    if (!crew) return;
    const code = crew.inviteCode.trim().toUpperCase();
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    triggerHaptic(12);
    if (copied) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
      onNotify(`Copied code ${code}`, 'success');
    } else {
      onNotify(`Code: ${code}`, 'info');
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
      <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold tracking-tight text-ink">
              {crew ? crew.name : 'Crew Hub'}
            </h2>
            <p className="mt-1 text-xs leading-snug text-ink-muted">{momentumCopy}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAlertsSheet}
              aria-label="Open crew alerts"
              className="relative inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-hairline bg-canvas text-ink hover:border-emerald-accent/50 hover:bg-surface-raised cursor-pointer"
            >
              <Bell className="h-4 w-4 text-emerald-accent" />
              {unreadAlertCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-accent px-1 font-mono text-[10px] font-bold text-on-accent">
                  {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                </span>
              )}
            </button>

            {crew && (
              <>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  aria-label={`Copy invite code ${crew.inviteCode}`}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    copiedCode
                      ? 'border-emerald-accent bg-emerald-accent/20 text-emerald-accent'
                      : 'border-emerald-accent/50 bg-emerald-accent/10 text-emerald-accent hover:bg-emerald-accent/20'
                  }`}
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span className="font-mono tracking-wider">{copiedCode ? 'Copied' : crew.inviteCode}</span>
                </button>
                {crew.ownerId !== currentUid && (
                  <button
                    type="button"
                    onClick={onLeaveCrew}
                    className="inline-flex min-h-[42px] items-center rounded-xl border border-hairline px-3 text-xs text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Leave
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {!userSignedIn ? (
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-hairline pt-5">
            <div className="max-w-md">
              <p className="text-sm font-medium text-ink">Sync live with up to 5 crew members</p>
              <p className="mt-1 text-xs text-ink-muted">
                Sign in with Google for invite links, PR alerts, rivalry crowns, hype cheers, and streak nudges. Progress photos stay strictly on-device.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in with Google</span>
            </button>
          </div>
        ) : !crew ? (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-hairline pt-5">
            <form onSubmit={handleCreate} className="space-y-2.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="new-crew">
                Create a new 5-member crew
              </label>
              <input
                id="new-crew"
                type="text"
                maxLength={48}
                value={crewNameInput}
                onChange={(e) => setCrewNameInput(e.target.value)}
                placeholder="e.g. Morning Iron"
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent disabled:opacity-50 cursor-pointer"
              >
                <Users className="h-4 w-4" />
                <span>Create crew</span>
              </button>
            </form>

            <form onSubmit={handleJoin} className="space-y-2.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="join-code">
                Join with invite code
              </label>
              <input
                id="join-code"
                type="text"
                maxLength={12}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. A7K9P2"
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-sm uppercase tracking-wider text-ink focus:border-emerald-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-surface-raised text-sm font-medium text-ink hover:bg-hairline disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="h-4 w-4 text-emerald-accent" />
                <span>Join crew</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="mt-4 border-t border-hairline pt-4 space-y-3">
            {/* Shared Crew Gym Pin + Quick Launch */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas px-3 py-2.5">
              <button
                type="button"
                onClick={onOpenGymPin}
                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    atGymCount > 0 ? 'bg-emerald-accent/12 text-emerald-accent' : 'bg-surface text-ink-muted'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-ink">
                    {crew?.gym?.name || 'Pin Crew Gym'}
                  </span>
                  <span className="block text-[10px] text-ink-muted">
                    {atGymCount > 0
                      ? `${atGymCount} live at the gym`
                      : crew?.gym
                        ? `${crew.gym.radiusM}m zone · tap to check in`
                        : 'Set shared geofence for arrival alerts'}
                  </span>
                </span>
              </button>
              {onOpenRunTracker && (
                <button
                  type="button"
                  onClick={onOpenRunTracker}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-accent/12 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-accent transition hover:bg-emerald-accent/20 cursor-pointer"
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>Walk / Run</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span className="font-medium text-ink-soft">Squad roster</span>
              <span className="font-mono tabular-nums">{crewRoster.length}/5 filled</span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {crewRoster.map((member) => {
                const selected = selectedMemberUid === member.uid;
                return (
                  <button
                    key={member.uid}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setSelectedMemberUid((prev) => (prev === member.uid ? null : member.uid));
                    }}
                    title={`${member.displayName} · ${member.streak}d streak${member.atGym ? ' · At the Gym' : ''}${member.allDoneToday ? ' · All 3 closed' : ''}`}
                    className={`flex min-h-[82px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 transition-colors cursor-pointer ${
                      selected
                        ? 'border-emerald-accent/60 bg-emerald-accent/10'
                        : member.atGym
                          ? 'border-emerald-accent/45 bg-emerald-accent/10'
                          : 'border-hairline bg-canvas/80 hover:border-hairline-active'
                    }`}
                  >
                    <div className="relative">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold ${
                          member.atGym || member.allDoneToday
                            ? 'border-emerald-accent/65 bg-emerald-accent/15 text-emerald-accent'
                            : 'border-hairline bg-surface-raised text-ink'
                        }`}
                      >
                        {member.initial}
                      </span>
                      {member.isOwner && (
                        <Crown
                          aria-label="Crew captain"
                          className="absolute -left-1.5 -top-2 h-3.5 w-3.5 -rotate-12 text-amber-accent fill-amber-accent drop-shadow-sm"
                        />
                      )}
                      {member.atGym ? (
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-cta opacity-75" />
                          <span className="relative h-2.5 w-2.5 rounded-full bg-emerald-cta ring-2 ring-canvas" />
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-canvas ${
                            member.allDoneToday ? 'bg-emerald-cta' : 'bg-ink-ghost'
                          }`}
                        />
                      )}
                    </div>
                    <span className="max-w-full truncate text-[11px] font-medium leading-tight text-ink">
                      {member.firstName}
                    </span>
                    {member.atGym ? (
                      <span className="rounded bg-emerald-cta px-1 py-px text-[8px] font-extrabold uppercase tracking-wider text-on-accent leading-none">
                        AT GYM
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] leading-none tabular-nums text-ink-muted">
                        {member.streak}d
                      </span>
                    )}
                  </button>
                );
              })}

              {Array.from({ length: openSlotCount }).map((_, idx) => (
                <button
                  key={`open-${idx}`}
                  type="button"
                  onClick={handleCopyInvite}
                  aria-label="Copy invite code to fill open slot"
                  className="flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-hairline bg-canvas/45 px-1 py-2 text-ink-muted hover:border-emerald-accent/50 hover:text-emerald-accent transition-colors cursor-pointer"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-current/40">
                    <UserPlus className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[11px] font-medium leading-tight">Invite</span>
                  <span className="font-mono text-[10px] leading-none tabular-nums opacity-70">
                    #{crewRoster.length + idx + 1}
                  </span>
                </button>
              ))}
            </div>

            {selectedMember && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="truncate font-semibold text-ink">
                    {selectedMember.displayName}
                    {selectedMember.isOwner ? ' · Captain' : ''}
                    {selectedMember.isMe ? ' · You' : ''}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums text-ink-muted">
                    <span className={selectedMember.waterDone ? 'text-emerald-accent' : ''}>
                      Water {selectedMember.waterDone ? '✓' : '·'}
                    </span>
                    <span className={selectedMember.foodDone ? 'text-emerald-accent' : ''}>
                      Food {selectedMember.foodDone ? '✓' : '·'}
                    </span>
                    <span className={selectedMember.workoutDone ? 'text-emerald-accent' : ''}>
                      Lift {selectedMember.workoutDone ? '✓' : '·'}
                    </span>
                    <span className="font-mono">{selectedMember.streak}d streak</span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!selectedMember.isMe && !selectedMember.allDoneToday && (
                    <button
                      type="button"
                      disabled={hasNudgedToday(selectedMember.uid)}
                      onClick={() => {
                        triggerHaptic(12);
                        onNudgeMember(selectedMember.uid, selectedMember.displayName);
                      }}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                        hasNudgedToday(selectedMember.uid)
                          ? 'border-hairline bg-surface text-ink-muted cursor-default'
                          : 'border-amber-accent/45 bg-amber-accent/10 text-amber-accent hover:bg-amber-accent/20'
                      }`}
                    >
                      <Megaphone className="h-3 w-3" />
                      <span>{hasNudgedToday(selectedMember.uid) ? 'Nudged' : 'Nudge'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedMemberUid(null)}
                    aria-label="Close member details"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Active 8-Day Poster Showcase — FRONT & CENTER at top of Crew Hub */}
      {activePosters.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-accent" />
              <h3 className="text-sm font-semibold text-ink">Daily Poster Feed</h3>
            </div>
            <span className="font-mono text-[11px] text-ink-muted">
              Tap to view, save &amp; share · 8d TTL
            </span>
          </div>

          <div
            className={
              activePosters.length === 1
                ? 'grid grid-cols-1 sm:max-w-md'
                : 'flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0'
            }
          >
            {activePosters.map((p) => {
              const sessionMeta = getPosterSessionSummary(p, workouts);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenPoster(p)}
                  className={`group relative overflow-hidden rounded-2xl border border-hairline bg-surface obsidian-card text-left transition-colors hover:border-emerald-accent/55 cursor-pointer ${
                    activePosters.length === 1 ? 'w-full' : 'w-[244px] shrink-0'
                  }`}
                >
                  <img
                    src={posterTextureImg}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover opacity-22 transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="relative bg-gradient-to-b from-canvas/80 via-surface/78 to-canvas/95 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-accent">
                        CLOSED
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                        TTL {getTtlDaysRemaining(p.expiresAtMs)}d
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-bold text-ink">{p.authorName}</p>
                      <p className="font-mono text-[11px] tabular-nums text-ink-muted">{p.dateKey}</p>
                      {sessionMeta.combinedLabel && (
                        <p className="truncate pt-0.5 text-xs font-medium text-emerald-accent">
                          {sessionMeta.combinedLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex items-end justify-between border-t border-hairline pt-2.5">
                      <div>
                        <span className="font-mono text-2xl font-bold leading-none tabular-nums text-emerald-accent">
                          {p.streakDay}d
                        </span>
                        <p className="mt-0.5 text-[10px] text-ink-muted">Streak</p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-sm font-bold tabular-nums text-ink">
                          {formatShortVolume(p.totalVolume, settings.weightUnit)}
                        </span>
                        <p className="text-[10px] text-ink-muted">Working volume</p>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main 2-Column Competitive Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Weekly Challenge + Rivalry Podium + Leaderboard / Milestones */}
        <div className="space-y-6 lg:col-span-7">
          {/* Weekly Crew Challenge Scoreboard */}
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-accent" />
                <h3 className="text-base font-semibold text-ink">Weekly Crew Challenge</h3>
              </div>
              <span className="font-mono text-[11px] text-ink-muted">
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
                  className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-2"
                >
                  <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
                  <p className="font-mono text-sm font-bold tabular-nums text-ink">
                    {stat.value}
                  </p>
                  {stat.sub && (
                    <p className="font-mono text-[10px] tabular-nums text-ink-muted">{stat.sub}</p>
                  )}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-emerald-cta transition-[width] duration-500"
                      style={{ width: `${stat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Clean Leaderboard / Milestones Switcher */}
          <div className="space-y-4">
            <div className="grid grid-cols-3 rounded-xl border border-hairline bg-surface p-1 sm:inline-flex">
              {(
                [
                  { id: 'leaderboard', label: 'Rivalry' },
                  { id: 'milestones', label: 'PRs & Hype' },
                  { id: 'cardio', label: 'Walk & Run' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeedTab(tab.id)}
                  className={`min-h-[38px] rounded-lg px-2 sm:px-3 text-[11px] sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    feedTab === tab.id
                      ? 'bg-surface-raised text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {feedTab === 'leaderboard' ? (
              <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Crown className="h-4 w-4 text-amber-accent" />
                    <h3 className="text-base font-semibold text-ink">Leaderboard</h3>
                  </div>

                  <div className="inline-flex rounded-xl border border-hairline bg-canvas p-1">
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
                          sortBy === tab.id ? 'bg-surface-raised text-ink' : 'text-ink-muted'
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
                            ? 'border-amber-accent/45 bg-amber-accent/[0.07]'
                            : 'border-hairline bg-canvas'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 font-mono text-[10px] font-bold text-ink-muted">
                          {idx === 0 && <Crown className="h-3 w-3 text-amber-accent" />}
                          <span>#{idx + 1}</span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-ink">
                          {m.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] font-bold tabular-nums text-emerald-accent">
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

                <div className="divide-y divide-hairline">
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
                          <span className="w-5 text-xs font-semibold tabular-nums text-ink-muted shrink-0">
                            {idx + 1}
                          </span>
                          <div className="relative flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-surface-raised text-sm font-semibold text-emerald-accent shrink-0">
                            {m.initial}
                            {crowns.length > 0 && (
                              <Crown className="absolute -right-1 -top-1 h-3.5 w-3.5 text-amber-accent fill-amber-accent" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold leading-snug text-ink truncate">
                              {m.name} {m.isCurrentUser ? '· You' : ''}
                            </p>
                            <p className="text-xs leading-snug text-ink-muted tabular-nums">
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
                                  ? 'border-hairline bg-canvas text-ink-muted cursor-default'
                                  : 'border-amber-accent/45 bg-amber-accent/10 text-amber-accent hover:bg-amber-accent/20'
                              }`}
                            >
                              <Megaphone className="h-3 w-3" />
                              <span>{nudged ? 'Nudged' : 'Nudge'}</span>
                            </button>
                          )}
                          <span className="font-mono text-sm font-semibold tabular-nums text-ink">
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
            ) : feedTab === 'cardio' ? (
              <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Footprints className="h-4 w-4 text-emerald-accent" />
                    <h3 className="text-base font-semibold text-ink">Walk &amp; Run Hub</h3>
                  </div>
                  {onOpenRunTracker && (
                    <button
                      type="button"
                      onClick={onOpenRunTracker}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-xs font-bold text-on-accent cursor-pointer"
                    >
                      <Footprints className="h-3.5 w-3.5" />
                      <span>Start Walk / Run</span>
                    </button>
                  )}
                </div>

                {cardioLeaderboard.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-hairline bg-canvas p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Distance &amp; Steps Leaderboard
                    </p>
                    <div className="divide-y divide-hairline">
                      {cardioLeaderboard.slice(0, 5).map((row, idx) => (
                        <div key={row.uid} className="flex items-center justify-between py-2 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-4 font-mono text-ink-muted tabular-nums">#{idx + 1}</span>
                            <span className="truncate font-semibold text-ink">{row.name}</span>
                            {row.approxSteps > 0 && (
                              <span className="text-[10px] text-ink-muted tabular-nums">
                                {row.approxSteps.toLocaleString()} steps
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-bold text-emerald-accent tabular-nums">
                            {formatDistanceKm(row.distanceMeters)} km
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cardioActivities.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    No crew walks or runs posted yet. Start a live outdoor session and flaunt your distance here!
                  </p>
                ) : (
                  <div className="divide-y divide-hairline">
                    {cardioActivities.slice(0, 15).map((act) => {
                      const fbCount = countReactions(act.id, 'fistbump');
                      const fireCount = countReactions(act.id, 'fire');
                      const didFb = hasReacted(act.id, 'fistbump');
                      const didFire = hasReacted(act.id, 'fire');
                      const canDelete = act.authorId === currentUid || crew?.ownerId === currentUid;
                      return (
                        <div key={act.id} className="space-y-2 py-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink">
                                {act.authorName} · {act.type === 'run' ? 'Run' : 'Walk'}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-accent">
                                {formatDistanceKm(act.distanceMeters)} km
                                {act.paceSecPerKm > 0 ? ` · ${formatPace(act.paceSecPerKm)}/km` : ''}
                                {' · '}
                                {formatDurationClock(act.durationSec)}
                              </p>
                              <p className="text-[11px] tabular-nums text-ink-muted">
                                {act.approxSteps > 0
                                  ? `${act.approxSteps.toLocaleString()} steps${act.caloriesBurned > 0 ? ` · ${act.caloriesBurned} kcal` : ''} · `
                                  : 'Route logged · '}
                                {act.dateKey}
                              </p>
                              {act.note && (
                                <p className="mt-1 text-xs italic text-ink-soft">&ldquo;{act.note}&rdquo;</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onReact(act.id, 'fistbump')}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium tabular-nums cursor-pointer ${
                                  didFb
                                    ? 'border-emerald-accent bg-emerald-accent/15 text-emerald-accent'
                                    : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                                }`}
                              >
                                <Hand className="h-3.5 w-3.5" />
                                <span>{fbCount}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onReact(act.id, 'fire')}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium tabular-nums cursor-pointer ${
                                  didFire
                                    ? 'border-amber-accent bg-amber-accent/15 text-amber-accent'
                                    : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                                }`}
                              >
                                <Flame className="h-3.5 w-3.5" />
                                <span>{fireCount}</span>
                              </button>
                              {canDelete && onDeleteCardioActivity && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteCardioActivity(act.id)}
                                  aria-label="Delete activity post"
                                  className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-ink">PRs &amp; Milestones</h3>
                  <span className="font-mono text-[11px] text-ink-muted">1-tap hype cheers</span>
                </div>
                {milestoneFeed.length === 0 ? (
                  <p className="mt-4 text-sm text-ink-muted">
                    No milestones yet. Hit a PR or finish a session to show up here.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-hairline">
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
                            <p className="text-sm font-semibold leading-snug text-ink">
                              {w.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-ink-muted tabular-nums">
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
                                  ? 'border-emerald-accent bg-emerald-accent/15 text-emerald-accent'
                                  : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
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
                                  ? 'border-amber-accent bg-amber-accent/15 text-amber-accent'
                                  : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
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
                                  ? 'border-violet-accent bg-violet-accent/15 text-violet-accent'
                                  : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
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
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-ink-muted">IronRank</p>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-xs font-bold tracking-wide ${TIER_ACCENT[ironRank.tier]}`}
                  >
                    {ironRank.tier}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-ink">
                    {ironRank.xp.toLocaleString('en-US')} XP
                  </span>
                </div>
              </div>

              <div className="text-right">
                <p className="text-[11px] text-ink-muted">Streak shields</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums text-emerald-accent">
                  <Shield className="h-4 w-4" />
                  <span>{ironRank.shieldsEarned}</span>
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-muted">
                <span>
                  {ironRank.nextTier
                    ? `${Math.max(0, ironRank.nextTierXp - ironRank.xp).toLocaleString('en-US')} XP to ${ironRank.nextTier}`
                    : 'Max tier reached'}
                </span>
                <span>{ironRank.cycleProgressDays}/6 to next shield</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                <div
                  className="h-full rounded-full bg-emerald-cta transition-[width] duration-500"
                  style={{ width: `${ironRank.progressPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* 6-Day Weekly Streak (Sundays auto-skipped) */}
          <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="text-xs text-ink-muted">6-day cycle</p>
                <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums text-emerald-accent">
                  {streakData.currentStreak}d
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-ink-muted">This month</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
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
                      ? 'border-hairline/60 bg-canvas/40 text-ink-muted/60'
                      : d.done
                        ? 'border-emerald-accent/50 bg-emerald-accent/12 text-emerald-accent'
                        : d.isToday
                          ? 'border-ink/40 bg-surface-raised text-ink'
                          : 'border-hairline bg-canvas text-ink-muted'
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
          <section className="relative overflow-hidden rounded-2xl border border-hairline bg-surface obsidian-card">
            <img
              src={posterTextureImg}
              alt="Minimalist obsidian gym barbell backdrop"
              className="absolute inset-0 h-full w-full object-cover opacity-22"
            />
            <div className="relative bg-gradient-to-b from-surface/86 via-surface/84 to-canvas/96 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold tracking-tight text-ink">Daily summary poster</h3>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    allDailyComplete ? 'text-emerald-accent' : 'text-ink-muted'
                  }`}
                >
                  {[todayLog.waterDone, todayLog.foodDone, todayLog.workoutDone].filter(Boolean).length}/3 done
                </span>
              </div>

              <div className="mt-3 divide-y divide-hairline">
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
                      actionLabel: 'Open Fuel',
                      onAction: () => (onJumpToFuel ? onJumpToFuel() : onOpenNutrition?.('water')),
                    },
                    {
                      key: 'foodDone',
                      label: 'Main meals logged',
                      checked: todayLog.foodDone,
                      hint: todayLog.foodDone
                        ? `${caloriesLogged.toLocaleString('en-US')} kcal · ${todayIntake.proteinG}g protein`
                        : `${formatMissing(missingMainMeals)} · snacks optional`,
                      actionLabel: 'Open Fuel',
                      onAction: () => (onJumpToFuel ? onJumpToFuel() : onOpenNutrition?.('food')),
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
                            item.checked ? 'text-ink font-semibold' : 'text-ink-body font-medium'
                          }`}
                        >
                          {item.label}
                        </p>
                        <p
                          className={`mt-0.5 text-xs tabular-nums ${
                            item.checked ? 'text-emerald-accent' : 'text-ink-muted'
                          }`}
                        >
                          {item.hint}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={item.onAction}
                          className="inline-flex min-h-[34px] items-center rounded-xl border border-hairline bg-canvas px-3 text-xs font-semibold text-emerald-accent hover:border-emerald-accent/50 hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          {item.actionLabel}
                        </button>
                        {item.checked && (
                          <span
                            aria-label={`${item.label} completed`}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-cta text-on-accent shadow-[0_0_12px_rgba(0,229,160,0.35)]"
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
                    ? 'bg-emerald-cta text-on-accent hover:bg-emerald-cta-hover shadow-[0_8px_24px_rgba(0,184,128,0.28)] dark:shadow-[0_8px_24px_rgba(0,229,160,0.22)] cursor-pointer'
                    : 'border border-hairline bg-canvas/80 text-ink-muted cursor-not-allowed'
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-5 pb-safe sm:pb-5 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-ink">Crew Alerts</h3>
                <p className="text-xs text-ink-muted">PR hits, posters unlocked, hype cheers &amp; nudges</p>
              </div>
              <button
                type="button"
                onClick={() => setAlertsOpen(false)}
                aria-label="Close crew alerts"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {crewAlerts.length === 0 ? (
              <p className="py-10 text-center text-xs text-ink-muted">
                Quiet locker room for now. PRs, completed posters, and nudges appear here live.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-hairline">
                {crewAlerts.map((alert) => (
                  <div key={alert.id} className="flex items-start gap-3 py-3">
                    <span
                      className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                        alert.kind === 'pr'
                          ? 'border-amber-accent/40 bg-amber-accent/10 text-amber-accent'
                          : alert.kind === 'poster'
                            ? 'border-emerald-accent/40 bg-emerald-accent/10 text-emerald-accent'
                            : alert.kind === 'nudge'
                              ? 'border-rose-accent/40 bg-rose-accent/10 text-rose-soft'
                              : 'border-violet-accent/40 bg-violet-accent/10 text-violet-accent'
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
                      <p className="text-sm font-semibold leading-snug text-ink">{alert.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-ink-muted">{alert.subtitle}</p>
                    </div>
                    <span className="font-mono text-[10px] text-ink-muted shrink-0">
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
