import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Droplets,
  Dumbbell,
  HeartPulse,
  Layers,
  List,
  Lock,
  LogIn,
  Minus,
  Plus,
  RotateCcw,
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
const AUTO_ADVANCE_MS = 980;

const TAB_PREVIEWS: {
  id: AppTab;
  label: string;
  headline: string;
  summary: string;
  details: string;
  image: string;
  icon: typeof Dumbbell;
}[] = [
  {
    id: 'train',
    label: 'Train',
    headline: 'Obsidian-glass swipe deck',
    summary: 'Swipe through exercises or toggle List view, with auto-advance on completion and smart rest timers.',
    details: '350+ offline lifts · 102 Arms variations',
    image: mockupTrainImg,
    icon: Dumbbell,
  },
  {
    id: 'crew',
    label: 'Crew',
    headline: 'Leaderboard, Milestones & Poster',
    summary: 'Track daily streaks, compare PRs, and unlock your clean daily summary poster once all three rings close.',
    details: 'Leaderboard · Milestones tabs',
    image: mockupCrewImg,
    icon: Users,
  },
  {
    id: 'audit',
    label: 'Recovery',
    headline: 'Readiness at a glance',
    summary: 'Hero readiness score with Google Fit phone-step sync, muscle fatigue guidance, and 7-day rolling trends.',
    details: 'Overview · Body · Trends tabs',
    image: mockupRecoveryImg,
    icon: HeartPulse,
  },
  {
    id: 'progress',
    label: 'Progress',
    headline: 'Clean recap & searchable log',
    summary: 'Check estimated 1RM curves, tonnage growth, and search past workouts with locked midnight integrity.',
    details: 'Overview · Strength · History tabs',
    image: mockupPlateCalcImg,
    icon: BarChart3,
  },
  {
    id: 'transform',
    label: 'Transform',
    headline: 'Private on-device physique vault',
    summary: 'Side-by-side progress photo comparisons stored strictly on your phone — never uploaded anywhere.',
    details: 'Offline local vault',
    image: mockupTransformImg,
    icon: Camera,
  },
];

const RECOVERY_PRESETS = [
  {
    score: 92,
    strain: '13.4',
    label: 'Peak',
    hrv: 78,
    sleep: '8h 12m',
    rhr: 51,
    steps: '9,420',
    bestMuscle: 'Chest · Back',
    guidance: 'Green light to push progressive overload and heavy top sets today.',
    stroke: '#00E5A0',
  },
  {
    score: 72,
    strain: '10.1',
    label: 'Steady',
    hrv: 61,
    sleep: '7h 04m',
    rhr: 56,
    steps: '7,180',
    bestMuscle: 'Arms · Shoulders',
    guidance: 'Hit your planned working volume cleanly and stay disciplined on rest.',
    stroke: '#E5C07B',
  },
  {
    score: 48,
    strain: '5.8',
    label: 'Recover',
    hrv: 44,
    sleep: '5h 38m',
    rhr: 63,
    steps: '4,210',
    bestMuscle: 'Mobility · Core',
    guidance: 'Scale back intensity, prioritize hydration, and aim for early sleep.',
    stroke: '#F59E0B',
  },
] as const;

type DemoMealKey = 'breakfast' | 'lunch' | 'dinner';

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

  // Step 1: Interactive Obsidian-Glass Swipe Deck demo
  const [demoViewMode, setDemoViewMode] = useState<'deck' | 'list'>('deck');
  const [demoCardIdx, setDemoCardIdx] = useState(0);
  const [demoBenchWeight, setDemoBenchWeight] = useState(settings.weightUnit === 'lb' ? 135 : 60);
  const [demoBenchReps, setDemoBenchReps] = useState(8);
  const [demoPushdownWeight, setDemoPushdownWeight] = useState(settings.weightUnit === 'lb' ? 35 : 15);
  const [demoPushdownReps, setDemoPushdownReps] = useState(12);
  const [demoDone, setDemoDone] = useState<[boolean, boolean]>([false, false]);
  const [demoTimer, setDemoTimer] = useState<number | null>(null);
  const [advancingFrom, setAdvancingFrom] = useState<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  // Step 2: Interactive Recovery preset
  const [recoveryIdx, setRecoveryIdx] = useState(0);
  const [recoveryMiniTab, setRecoveryMiniTab] = useState<'overview' | 'body' | 'trends'>('overview');

  // Step 3: Interactive Automated Daily Cycle (3 main meals)
  const [demoWaterDone, setDemoWaterDone] = useState(false);
  const [demoMeals, setDemoMeals] = useState<Record<DemoMealKey, boolean>>({
    breakfast: false,
    lunch: false,
    dinner: false,
  });
  const [demoWorkoutDone, setDemoWorkoutDone] = useState(false);

  // Step 4: Interactive 5-tab map
  const [previewTab, setPreviewTab] = useState<AppTab>('train');

  // Step 5: Profile & preferences
  const [draftName, setDraftName] = useState(settings.displayName === 'Lifter' ? '' : settings.displayName);
  const [draftUnit, setDraftUnit] = useState<'kg' | 'lb'>(settings.weightUnit);
  const [draftWindow, setDraftWindow] = useState<'morning' | 'evening'>(settings.trainingWindow);

  const clearPendingAdvance = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setAdvancingFrom(null);
  };

  useEffect(() => {
    if (open) {
      clearPendingAdvance();
      setStep(0);
      setDemoViewMode('deck');
      setDemoCardIdx(0);
      setDemoDone([false, false]);
      setDemoTimer(null);
      setRecoveryIdx(0);
      setRecoveryMiniTab('overview');
      setDemoWaterDone(false);
      setDemoMeals({ breakfast: false, lunch: false, dinner: false });
      setDemoWorkoutDone(false);
      setPreviewTab('train');
      setDraftUnit(settings.weightUnit);
      setDraftWindow(settings.trainingWindow);
      setDraftName(settings.displayName === 'Lifter' ? '' : settings.displayName);
    }
    return () => clearPendingAdvance();
  }, [open, settings.displayName, settings.trainingWindow, settings.weightUnit]);

  // Live countdown ticker for the interactive Step 1 rest timer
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
  const loggedMealCount = (demoMeals.breakfast ? 1 : 0) + (demoMeals.lunch ? 1 : 0) + (demoMeals.dinner ? 1 : 0);
  const foodRingDone = loggedMealCount === 3;
  const cycleCount = (demoWaterDone ? 1 : 0) + (foodRingDone ? 1 : 0) + (demoWorkoutDone ? 1 : 0);
  const activeTabPreview = TAB_PREVIEWS.find((t) => t.id === previewTab) ?? TAB_PREVIEWS[0];

  const demoExercises = [
    {
      index: 0,
      num: '01',
      name: 'Barbell Bench Press',
      meta: 'Chest · Compound · Rest 2:30',
      weight: demoBenchWeight,
      reps: demoBenchReps,
      restSec: 150,
      lastHint: `Last: ${settings.weightUnit === 'lb' ? '130 lb' : '57.5 kg'} × 8`,
      setWeight: setDemoBenchWeight,
      setReps: setDemoBenchReps,
    },
    {
      index: 1,
      num: '02',
      name: 'Single-Arm Tricep Pushdown',
      meta: 'Arms · Isolation · Rest 1:00',
      weight: demoPushdownWeight,
      reps: demoPushdownReps,
      restSec: 60,
      lastHint: `Last: ${settings.weightUnit === 'lb' ? '30 lb' : '12.5 kg'} × 12`,
      setWeight: setDemoPushdownWeight,
      setReps: setDemoPushdownReps,
    },
  ];

  const handleToggleExerciseDone = (idx: number) => {
    clearPendingAdvance();
    const nextDone: [boolean, boolean] = [demoDone[0], demoDone[1]];
    const turningOn = !nextDone[idx];
    nextDone[idx] = turningOn;
    setDemoDone(nextDone);
    triggerHaptic(turningOn ? 25 : 10);

    if (turningOn) {
      setDemoTimer(demoExercises[idx].restSec);
      const otherIdx = idx === 0 ? 1 : 0;
      if (demoViewMode === 'deck' && !nextDone[otherIdx]) {
        setAdvancingFrom(idx);
        advanceTimerRef.current = window.setTimeout(() => {
          setAdvancingFrom(null);
          setDemoCardIdx(otherIdx);
          advanceTimerRef.current = null;
        }, AUTO_ADVANCE_MS);
      }
    } else if (nextDone[0] === false && nextDone[1] === false) {
      setDemoTimer(null);
    }
  };

  const handleResetDemoDeck = () => {
    clearPendingAdvance();
    setDemoDone([false, false]);
    setDemoCardIdx(0);
    setDemoTimer(null);
    triggerHaptic(10);
  };

  const handleToggleMeal = (meal: DemoMealKey) => {
    triggerHaptic(12);
    setDemoMeals((prev) => ({ ...prev, [meal]: !prev[meal] }));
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
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - activeRecovery.score / 100);

  const renderExerciseCard = (ex: (typeof demoExercises)[number], isDeck: boolean) => {
    const isDone = demoDone[ex.index];
    const isAdvancing = advancingFrom === ex.index;

    return (
      <div
        key={ex.num}
        className={`relative overflow-hidden rounded-3xl p-4 sm:p-5 space-y-4 transition-all duration-300 ${
          isDone
            ? 'obsidian-glass-card obsidian-glass-card-done'
            : isDeck
              ? 'obsidian-glass-card obsidian-glass-card-active'
              : 'obsidian-glass-card'
        }`}
      >
        {/* Top Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-accent">
                {ex.num}
              </span>
              <span className="text-[11px] text-ink-muted">{ex.lastHint}</span>
            </div>
            <h3 className="mt-1 text-base sm:text-lg font-semibold tracking-tight text-ink leading-snug">
              {ex.name}
            </h3>
            <p className="text-xs text-ink-muted">{ex.meta}</p>
          </div>
          <span className="shrink-0 font-mono text-xs tabular-nums text-ink-soft">
            {(ex.weight * ex.reps).toLocaleString()} {draftUnit}
          </span>
        </div>

        {/* Working Set Controls */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 sm:p-3 transition-colors ${
            isDone
              ? 'border-emerald-accent/45 bg-emerald-accent/10'
              : 'border-hairline/90 bg-canvas/80'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => ex.setWeight((w) => Math.max(2.5, Math.round((w - weightStep) * 10) / 10))}
              aria-label={`Decrease weight for ${ex.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-raised text-ink hover:bg-surface-alt cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <div className="min-w-[54px] text-center">
              <p className="font-mono text-sm sm:text-base font-semibold tabular-nums text-ink">
                {ex.weight}
              </p>
              <p className="text-[10px] text-ink-muted">{draftUnit}</p>
            </div>
            <button
              type="button"
              onClick={() => ex.setWeight((w) => Math.round((w + weightStep) * 10) / 10)}
              aria-label={`Increase weight for ${ex.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-raised text-ink hover:bg-surface-alt cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => ex.setReps((r) => Math.max(1, r - 1))}
              aria-label={`Decrease reps for ${ex.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-raised text-ink cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <div className="min-w-[36px] text-center">
              <p className="font-mono text-sm sm:text-base font-semibold tabular-nums text-ink">
                {ex.reps}
              </p>
              <p className="text-[10px] text-ink-muted">reps</p>
            </div>
            <button
              type="button"
              onClick={() => ex.setReps((r) => r + 1)}
              aria-label={`Increase reps for ${ex.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-raised text-ink cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleToggleExerciseDone(ex.index)}
            aria-label={isDone ? `Mark ${ex.name} incomplete` : `Complete ${ex.name}`}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
              isDone
                ? 'border-emerald-accent bg-emerald-cta text-on-accent'
                : 'border-hairline-strong bg-surface-raised text-ink-muted hover:border-emerald-accent/60 hover:text-ink'
            }`}
          >
            <Check className="h-5 w-5" strokeWidth={2.6} />
          </button>
        </div>

        {/* Punchy Done Stamp Overlay & Auto-Advance Hairline */}
        {isDone && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-accent animate-done-stamp">
              <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
              <span>{isAdvancing ? 'Done · Advancing to next lift' : 'Exercise complete'}</span>
            </div>
            {isAdvancing && (
              <button
                type="button"
                onClick={clearPendingAdvance}
                className="text-[11px] font-medium text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
              >
                Stay on card
              </button>
            )}
          </div>
        )}

        {isAdvancing && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-emerald-accent/15 overflow-hidden">
            <div className="h-full bg-emerald-cta animate-advance-drain" />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to IronCrew"
      className="fixed inset-0 z-50 flex flex-col bg-canvas text-ink overflow-hidden"
    >
      {/* Subtle Top Bar */}
      <header className="relative z-20 pt-safe shrink-0">
        <div className="flex h-14 items-center justify-between px-5 sm:px-8">
          <span className="text-base font-bold tracking-tight text-ink">IronCrew</span>
          <div className="flex items-center gap-4">
            <span className="text-xs font-mono tabular-nums text-ink-muted">
              {step + 1} / {TOTAL_STEPS}
            </span>
            {step < TOTAL_STEPS - 1 && (
              <button
                type="button"
                onClick={onSkip}
                className="min-h-[40px] px-2 text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                Skip
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Scrollable Content Stage */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 pb-6 flex flex-col">
        <div className="mx-auto w-full max-w-xl my-auto py-2 animate-sheet-in" key={step}>
          {/* STEP 0: Flagship Hero Welcome */}
          {step === 0 && (
            <div className="space-y-6">
              <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden rounded-3xl border border-hairline bg-surface">
                <img
                  src={heroPlatesImg}
                  alt="IronCrew calibrated barbell plates in dark gym light"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/45 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 space-y-2">
                  <p className="text-xs font-medium tracking-wide text-emerald-accent">
                    Train · Recover · Crew
                  </p>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-[1.08] text-ink">
                    Your gym log, rebuilt.
                  </h1>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-[15px] leading-relaxed text-ink-soft">
                  Swipe through smoked obsidian-glass exercise cards with 350+ offline lifts, keep recovery vitals private with Health Connect &amp; Google Fit steps, and stay honest with automated daily rings.
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted pt-1">
                  <span>350+ offline lifts</span>
                  <span aria-hidden="true">·</span>
                  <span>Glass swipe deck</span>
                  <span aria-hidden="true">·</span>
                  <span>100% private</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-cta px-6 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>Take the quick tour</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onSkip}
                  className="inline-flex min-h-[50px] items-center justify-center rounded-2xl border border-hairline bg-surface px-6 text-sm font-medium text-ink hover:bg-surface-raised transition-colors cursor-pointer"
                >
                  Skip to app
                </button>
              </div>

              <p className="pt-1 text-center sm:text-left text-[11px] font-mono tracking-wide text-ink-subtle">
                Crafted by Sachin Nawale
              </p>
            </div>
          )}

          {/* STEP 1: Interactive Obsidian-Glass Swipe Deck */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-emerald-accent">New workout deck</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  Complete a lift and glide to the next.
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Check off card 01 to preview the completion stamp and automatic advance to <span className="text-ink-soft">Single-Arm Tricep Pushdown</span>.
                </p>
              </div>

              {/* Deck Controls: Rail + Toggle */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {demoExercises.map((ex) => {
                    const active = demoViewMode === 'deck' && demoCardIdx === ex.index;
                    const done = demoDone[ex.index];
                    return (
                      <button
                        key={ex.num}
                        type="button"
                        onClick={() => {
                          clearPendingAdvance();
                          setDemoViewMode('deck');
                          setDemoCardIdx(ex.index);
                        }}
                        className={`flex h-9 min-w-[44px] items-center justify-center gap-1 rounded-xl border px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-accent/60 bg-emerald-accent/15 text-emerald-accent'
                            : done
                              ? 'border-emerald-accent/35 bg-surface text-emerald-accent'
                              : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.8} /> : ex.num}
                      </button>
                    );
                  })}
                  {(demoDone[0] || demoDone[1]) && (
                    <button
                      type="button"
                      onClick={handleResetDemoDeck}
                      aria-label="Reset deck demo"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center rounded-xl border border-hairline bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingAdvance();
                      setDemoViewMode('deck');
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      demoViewMode === 'deck' ? 'bg-surface-raised text-ink' : 'text-ink-muted'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Deck</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingAdvance();
                      setDemoViewMode('list');
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      demoViewMode === 'list' ? 'bg-surface-raised text-ink' : 'text-ink-muted'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span>List</span>
                  </button>
                </div>
              </div>

              {/* Card Viewport */}
              {demoViewMode === 'deck' ? (
                <div className="space-y-3">
                  {renderExerciseCard(demoExercises[demoCardIdx], true)}
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingAdvance();
                        setDemoCardIdx(0);
                      }}
                      disabled={demoCardIdx === 0}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 hover:text-ink disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>Prev</span>
                    </button>
                    <span className="font-mono tabular-nums">
                      Card {demoCardIdx + 1} of {demoExercises.length} · 102 Arms lifts inside
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingAdvance();
                        setDemoCardIdx(1);
                      }}
                      disabled={demoCardIdx === 1}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 hover:text-ink disabled:opacity-35 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {demoExercises.map((ex) => renderExerciseCard(ex, false))}
                </div>
              )}

              {/* Live Rest Clock Readout */}
              {demoTimer !== null ? (
                <div className="flex items-center justify-between rounded-2xl border border-emerald-accent/35 bg-emerald-accent/10 px-4 py-3 animate-sheet-in">
                  <div className="flex items-center gap-2.5 text-emerald-accent">
                    <Timer className="h-4 w-4" />
                    <span className="text-sm font-medium">Smart rest running</span>
                  </div>
                  <span className="font-mono text-lg font-bold tabular-nums text-ink">
                    {formatClock(demoTimer)}
                  </span>
                </div>
              ) : (
                <p className="text-center text-xs text-ink-muted">
                  Tap the checkmark on card 01 to test auto-advance and the smart rest clock.
                </p>
              )}
            </div>
          )}

          {/* STEP 2: Interactive Recovery Hero (Overview · Body · Trends) */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-emerald-accent">Redesigned Recovery</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  One hero score, three clean views.
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Switch readiness states or tabs to see how Recovery adapts from Health Connect and Google Fit phone steps.
                </p>
              </div>

              <div className="rounded-3xl border border-hairline bg-surface obsidian-card p-5 space-y-5">
                {/* Readiness Preset Switcher */}
                <div className="flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas p-1">
                  {RECOVERY_PRESETS.map((p, idx) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        setRecoveryIdx(idx);
                      }}
                      className={`min-h-[38px] flex-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        idx === recoveryIdx
                          ? 'bg-surface-raised text-ink'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {/* Always-visible Hero */}
                <div className="flex items-center gap-5">
                  <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
                    <svg className="h-28 w-28 -rotate-90" viewBox="0 0 120 120">
                      <circle cx="60" cy="60" r={radius} stroke="var(--ic-border)" strokeWidth="9" fill="none" />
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
                        style={{
                          transition:
                            'stroke-dashoffset 260ms cubic-bezier(0.16, 1, 0.3, 1), stroke 220ms ease',
                        }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-2xl font-bold tabular-nums text-ink">
                        {activeRecovery.score}%
                      </span>
                      <span className="text-[11px] text-ink-muted">{activeRecovery.label}</span>
                    </div>
                  </div>

                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-ink-muted">Daily strain</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                        {activeRecovery.strain}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-ink-soft">{activeRecovery.guidance}</p>
                  </div>
                </div>

                {/* Preview Tabs: Overview · Body · Trends */}
                <div className="border-t border-hairline pt-4 space-y-3">
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1 border border-hairline">
                    {(
                      [
                        { id: 'overview', label: 'Overview' },
                        { id: 'body', label: 'Body' },
                        { id: 'trends', label: 'Trends' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setRecoveryMiniTab(t.id);
                        }}
                        className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          recoveryMiniTab === t.id
                            ? 'bg-surface-raised text-emerald-accent'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {recoveryMiniTab === 'overview' && (
                    <div className="grid grid-cols-4 gap-2 text-left pt-1">
                      <div>
                        <p className="text-[10px] text-ink-muted">HRV</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                          {activeRecovery.hrv}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-ink-muted">Sleep</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                          {activeRecovery.sleep}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-ink-muted">RHR</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                          {activeRecovery.rhr}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-ink-muted">Steps</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-emerald-accent">
                          {activeRecovery.steps}
                        </p>
                      </div>
                    </div>
                  )}

                  {recoveryMiniTab === 'body' && (
                    <div className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs">
                      <span className="text-ink-muted">Best to train today</span>
                      <span className="font-semibold text-emerald-accent">{activeRecovery.bestMuscle}</span>
                    </div>
                  )}

                  {recoveryMiniTab === 'trends' && (
                    <div className="flex items-end justify-between gap-1.5 h-12 px-2 pt-2">
                      {[62, 68, 74, 70, 81, 86, activeRecovery.score].map((val, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <div
                            className="w-full rounded-sm transition-all duration-300"
                            style={{
                              height: `${Math.max(12, Math.round((val / 100) * 34))}px`,
                              backgroundColor: i === 6 ? activeRecovery.stroke : 'var(--ic-border-strong)',
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2.5 pt-3 border-t border-hairline text-xs text-ink-muted">
                  <Lock className="h-4 w-4 text-emerald-accent shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    No wearable? Connect Google Fit to Health Connect to sync phone steps automatically. Synced sensor fields lock against edits and stay strictly on-device.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Interactive Automated Daily Cycle (3 Main Meals + Midnight Lock) */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-emerald-accent">Honest daily rings</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  Water, 3 main meals, and a workout.
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Log Breakfast, Lunch, and Dinner anytime before midnight (snacks optional). Past days lock automatically at midnight.
                </p>
              </div>

              <div className="rounded-3xl border border-hairline bg-surface obsidian-card p-5 space-y-4">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>Today&apos;s discipline cycle</span>
                  <span className="font-mono tabular-nums text-ink">{cycleCount} / 3 complete</span>
                </div>

                {/* Water & Workout */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      setDemoWaterDone((v) => !v);
                    }}
                    className={`flex min-h-[78px] items-center gap-3 rounded-2xl border px-3.5 text-left transition-all active:scale-[0.98] cursor-pointer ${
                      demoWaterDone
                        ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                        : 'border-hairline bg-canvas text-ink hover:border-hairline-strong'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        demoWaterDone ? 'bg-emerald-cta text-on-accent' : 'bg-surface-raised text-ink-muted'
                      }`}
                    >
                      {demoWaterDone ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Droplets className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">Water</p>
                      <p className="text-[11px] text-ink-muted truncate">3.5 L target</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      setDemoWorkoutDone((v) => !v);
                    }}
                    className={`flex min-h-[78px] items-center gap-3 rounded-2xl border px-3.5 text-left transition-all active:scale-[0.98] cursor-pointer ${
                      demoWorkoutDone
                        ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                        : 'border-hairline bg-canvas text-ink hover:border-hairline-strong'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        demoWorkoutDone ? 'bg-emerald-cta text-on-accent' : 'bg-surface-raised text-ink-muted'
                      }`}
                    >
                      {demoWorkoutDone ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Dumbbell className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">Workout</p>
                      <p className="text-[11px] text-ink-muted truncate">Session logged</p>
                    </div>
                  </button>
                </div>

                {/* 3 Main Meals Requirement */}
                <div
                  className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                    foodRingDone
                      ? 'border-emerald-accent/55 bg-emerald-accent/10'
                      : 'border-hairline bg-canvas'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Utensils className={`h-4 w-4 ${foodRingDone ? 'text-emerald-accent' : 'text-ink-muted'}`} />
                      <span className="text-xs font-semibold text-ink">Meals</span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                      {loggedMealCount} / 3 main meals
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'breakfast', label: 'Breakfast' },
                        { key: 'lunch', label: 'Lunch' },
                        { key: 'dinner', label: 'Dinner' },
                      ] as const
                    ).map((m) => {
                      const done = demoMeals[m.key];
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => handleToggleMeal(m.key)}
                          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            done
                              ? 'border-emerald-accent bg-emerald-cta text-on-accent'
                              : 'border-hairline bg-surface text-ink-soft hover:border-hairline-active'
                          }`}
                        >
                          {done && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Progress Bars Preview matching Daily Summary Poster */}
                <div className="grid grid-cols-3 gap-2 pt-0.5" aria-hidden="true">
                  {[
                    { pct: demoWaterDone ? 100 : 20, label: 'Water' },
                    { pct: Math.round((loggedMealCount / 3) * 100), label: 'Meals' },
                    { pct: demoWorkoutDone ? 100 : 12, label: 'Train' },
                  ].map((b) => (
                    <div key={b.label} className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-hairline overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-cta transition-all duration-300"
                          style={{ width: `${b.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {cycleCount === 3 ? (
                  <div className="relative h-24 overflow-hidden rounded-2xl border border-emerald-accent/40 animate-sheet-in">
                    <img
                      src={posterTextureImg}
                      alt="IronCrew shareable daily summary poster preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-canvas/92 via-canvas/72 to-transparent flex flex-col justify-center px-5">
                      <p className="text-xs font-semibold text-emerald-accent">Cycle complete</p>
                      <p className="text-base font-bold text-ink">Daily summary poster unlocked</p>
                      <p className="text-[11px] text-ink-soft">All logged items lock after midnight</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-xs text-ink-muted">
                    Open all day until midnight — complete all 3 to preview your poster unlock.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Interactive 5-Tab App Map */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-emerald-accent">Find everything fast</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  Five focused tabs, zero clutter.
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Tap each tab below to explore the refreshed layout.
                </p>
              </div>

              <div className="overflow-hidden rounded-3xl border border-hairline bg-surface obsidian-card">
                <div className="relative aspect-[16/10] w-full bg-canvas overflow-hidden">
                  <img
                    src={activeTabPreview.image}
                    alt={`${activeTabPreview.label} screen preview`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-opacity duration-200"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/28 to-transparent" />
                </div>

                <div className="px-5 pb-5 -mt-6 relative space-y-1.5">
                  <p className="text-[11px] font-medium text-emerald-accent">{activeTabPreview.details}</p>
                  <h3 className="text-lg font-semibold text-ink">{activeTabPreview.headline}</h3>
                  <p className="text-xs leading-relaxed text-ink-muted">{activeTabPreview.summary}</p>
                </div>

                <div className="grid grid-cols-5 border-t border-hairline bg-canvas">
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
                          active ? 'text-emerald-accent bg-surface' : 'text-ink-muted hover:text-ink'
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
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-emerald-accent">Almost ready</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  Personalize &amp; connect cloud sync.
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Everything works offline right away. Sign in with Google whenever you want to sync with your crew.
                </p>
              </div>

              <div className="rounded-3xl border border-hairline bg-surface obsidian-card p-5 space-y-5">
                <div>
                  <label htmlFor="onb-name" className="block text-xs font-medium text-ink-muted mb-1.5">
                    Your name (shown on crew leaderboard)
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    maxLength={48}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. Sachin"
                    className="min-h-[46px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-faint focus:border-emerald-accent focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-medium text-ink-muted mb-1.5">Lift unit</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                      {(['kg', 'lb'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setDraftUnit(u)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                            draftUnit === u ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-ink-muted mb-1.5">Training time</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                      {(['morning', 'evening'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setDraftWindow(w)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                            draftWindow === w ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-hairline space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-ink">
                    <Cloud className="h-4 w-4 text-emerald-accent" />
                    <span>Crew Cloud Sync (optional)</span>
                  </div>
                  {userSignedIn ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-accent/40 bg-emerald-accent/10 px-4 py-3 text-xs text-emerald-accent">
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
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-canvas px-4 text-sm font-semibold text-ink hover:border-emerald-accent/50 hover:bg-surface-raised disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <LogIn className="h-4 w-4 text-emerald-accent" />
                        <span>{signingIn ? 'Opening Google...' : 'Continue with Google'}</span>
                      </button>
                      {signInNote && (
                        <p className="text-[11px] leading-relaxed text-amber-accent">{signInNote}</p>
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
        <footer className="relative z-20 border-t border-hairline bg-canvas/95 backdrop-blur-md px-5 sm:px-8 py-4 pb-safe shrink-0">
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                clearPendingAdvance();
                setStep((s) => Math.max(0, s - 1));
              }}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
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
                  onClick={() => {
                    clearPendingAdvance();
                    setStep(i);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    i === step ? 'w-6 bg-emerald-cta' : 'w-1.5 bg-hairline hover:bg-hairline-active'
                  }`}
                />
              ))}
            </div>

            {step < TOTAL_STEPS - 1 ? (
              <button
                type="button"
                onClick={() => {
                  clearPendingAdvance();
                  setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
                }}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.98] transition-all cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover active:scale-[0.98] transition-all cursor-pointer"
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
