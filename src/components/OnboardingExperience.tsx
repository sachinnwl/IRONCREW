import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Camera,
  Check,
  Cloud,
  Droplets,
  Dumbbell,
  HeartPulse,
  Lock,
  LogIn,
  Minus,
  Plus,
  Timer,
  Users,
  Utensils,
} from 'lucide-react';
import type { AppTab, UserSettings } from '../types';
import { triggerHaptic } from '../lib/feedback';
import heroPlatesImg from '../assets/images/ironcrew_hero_plates_1798554705232.jpg';
import posterTextureImg from '../assets/images/ironcrew_poster_texture_1798554706057.jpg';
import mockupTrainImg from '../assets/images/mockup_train_screen_1798557362786.jpg';
import mockupCrewImg from '../assets/images/mockup_crew_screen_1798557361172.jpg';
import mockupRecoveryImg from '../assets/images/storyboard_recovery_recap_1798589473138.jpg';
import mockupPlateCalcImg from '../assets/images/mockup_plate_calc_1798557363350.jpg';
import mockupTransformImg from '../assets/images/mockup_transform_screen_1798557366085.jpg';

interface Props {
  open: boolean;
  settings: UserSettings;
  userSignedIn: boolean;
  userEmail?: string | null;
  signingIn?: boolean;
  signInNote?: string | null;
  onSignIn: () => Promise<void> | void;
  onComplete: (patch: Partial<UserSettings>) => void;
  onSkip: () => void;
}

const TOTAL_STEPS = 6;

const TAB_PREVIEWS: {
  id: AppTab;
  label: string;
  headline: string;
  summary: string;
  image: string;
  icon: typeof Dumbbell;
}[] = [
  {
    id: 'train',
    label: 'Train',
    headline: 'Log every set without friction',
    summary: 'Warm-up ramps, smart rest timers, barbell plate calculator, supersets, and 246+ offline exercises.',
    image: mockupTrainImg,
    icon: Dumbbell,
  },
  {
    id: 'crew',
    label: 'Crew',
    headline: 'Train with your 5-member crew',
    summary: 'Invite friends by code, track streaks and PR leaderboards, and celebrate milestones together.',
    image: mockupCrewImg,
    icon: Users,
  },
  {
    id: 'audit',
    label: 'Recovery',
    headline: 'Private wearable biometrics',
    summary: 'Read-only Health Connect sync for sleep, HRV, resting HR, steps, and daily readiness — strictly on-device.',
    image: mockupRecoveryImg,
    icon: HeartPulse,
  },
  {
    id: 'progress',
    label: 'Progress',
    headline: 'Strength trends & plate math',
    summary: 'Estimated 1RM curves, tonnage history, workout log review, and instant plate loading charts.',
    image: mockupPlateCalcImg,
    icon: BarChart3,
  },
  {
    id: 'transform',
    label: 'Transform',
    headline: 'On-device physique vault',
    summary: 'Side-by-side progress photo comparisons stored solely in your phone vault — never uploaded.',
    image: mockupTransformImg,
    icon: Camera,
  },
];

const RECOVERY_PRESETS = [
  {
    score: 92,
    label: 'Peak',
    hrv: 78,
    sleep: '8h 12m',
    rhr: 51,
    guidance: 'Green light to push progressive overload and heavy top sets today.',
    stroke: '#00E5A0',
  },
  {
    score: 72,
    label: 'Steady',
    hrv: 61,
    sleep: '7h 04m',
    rhr: 56,
    guidance: 'Hit your planned working volume cleanly and stay disciplined on rest.',
    stroke: '#E5C07B',
  },
  {
    score: 48,
    label: 'Recover',
    hrv: 44,
    sleep: '5h 38m',
    rhr: 63,
    guidance: 'Scale back intensity, prioritize hydration, and aim for early sleep.',
    stroke: '#F59E0B',
  },
] as const;

export const OnboardingExperience: React.FC<Props> = ({
  open,
  settings,
  userSignedIn,
  userEmail,
  signingIn,
  signInNote,
  onSignIn,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState(0);

  // Step 2: Interactive Bench Press set demo
  const [demoWeight, setDemoWeight] = useState(settings.weightUnit === 'lb' ? 135 : 60);
  const [demoReps, setDemoReps] = useState(8);
  const [demoLogged, setDemoLogged] = useState(false);
  const [demoTimer, setDemoTimer] = useState<number | null>(null);

  // Step 3: Interactive Recovery preset
  const [recoveryIdx, setRecoveryIdx] = useState(0);

  // Step 4: Interactive 3-part daily cycle
  const [demoCycle, setDemoCycle] = useState({ water: false, food: false, workout: false });

  // Step 5: Interactive 5-tab map
  const [previewTab, setPreviewTab] = useState<AppTab>('train');

  // Step 6: Profile & preferences
  const [draftName, setDraftName] = useState(settings.displayName === 'Lifter' ? '' : settings.displayName);
  const [draftUnit, setDraftUnit] = useState<'kg' | 'lb'>(settings.weightUnit);
  const [draftWindow, setDraftWindow] = useState<'morning' | 'evening'>(settings.trainingWindow);

  useEffect(() => {
    if (open) {
      setStep(0);
      setDemoLogged(false);
      setDemoTimer(null);
      setDemoCycle({ water: false, food: false, workout: false });
      setPreviewTab('train');
      setDraftUnit(settings.weightUnit);
      setDraftWindow(settings.trainingWindow);
      setDraftName(settings.displayName === 'Lifter' ? '' : settings.displayName);
    }
  }, [open, settings.displayName, settings.trainingWindow, settings.weightUnit]);

  // Live countdown ticker for the interactive Step 2 rest timer
  useEffect(() => {
    if (demoTimer === null || demoTimer <= 0) return;
    const id = window.setInterval(() => {
      setDemoTimer((prev) => (prev === null || prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [demoTimer]);

  if (!open) return null;

  const weightStep = draftUnit === 'lb' ? 5 : 2.5;
  const activeRecovery = RECOVERY_PRESETS[recoveryIdx];
  const cycleCount = (demoCycle.water ? 1 : 0) + (demoCycle.food ? 1 : 0) + (demoCycle.workout ? 1 : 0);
  const activeTabPreview = TAB_PREVIEWS.find((t) => t.id === previewTab) ?? TAB_PREVIEWS[0];

  const handleToggleDemoLog = () => {
    const next = !demoLogged;
    setDemoLogged(next);
    triggerHaptic(next ? 25 : 10);
    setDemoTimer(next ? 150 : null);
  };

  const handleToggleCycle = (key: 'water' | 'food' | 'workout') => {
    triggerHaptic(12);
    setDemoCycle((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleFinish = () => {
    const cleaned = draftName.trim();
    const patch: Partial<UserSettings> = {
      weightUnit: draftUnit,
      trainingWindow: draftWindow,
      windowStart: draftWindow === 'morning' ? '06:00' : '17:30',
      windowEnd: draftWindow === 'morning' ? '09:30' : '21:30',
    };
    if (cleaned) {
      patch.displayName = cleaned.slice(0, 48);
      patch.avatarInitial = cleaned.slice(0, 1).toUpperCase();
    }
    onComplete(patch);
  };

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // Recovery SVG circle math
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - activeRecovery.score / 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to IronCrew"
      className="fixed inset-0 z-50 flex flex-col bg-[#0A0A0F] text-[#F4F4F6] overflow-hidden"
    >
      {/* Subtle Top Bar */}
      <header className="relative z-20 flex items-center justify-between px-5 sm:px-8 pt-safe h-16 shrink-0">
        <span className="text-base font-bold tracking-tight text-[#F4F4F6]">IronCrew</span>
        <div className="flex items-center gap-4">
          <span className="text-xs font-mono tabular-nums text-[#8E8EA0]">
            {step + 1} / {TOTAL_STEPS}
          </span>
          {step < TOTAL_STEPS - 1 && (
            <button
              type="button"
              onClick={onSkip}
              className="min-h-[40px] px-2 text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] transition-colors cursor-pointer"
            >
              Skip
            </button>
          )}
        </div>
      </header>

      {/* Main Scrollable Content Stage */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 pb-6 flex flex-col">
        <div className="mx-auto w-full max-w-xl my-auto py-2 animate-sheet-in" key={step}>
          {/* STEP 0: Flagship Hero Welcome */}
          {step === 0 && (
            <div className="space-y-6">
              <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden rounded-3xl border border-[#232332] bg-[#14141C]">
                <img
                  src={heroPlatesImg}
                  alt="IronCrew calibrated barbell plates in dark gym light"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0F] via-[#0A0A0F]/45 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 space-y-2">
                  <p className="text-xs font-medium tracking-wide text-[#00E5A0]">
                    Train · Recover · Crew
                  </p>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-[1.08] text-[#F4F4F6]">
                    Built for serious sessions.
                  </h1>
                </div>
              </div>

              <div className="space-y-4">
                <p className="text-[15px] leading-relaxed text-[#C4C4D2]">
                  Log workouts offline with smart rest timers, keep wearable vitals and physique photos strictly on your phone, and stay accountable with your 5-member crew.
                </p>

                <div className="flex items-center gap-3 text-xs text-[#8E8EA0] pt-1">
                  <span>Offline-first vault</span>
                  <span aria-hidden="true">·</span>
                  <span>Zero ads</span>
                  <span aria-hidden="true">·</span>
                  <span>100% private</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#00E5A0] px-6 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>Start interactive guide</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onSkip}
                  className="inline-flex min-h-[50px] items-center justify-center rounded-2xl border border-[#232332] bg-[#14141C] px-6 text-sm font-medium text-[#F4F4F6] hover:bg-[#1B1B26] transition-colors cursor-pointer"
                >
                  Skip to app
                </button>
              </div>
            </div>
          )}

          {/* STEP 1: Interactive Set Logger */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#00E5A0]">Try it yourself</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
                  One tap logs a set and starts rest.
                </h2>
                <p className="text-sm leading-relaxed text-[#8E8EA0]">
                  Adjust the weight or reps below, then tap the checkmark to trigger a real compound smart rest timer.
                </p>
              </div>

              <div className="rounded-3xl border border-[#232332] bg-[#14141C] obsidian-card p-5 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#F4F4F6]">Barbell Bench Press</h3>
                    <p className="text-xs text-[#8E8EA0]">Chest · Compound · Smart rest 2:30</p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#8E8EA0]">
                    Vol {(demoWeight * demoReps).toLocaleString()} {draftUnit}
                  </span>
                </div>

                {/* Working set row */}
                <div
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                    demoLogged
                      ? 'border-[#00E5A0]/50 bg-[#00E5A0]/10'
                      : 'border-[#232332] bg-[#0A0A0F]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDemoWeight((w) => Math.max(5, Math.round((w - weightStep) * 10) / 10))}
                      aria-label="Decrease weight"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B1B26] text-[#F4F4F6] hover:bg-[#252536] cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <div className="min-w-[64px] text-center">
                      <p className="font-mono text-base font-semibold tabular-nums text-[#F4F4F6]">{demoWeight}</p>
                      <p className="text-[11px] text-[#8E8EA0]">{draftUnit}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDemoWeight((w) => Math.round((w + weightStep) * 10) / 10)}
                      aria-label="Increase weight"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B1B26] text-[#F4F4F6] hover:bg-[#252536] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDemoReps((r) => Math.max(1, r - 1))}
                      aria-label="Decrease reps"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-[40px] text-center">
                      <p className="font-mono text-base font-semibold tabular-nums text-[#F4F4F6]">{demoReps}</p>
                      <p className="text-[11px] text-[#8E8EA0]">reps</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDemoReps((r) => r + 1)}
                      aria-label="Increase reps"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleDemoLog}
                    aria-label="Log sample set"
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                      demoLogged
                        ? 'border-[#00E5A0] bg-[#00E5A0] text-[#0A0A0F]'
                        : 'border-[#333349] bg-[#1B1B26] text-[#8E8EA0] hover:border-[#00E5A0]/60 hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Check className="h-5 w-5" strokeWidth={2.6} />
                  </button>
                </div>

                {/* Live Rest Timer Feedback */}
                {demoTimer !== null ? (
                  <div className="flex items-center justify-between rounded-2xl border border-[#00E5A0]/35 bg-[#00E5A0]/10 px-4 py-3 animate-sheet-in">
                    <div className="flex items-center gap-2.5 text-[#00E5A0]">
                      <Timer className="h-4 w-4" />
                      <span className="text-sm font-medium">Smart rest running</span>
                    </div>
                    <span className="font-mono text-lg font-bold tabular-nums text-[#F4F4F6]">
                      {formatClock(demoTimer)}
                    </span>
                  </div>
                ) : (
                  <p className="text-center text-xs text-[#8E8EA0]">
                    Tap the checkmark to see the smart rest countdown appear.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Interactive Recovery & Privacy Vault */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#00E5A0]">Recovery &amp; privacy</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
                  Know when to push or pull back.
                </h2>
                <p className="text-sm leading-relaxed text-[#8E8EA0]">
                  Switch readiness states to preview how IronCrew adapts to your wearable data.
                </p>
              </div>

              <div className="rounded-3xl border border-[#232332] bg-[#14141C] obsidian-card p-6 space-y-6">
                <div className="flex items-center gap-2 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
                  {RECOVERY_PRESETS.map((p, idx) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        setRecoveryIdx(idx);
                      }}
                      className={`min-h-[40px] flex-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        idx === recoveryIdx
                          ? 'bg-[#1B1B26] text-[#F4F4F6]'
                          : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-6">
                  <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
                    <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
                      <circle cx="60" cy="60" r={radius} stroke="#232332" strokeWidth="9" fill="none" />
                      <circle
                        cx="60"
                        cy="60"
                        r={radius}
                        stroke={activeRecovery.stroke}
                        strokeWidth="9"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeOffset}
                        style={{ transition: 'stroke-dashoffset 260ms cubic-bezier(0.16, 1, 0.3, 1), stroke 220ms ease' }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
                        {activeRecovery.score}%
                      </span>
                      <span className="text-[11px] text-[#8E8EA0]">{activeRecovery.label}</span>
                    </div>
                  </div>

                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="grid grid-cols-3 gap-2 text-left">
                      <div>
                        <p className="text-[11px] text-[#8E8EA0]">HRV</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">{activeRecovery.hrv}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8E8EA0]">Sleep</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">{activeRecovery.sleep}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8E8EA0]">RHR</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-[#F4F4F6]">{activeRecovery.rhr}</p>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-[#C4C4D2]">{activeRecovery.guidance}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 pt-4 border-t border-[#232332] text-xs text-[#8E8EA0]">
                  <Lock className="h-4 w-4 text-[#00E5A0] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    HRV, steps, SpO2, sleep stages, meals, supplements, and transformation photos stay strictly on your device — never uploaded to the cloud.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Interactive Daily Cycle */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#00E5A0]">Daily discipline</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
                  Close all three to keep your streak.
                </h2>
                <p className="text-sm leading-relaxed text-[#8E8EA0]">
                  Tap Water, Food, and Workout below to unlock your daily summary poster.
                </p>
              </div>

              <div className="rounded-3xl border border-[#232332] bg-[#14141C] obsidian-card p-5 space-y-5">
                <div className="flex items-center justify-between text-xs text-[#8E8EA0]">
                  <span>Today&apos;s cycle</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">{cycleCount} / 3 complete</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'water' as const, label: 'Water', sub: '3.5L goal', icon: Droplets },
                    { key: 'food' as const, label: 'Food', sub: '150g protein', icon: Utensils },
                    { key: 'workout' as const, label: 'Workout', sub: 'Session done', icon: Dumbbell },
                  ].map((item) => {
                    const done = demoCycle[item.key];
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleToggleCycle(item.key)}
                        className={`flex min-h-[108px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-all active:scale-[0.98] cursor-pointer ${
                          done
                            ? 'border-[#00E5A0]/60 bg-[#00E5A0]/12 text-[#00E5A0]'
                            : 'border-[#232332] bg-[#0A0A0F] text-[#F4F4F6] hover:border-[#333349]'
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                            done ? 'bg-[#00E5A0] text-[#0A0A0F]' : 'bg-[#1B1B26] text-[#8E8EA0]'
                          }`}
                        >
                          {done ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Icon className="h-4 w-4" />}
                        </div>
                        <div>
                          <p className="text-xs font-semibold">{item.label}</p>
                          <p className="text-[11px] text-[#8E8EA0]">{item.sub}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className={`h-1 rounded-full transition-colors duration-200 ${
                        i < cycleCount ? 'bg-[#00E5A0]' : 'bg-[#232332]'
                      }`}
                    />
                  ))}
                </div>

                {cycleCount === 3 ? (
                  <div className="relative h-28 overflow-hidden rounded-2xl border border-[#00E5A0]/40 animate-sheet-in">
                    <img
                      src={posterTextureImg}
                      alt="IronCrew shareable daily summary poster preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0F]/92 via-[#0A0A0F]/70 to-transparent flex flex-col justify-center px-5">
                      <p className="text-xs font-semibold text-[#00E5A0]">Cycle complete</p>
                      <p className="text-base font-bold text-[#F4F4F6]">Daily summary poster unlocked</p>
                      <p className="text-[11px] text-[#C4C4D2]">Share with your crew · Sundays auto-skip</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-xs text-[#8E8EA0]">
                    Tap all 3 cards above to preview the daily summary unlock.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Interactive 5-Tab App Map */}
          {step === 4 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#00E5A0]">Find everything fast</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
                  Five focused tabs, nothing buried.
                </h2>
                <p className="text-sm leading-relaxed text-[#8E8EA0]">
                  Tap each tab below to explore where every tool lives.
                </p>
              </div>

              <div className="overflow-hidden rounded-3xl border border-[#232332] bg-[#14141C] obsidian-card">
                <div className="relative aspect-[16/10] w-full bg-[#0A0A0F] overflow-hidden">
                  <img
                    src={activeTabPreview.image}
                    alt={`${activeTabPreview.label} screen preview`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-opacity duration-200"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#14141C] via-[#14141C]/25 to-transparent" />
                </div>

                <div className="px-5 pb-5 -mt-6 relative space-y-2">
                  <h3 className="text-lg font-semibold text-[#F4F4F6]">{activeTabPreview.headline}</h3>
                  <p className="text-xs leading-relaxed text-[#8E8EA0]">{activeTabPreview.summary}</p>
                </div>

                <div className="grid grid-cols-5 border-t border-[#232332] bg-[#0A0A0F]">
                  {TAB_PREVIEWS.map((t) => {
                    const Icon = t.icon;
                    const active = t.id === previewTab;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setPreviewTab(t.id);
                        }}
                        className={`flex min-h-[58px] flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                          active ? 'text-[#00E5A0] bg-[#14141C]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Icon className="h-4 w-4" strokeWidth={active ? 2.4 : 1.9} />
                        <span className="text-[10px] font-medium whitespace-nowrap">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Quick Setup & Optional Cloud Sync Sign-In */}
          {step === 5 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#00E5A0]">Almost ready</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
                  Personalize &amp; connect cloud sync.
                </h2>
                <p className="text-sm leading-relaxed text-[#8E8EA0]">
                  Everything works offline right away. Sign in with Google whenever you want to sync with your crew.
                </p>
              </div>

              <div className="rounded-3xl border border-[#232332] bg-[#14141C] obsidian-card p-5 space-y-5">
                <div>
                  <label htmlFor="onb-name" className="block text-xs font-medium text-[#8E8EA0] mb-1.5">
                    Your name (shown on crew leaderboard)
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    maxLength={48}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. Sachin"
                    className="min-h-[46px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] placeholder:text-[#636375] focus:border-[#00E5A0] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-medium text-[#8E8EA0] mb-1.5">Lift unit</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
                      {(['kg', 'lb'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setDraftUnit(u)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                            draftUnit === u ? 'bg-[#1B1B26] text-[#00E5A0]' : 'text-[#8E8EA0]'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-[#8E8EA0] mb-1.5">Training time</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
                      {(['morning', 'evening'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setDraftWindow(w)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                            draftWindow === w ? 'bg-[#1B1B26] text-[#00E5A0]' : 'text-[#8E8EA0]'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#232332] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#F4F4F6]">
                    <Cloud className="h-4 w-4 text-[#00E5A0]" />
                    <span>Crew Cloud Sync (optional)</span>
                  </div>
                  {userSignedIn ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-[#00E5A0]/40 bg-[#00E5A0]/10 px-4 py-3 text-xs text-[#00E5A0]">
                      <Check className="h-4 w-4 shrink-0" />
                      <span className="truncate font-medium">
                        Signed in as {userEmail || 'your Google account'}
                      </span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={signingIn}
                        onClick={onSignIn}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#232332] bg-[#0A0A0F] px-4 text-sm font-semibold text-[#F4F4F6] hover:border-[#00E5A0]/50 hover:bg-[#1B1B26] disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <LogIn className="h-4 w-4 text-[#00E5A0]" />
                        <span>{signingIn ? 'Opening Google...' : 'Continue with Google'}</span>
                      </button>
                      {signInNote && (
                        <p className="text-[11px] leading-relaxed text-[#F59E0B]">{signInNote}</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Ergonomic Thumb-Zone Navigation */}
      {step > 0 && (
        <footer className="relative z-20 border-t border-[#232332] bg-[#0A0A0F]/95 backdrop-blur-md px-5 sm:px-8 py-4 pb-safe shrink-0">
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-1.5" aria-label="Tour progress">
              {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to step ${i + 1}`}
                  onClick={() => setStep(i)}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    i === step ? 'w-6 bg-[#00E5A0]' : 'w-1.5 bg-[#232332] hover:bg-[#3A3A52]'
                  }`}
                />
              ))}
            </div>

            {step < TOTAL_STEPS - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.98] transition-all cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.98] transition-all cursor-pointer"
              >
                <span>Enter app</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </footer>
      )}
    </div>
  );
};
