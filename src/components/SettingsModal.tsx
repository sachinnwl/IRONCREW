import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bug,
  Clock,
  Compass,
  Download,
  Droplets,
  Film,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Scale,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BugReportRecord, UserSettings } from '../types';
import { AdminBugInbox } from './AdminBugInbox';
import { computeBodyPlan } from '../lib/analytics';
import {
  playAuditReminderChime,
  playMealReminderChime,
  playRestCompleteChime,
  saveSoundPrefs,
  triggerHaptic,
} from '../lib/feedback';
import {
  APP_VERSION,
  CURRENT_RELEASE_NOTES,
  checkForApkUpdateDetailed,
  getNotificationPermissionStatus,
  isNativePlatform,
  requestNotificationPermission,
  sendTestStreakAlert,
  type RemoteVersionInfo,
} from '../lib/nativeBridge';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onSave: (next: UserSettings) => void;
  onUpdateSoundPrefs?: (patch: { restSoundVolume?: number; restSoundMuted?: boolean }) => void;
  userSignedIn: boolean;
  userEmail?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onResetSampleData: () => void;
  onExportBackup: (includePhotos: boolean) => Promise<void> | void;
  onImportBackup: (file: File) => Promise<void>;
  onReplayGuide?: () => void;
  onOpenBodyProfile?: () => void;
  onUpdateFound?: (info: RemoteVersionInfo) => void;
  onOpenBugReport?: () => void;
  onOpenPromoReel?: () => void;
  isAdmin?: boolean;
  bugReports?: BugReportRecord[];
  bugReportsLoading?: boolean;
  onRefreshBugReports?: () => Promise<void> | void;
  onBugReportsUpdated?: (next: BugReportRecord[]) => void;
  missingAlertLabels?: string[];
  onNotify?: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

export const SettingsModal: React.FC<Props> = ({
  open,
  onClose,
  settings,
  onSave,
  onUpdateSoundPrefs,
  userSignedIn,
  userEmail,
  onSignIn,
  onSignOut,
  onResetSampleData,
  onExportBackup,
  onImportBackup,
  onReplayGuide,
  onOpenBodyProfile,
  onUpdateFound,
  onOpenBugReport,
  onOpenPromoReel,
  isAdmin = false,
  bugReports = [],
  bugReportsLoading = false,
  onRefreshBugReports,
  onBugReportsUpdated,
  missingAlertLabels,
  onNotify,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [includePhotos, setIncludePhotos] = useState(false);
  const [notifPerm, setNotifPerm] = useState<'granted' | 'denied' | 'prompt' | 'web'>('web');
  const [testingAlert, setTestingAlert] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateFeedback, setUpdateFeedback] = useState<string | null>(null);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showCreatorNote, setShowCreatorNote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const native = isNativePlatform();

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(settings);
      setShowCreatorNote(false);
      getNotificationPermissionStatus().then(setNotifPerm).catch(() => {});
    }
    wasOpenRef.current = open;
  }, [open, settings]);

  if (!open) return null;

  const setPreset = (windowType: 'morning' | 'evening') => {
    setDraft((prev) => ({
      ...prev,
      trainingWindow: windowType,
      windowStart: windowType === 'morning' ? '06:00' : '17:30',
      windowEnd: windowType === 'morning' ? '09:30' : '21:30',
    }));
  };

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    setNotifPerm(granted ? 'granted' : 'denied');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = draft.displayName.trim() || 'Lifter';
    onSave({
      ...draft,
      displayName: cleanedName,
      avatarInitial: cleanedName.slice(0, 1).toUpperCase(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-ink">Preferences</h2>
            <p className="text-[11px] font-mono text-ink-muted">
              IronCrew v{APP_VERSION}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
            aria-label="Close preferences"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-6">
          {/* Profile */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-ink-muted" htmlFor="display-name">
              Display name
            </label>
            <input
              id="display-name"
              type="text"
              maxLength={48}
              value={draft.displayName}
              onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
              placeholder="Your name on the crew leaderboard"
            />
          </div>

          {/* Appearance (Dual-Theme Glass) */}
          <div className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              {draft.theme === 'light' ? (
                <Sun className="h-4 w-4 text-amber-accent" />
              ) : (
                <Moon className="h-4 w-4 text-emerald-accent" />
              )}
              <span>Appearance</span>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              Switch between smoked Obsidian Dark for AMOLED screens and frosted Porcelain Light for bright gyms or LCD displays.
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-1 border border-hairline">
              {([
                { id: 'dark', label: 'Obsidian Dark', Icon: Moon },
                { id: 'light', label: 'Porcelain Light', Icon: Sun },
              ] as const).map(({ id, label, Icon }) => {
                const active = (draft.theme ?? 'dark') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      const next = { ...draft, theme: id };
                      setDraft(next);
                      onSave(next);
                    }}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-surface-raised text-emerald-accent shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hardware-Aware Training Window */}
          <div className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Clock className="h-4 w-4 text-emerald-accent" />
              <span>Training window</span>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              Live rest timers appear automatically inside this window. Workouts logged outside it bypass timer popups for fast backfilling.
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-1 border border-hairline">
              <button
                type="button"
                onClick={() => setPreset('morning')}
                className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  draft.trainingWindow === 'morning'
                    ? 'bg-surface-raised text-emerald-accent'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Morning
              </button>
              <button
                type="button"
                onClick={() => setPreset('evening')}
                className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  draft.trainingWindow === 'evening'
                    ? 'bg-surface-raised text-emerald-accent'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Evening
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="win-start">
                  Starts
                </label>
                <input
                  id="win-start"
                  type="time"
                  value={draft.windowStart}
                  onChange={(e) => setDraft({ ...draft, windowStart: e.target.value })}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="win-end">
                  Ends
                </label>
                <input
                  id="win-end"
                  type="time"
                  value={draft.windowEnd}
                  onChange={(e) => setDraft({ ...draft, windowEnd: e.target.value })}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink"
                />
              </div>
            </div>
          </div>

          {/* Rest timer & units */}
          <div className="space-y-4 pt-4 border-t border-hairline">
            <div>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Default rest timer</span>
                <span className="font-mono tabular-nums text-ink">{draft.restSeconds}s</span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {[60, 90, 120, 180].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDraft({ ...draft, restSeconds: sec })}
                    className={`min-h-[42px] rounded-xl font-mono text-xs font-medium tabular-nums border transition-colors cursor-pointer ${
                      draft.restSeconds === sec
                        ? 'border-emerald-accent bg-emerald-accent/10 text-emerald-accent'
                        : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="mb-1 block text-xs text-ink-muted">Lift unit</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                  {(['kg', 'lb'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setDraft({ ...draft, weightUnit: u })}
                      className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                        draft.weightUnit === u ? 'bg-surface-raised text-ink' : 'text-ink-muted'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1 block text-xs text-ink-muted">Body unit</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                  {(['cm', 'in'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setDraft({ ...draft, bodyUnit: u })}
                      className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                        draft.bodyUnit === u ? 'bg-surface-raised text-ink' : 'text-ink-muted'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Daily targets & rest audio */}
          <div className="space-y-4 pt-4 border-t border-hairline">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Droplets className="h-4 w-4 text-emerald-accent" />
                <span>Daily targets &amp; rest chime</span>
              </div>
              {onOpenBodyProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBodyProfile();
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-3 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer"
                >
                  <Scale className="h-3.5 w-3.5" />
                  <span>
                    {draft.heightCm && draft.weightKg
                      ? (() => {
                          const p = computeBodyPlan({
                            heightCm: draft.heightCm,
                            weightKg: draft.weightKg,
                            age: draft.age,
                            sex: draft.sex,
                            activityLevel: draft.activityLevel,
                            fitnessGoal: draft.fitnessGoal,
                            buildTarget: draft.buildTarget,
                          });
                          return p ? `BMI ${p.bmi.toFixed(1)} · Recalculate` : 'BMI calculator';
                        })()
                      : 'Calculate BMI & targets'}
                  </span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="water-goal">
                  Water (L)
                </label>
                <input
                  id="water-goal"
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.25}
                  value={Number(((draft.waterTargetMl ?? 3500) / 1000).toFixed(2))}
                  onChange={(e) => {
                    const liters = Math.max(0.5, Math.min(10, Number(e.target.value) || 3.5));
                    setDraft({ ...draft, waterTargetMl: Math.round(liters * 1000) });
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="protein-goal">
                  Protein (g)
                </label>
                <input
                  id="protein-goal"
                  type="number"
                  min={30}
                  max={400}
                  step={5}
                  value={draft.proteinTargetG ?? 150}
                  onChange={(e) => {
                    const grams = Math.max(30, Math.min(400, Math.round(Number(e.target.value) || 150)));
                    setDraft({ ...draft, proteinTargetG: grams });
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="step-goal">
                  Steps goal
                </label>
                <input
                  id="step-goal"
                  type="number"
                  min={1000}
                  max={50000}
                  step={500}
                  value={draft.stepTarget ?? 10000}
                  onChange={(e) => {
                    const steps = Math.max(1000, Math.min(50000, Math.round(Number(e.target.value) || 10000)));
                    setDraft({ ...draft, stepTarget: steps });
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="cal-goal">
                  Calories
                </label>
                <input
                  id="cal-goal"
                  type="number"
                  min={1000}
                  max={6000}
                  step={50}
                  value={draft.calorieTarget ?? 2200}
                  onChange={(e) => {
                    const kcal = Math.max(1000, Math.min(6000, Math.round(Number(e.target.value) || 2200)));
                    setDraft({ ...draft, calorieTarget: kcal });
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="carb-goal">
                  Carbs (g)
                </label>
                <input
                  id="carb-goal"
                  type="number"
                  min={30}
                  max={800}
                  step={5}
                  value={draft.carbsTargetG ?? 240}
                  onChange={(e) => {
                    const g = Math.max(30, Math.min(800, Math.round(Number(e.target.value) || 240)));
                    setDraft({ ...draft, carbsTargetG: g });
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-muted" htmlFor="fat-goal">
                  Fat (g)
                </label>
                <input
                  id="fat-goal"
                  type="number"
                  min={20}
                  max={250}
                  step={5}
                  value={draft.fatTargetG ?? 70}
                  onChange={(e) => {
                    const g = Math.max(20, Math.min(250, Math.round(Number(e.target.value) || 70)));
                    setDraft({ ...draft, fatTargetG: g });
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setDraft({ ...draft, smartRestEnabled: draft.smartRestEnabled === false ? true : false })
              }
              className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 text-left hover:bg-surface-raised cursor-pointer"
            >
              <span className="text-sm text-ink">
                Smart rest by lift type (150s / 105s / 60s)
              </span>
              <span
                className={`font-mono text-xs font-medium ${
                  draft.smartRestEnabled === false ? 'text-ink-muted' : 'text-emerald-accent'
                }`}
              >
                {draft.smartRestEnabled === false ? 'Fixed' : 'Smart'}
              </span>
            </button>

            <div className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-3">
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !draft.restSoundMuted;
                  const vol = draft.restSoundVolume ?? 0.85;
                  setDraft({ ...draft, restSoundMuted: nextMuted });
                  saveSoundPrefs(vol, nextMuted);
                  onUpdateSoundPrefs?.({ restSoundMuted: nextMuted, restSoundVolume: vol });
                }}
                className="flex min-h-[36px] w-full items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-sm text-ink">
                  {draft.restSoundMuted ? (
                    <VolumeX className="h-4 w-4 text-ink-muted" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-emerald-accent" />
                  )}
                  <span>In-app alert chime &amp; volume</span>
                </span>
                <span className={`font-mono text-xs font-medium ${draft.restSoundMuted ? 'text-ink-muted' : 'text-emerald-accent'}`}>
                  {draft.restSoundMuted ? 'Muted' : `${Math.round((draft.restSoundVolume ?? 0.85) * 100)}%`}
                </span>
              </button>

              {!draft.restSoundMuted && (
                <div className="space-y-2 border-t border-hairline pt-2.5">
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      aria-label="Notification chime volume"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={draft.restSoundVolume ?? 0.85}
                      onChange={(e) => {
                        const nextVol = Number(e.target.value);
                        setDraft({ ...draft, restSoundVolume: nextVol });
                        saveSoundPrefs(nextVol, Boolean(draft.restSoundMuted));
                        onUpdateSoundPrefs?.({ restSoundVolume: nextVol });
                      }}
                      className="h-2 flex-1 accent-[#00E5A0] cursor-pointer"
                    />
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-muted w-9 text-right">
                      {Math.round((draft.restSoundVolume ?? 0.85) * 100)}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        playRestCompleteChime(false, draft.restSoundVolume ?? 0.85);
                        triggerHaptic([120, 50, 120]);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-emerald-accent hover:border-emerald-accent/50 whitespace-nowrap cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Test rest</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playMealReminderChime(false, draft.restSoundVolume ?? 0.85);
                        triggerHaptic([80, 40, 80]);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-soft hover:border-emerald-accent/50 hover:text-emerald-accent whitespace-nowrap cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Test meal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playAuditReminderChime(false, draft.restSoundVolume ?? 0.85);
                        triggerHaptic([160, 60, 160, 60, 220]);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-amber-accent hover:border-amber-accent/50 whitespace-nowrap cursor-pointer"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      <span>Test audit</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Saved automatically on change. Android background alerts use your phone&apos;s Notification volume with built-in loud chimes.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Native Android Alerts */}
          <div className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Bell className="h-4 w-4 text-emerald-accent" />
                <span>Android alerts</span>
              </div>
              {native && notifPerm !== 'granted' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="min-h-[34px] rounded-lg bg-emerald-accent/15 border border-emerald-accent/40 px-3 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/25 cursor-pointer"
                >
                  Enable
                </button>
              )}
              {native && notifPerm === 'granted' && (
                <span className="font-mono text-[11px] text-emerald-accent">Allowed</span>
              )}
              {!native && (
                <span className="font-mono text-[11px] text-ink-muted">APK only</span>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  setDraft({ ...draft, restAlertEnabled: draft.restAlertEnabled === false ? true : false })
                }
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 text-left hover:bg-surface-raised cursor-pointer"
              >
                <span className="text-sm text-ink">Background rest-timer alert</span>
                <span
                  className={`font-mono text-xs font-medium ${
                    draft.restAlertEnabled === false ? 'text-ink-muted' : 'text-emerald-accent'
                  }`}
                >
                  {draft.restAlertEnabled === false ? 'Off' : 'On'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    mealWindowAlertsEnabled: draft.mealWindowAlertsEnabled === false ? true : false,
                  })
                }
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-left hover:bg-surface-raised cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="block text-sm text-ink">Meal window reminders</span>
                  <span className="block text-[11px] text-ink-muted">
                    Alerts once if you forget to log a meal · auto-clears when logged
                  </span>
                </div>
                <span
                  className={`font-mono text-xs font-medium shrink-0 ${
                    draft.mealWindowAlertsEnabled === false ? 'text-ink-muted' : 'text-emerald-accent'
                  }`}
                >
                  {draft.mealWindowAlertsEnabled === false ? 'Off' : 'On'}
                </span>
              </button>

              {draft.mealWindowAlertsEnabled !== false && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      snackAlertEnabled: !draft.snackAlertEnabled,
                    })
                  }
                  className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/70 px-3.5 text-left hover:bg-surface-raised cursor-pointer"
                >
                  <span className="text-xs text-ink-muted">Include gentle snacks reminder</span>
                  <span
                    className={`font-mono text-xs font-medium ${
                      draft.snackAlertEnabled ? 'text-emerald-accent' : 'text-ink-muted'
                    }`}
                  >
                    {draft.snackAlertEnabled ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    gymRadarEnabled: !draft.gymRadarEnabled,
                  })
                }
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-left hover:bg-surface-raised cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="block text-sm text-ink">Gym Check-In Radar</span>
                  <span className="block text-[11px] text-ink-muted">
                    Opt-in status when you open the app near your crew&apos;s gym pin
                  </span>
                </div>
                <span
                  className={`font-mono text-xs font-medium shrink-0 ${
                    draft.gymRadarEnabled ? 'text-emerald-accent' : 'text-ink-muted'
                  }`}
                >
                  {draft.gymRadarEnabled ? 'On' : 'Off'}
                </span>
              </button>

              <div className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-3">
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, auditAlertEnabled: draft.auditAlertEnabled === false ? true : false })
                  }
                  className="flex min-h-[36px] w-full items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block text-sm font-medium text-ink">Evening streak audit</span>
                    <span className="block text-[11px] text-ink-muted">
                      Loud heads-up alert · auto-offs once done · +1 hr retry · skips Sunday
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-medium shrink-0 ${
                      draft.auditAlertEnabled === false ? 'text-ink-muted' : 'text-emerald-accent'
                    }`}
                  >
                    {draft.auditAlertEnabled === false
                      ? 'Off'
                      : `${draft.auditHour}:00 + ${Math.min(23, draft.auditHour + 1)}:00`}
                  </span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-hairline pt-2.5">
                  <div className="flex items-center gap-2">
                    <label htmlFor="audit-hour-select" className="text-xs text-ink-muted">
                      Hour
                    </label>
                    <select
                      id="audit-hour-select"
                      value={Math.min(22, Math.max(12, draft.auditHour))}
                      onChange={(e) => setDraft({ ...draft, auditHour: Number(e.target.value) })}
                      className="min-h-[34px] rounded-lg border border-hairline bg-surface px-2.5 font-mono text-xs text-ink focus:border-emerald-accent focus:outline-none"
                    >
                      {[17, 18, 19, 20, 21, 22].map((hr) => (
                        <option key={hr} value={hr}>
                          {hr}:00
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={testingAlert}
                    onClick={async () => {
                      setTestingAlert(true);
                      try {
                        playAuditReminderChime(Boolean(draft.restSoundMuted), draft.restSoundVolume ?? 0.85);
                        triggerHaptic([150, 60, 150, 60, 220]);
                        const result = await sendTestStreakAlert(missingAlertLabels);
                        if (result === 'scheduled') {
                          setNotifPerm('granted');
                          onNotify?.('Loud test alert fires in 2 seconds', 'success');
                        } else if (result === 'denied') {
                          setNotifPerm('denied');
                          onNotify?.('Enable Android notifications permission first', 'warn');
                        } else {
                          onNotify?.('Played sound preview — native OS alert runs in the Android APK', 'info');
                        }
                      } finally {
                        setTestingAlert(false);
                      }
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-emerald-accent hover:border-emerald-accent/50 disabled:opacity-50 cursor-pointer"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span>{testingAlert ? 'Sending...' : 'Send test alert'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Local JSON backup & restore (v3) */}
          <div className="space-y-3 pt-4 border-t border-hairline">
            <div>
              <p className="text-sm font-semibold text-ink">Local JSON backup (v3)</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Saves full multi-year workout history, routines, daily logs, biometrics, meals, custom libraries, and supplements strictly on-device.
              </p>
            </div>

            <label className="flex min-h-[42px] items-center gap-2.5 rounded-xl border border-hairline bg-canvas px-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includePhotos}
                onChange={(e) => setIncludePhotos(e.target.checked)}
                className="h-4 w-4 accent-[#00E5A0] rounded"
              />
              <span className="text-xs text-ink">
                Include progress photos in backup <span className="text-ink-muted">(stays local for phone switches)</span>
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    await onExportBackup(includePhotos);
                  } finally {
                    setExporting(false);
                  }
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4 text-emerald-accent" />
                <span>{exporting ? 'Exporting...' : 'Export JSON'}</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-4 w-4 text-emerald-accent" />
                <span>{importing ? 'Restoring...' : 'Import JSON'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setImporting(true);
                  try {
                    await onImportBackup(file);
                    onClose();
                  } finally {
                    setImporting(false);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>

          {/* Account & Install */}
          <div className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">Cloud sync account</p>
                <p className="text-xs leading-snug text-ink-muted break-words">
                  {userSignedIn ? userEmail || 'Signed in with Google' : 'Local preview · Sign in to sync with your 5-member crew'}
                </p>
              </div>
              {userSignedIn ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-hairline px-3.5 text-xs font-medium text-ink hover:bg-surface-raised whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-accent/50 bg-emerald-accent/10 px-3.5 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </button>
              )}
            </div>
            {/* App Updates & Changelog */}
            <div className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">App updates</p>
                  <p className="text-xs font-mono text-ink-muted">
                    Installed: v{APP_VERSION} {updateFeedback ? `· ${updateFeedback}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={async () => {
                    setCheckingUpdate(true);
                    setUpdateFeedback(null);
                    try {
                      const res = await checkForApkUpdateDetailed();
                      if (res.status === 'update') {
                        setUpdateFeedback(`v${res.update.version} ready`);
                        onUpdateFound?.(res.update);
                      } else if (res.status === 'up-to-date') {
                        setUpdateFeedback('Up to date');
                      } else if (res.status === 'offline') {
                        setUpdateFeedback('Offline');
                      } else if (res.status === 'unconfigured') {
                        setUpdateFeedback('Update feed not published yet');
                      } else {
                        setUpdateFeedback('Check failed');
                      }
                    } finally {
                      setCheckingUpdate(false);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-emerald-accent hover:border-emerald-accent/50 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>{checkingUpdate ? 'Checking...' : 'Check now'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowChangelog((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-accent" />
                <span>{showChangelog ? 'Hide changelog' : `What's new in v${APP_VERSION}`}</span>
              </button>
              {showChangelog && (
                <ul className="space-y-1 border-t border-hairline pt-2.5 text-xs leading-snug text-ink-soft">
                  {CURRENT_RELEASE_NOTES.map((note, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-cta" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Share Promo Reel & Bug Reporting */}
            {(onOpenPromoReel || onOpenBugReport) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {onOpenPromoReel && (
                  <button
                    type="button"
                    onClick={onOpenPromoReel}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-accent/40 bg-emerald-accent/10 px-3 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/15 cursor-pointer"
                  >
                    <Film className="h-4 w-4 shrink-0" />
                    <span>2027 Promo Reel (9:16)</span>
                  </button>
                )}
                {onOpenBugReport && (
                  <button
                    type="button"
                    onClick={onOpenBugReport}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-emerald-accent/40 hover:bg-surface-raised cursor-pointer"
                  >
                    <Bug className="h-4 w-4 shrink-0 text-emerald-accent" />
                    <span>Report a Bug</span>
                  </button>
                )}
              </div>
            )}

            {isAdmin && onRefreshBugReports && onBugReportsUpdated && (
              <AdminBugInbox
                reports={bugReports}
                loading={bugReportsLoading}
                onRefresh={onRefreshBugReports}
                onUpdated={onBugReportsUpdated}
                onNotify={onNotify}
              />
            )}

            {onReplayGuide && (
              <button
                type="button"
                onClick={onReplayGuide}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-emerald-accent/40 hover:bg-surface-raised cursor-pointer"
              >
                <Compass className="h-4 w-4 text-emerald-accent" />
                <span>Replay interactive welcome guide</span>
              </button>
            )}
            {!native && <PWAInstallButton />}
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-4 border-t border-hairline">
            <button
              type="button"
              onClick={() => {
                onResetSampleData();
                onClose();
              }}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Load sample demo logs</span>
            </button>
            <button
              type="submit"
              className="min-h-[44px] w-full sm:w-auto rounded-xl bg-emerald-cta px-6 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
            >
              Save preferences
            </button>
          </div>

          <div className="pt-3 border-t border-hairline/60 text-center space-y-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                setShowCreatorNote((v) => !v);
              }}
              className="text-[11px] font-mono tracking-wide text-ink-subtle hover:text-ink-soft transition-colors cursor-pointer"
            >
              IronCrew v{APP_VERSION} · Crafted by <span className="text-ink-soft">Sachin Nawale</span>
            </button>
            {showCreatorNote && (
              <p className="text-[11px] text-emerald-accent/90">
                Built for the crew. Show up daily, lift heavy. Happy New Year.
              </p>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
