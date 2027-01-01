import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Droplets, Flame, Scale, Sparkles, Target, X } from 'lucide-react';
import type { UserSettings } from '../types';
import {
  computeBodyPlan,
  type ActivityLevel,
  type BiologicalSex,
  type BuildTarget,
  type FitnessGoal,
} from '../lib/analytics';

interface Props {
  open: boolean;
  settings: UserSettings;
  onApply: (patch: Partial<UserSettings>) => void;
  onSkip?: () => void;
  onClose: () => void;
}

const ACTIVITY_OPTIONS: { id: ActivityLevel; label: string; hint: string }[] = [
  { id: 'sedentary', label: 'Light desk', hint: 'Minimal exercise' },
  { id: 'light', label: '1–3 days', hint: 'Light workouts' },
  { id: 'moderate', label: '4–5 days', hint: 'Regular gym' },
  { id: 'active', label: '6 days', hint: 'Hard training' },
  { id: 'athlete', label: 'Athlete', hint: '2x daily / physical' },
];

const GOAL_OPTIONS: { id: FitnessGoal; label: string }[] = [
  { id: 'lose', label: 'Lose fat' },
  { id: 'maintain', label: 'Maintain' },
  { id: 'gain', label: 'Lean gain' },
];

const BUILD_OPTIONS: { id: BuildTarget; label: string }[] = [
  { id: 'standard', label: 'Standard healthy' },
  { id: 'athletic', label: 'Lean & muscular' },
];

export const BodyProfileModal: React.FC<Props> = ({
  open,
  settings,
  onApply,
  onSkip,
  onClose,
}) => {
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>(settings.bodyUnit === 'in' ? 'ft' : 'cm');
  const [heightCm, setHeightCm] = useState<string>(settings.heightCm ? String(settings.heightCm) : '175');
  const [feet, setFeet] = useState<string>(() => {
    const cm = settings.heightCm ?? 175;
    return String(Math.floor(cm / 30.48));
  });
  const [inches, setInches] = useState<string>(() => {
    const cm = settings.heightCm ?? 175;
    const totalIn = cm / 2.54;
    return String(Math.round(totalIn % 12));
  });
  const [weightKg, setWeightKg] = useState<string>(settings.weightKg ? String(settings.weightKg) : '78');
  const [age, setAge] = useState<string>(settings.age ? String(settings.age) : '27');
  const [sex, setSex] = useState<BiologicalSex>(settings.sex ?? 'male');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(settings.activityLevel ?? 'moderate');
  const [goalOverride, setGoalOverride] = useState<FitnessGoal | null>(settings.fitnessGoal ?? null);
  const [buildOverride, setBuildOverride] = useState<BuildTarget | null>(settings.buildTarget ?? null);
  const [step, setStep] = useState<'form' | 'reveal'>('form');
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const opening = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!opening) return;
    const cm = settings.heightCm ?? 175;
    const totalIn = cm / 2.54;
    let ft = Math.floor(totalIn / 12);
    let inc = Math.round(totalIn % 12);
    if (inc === 12) {
      ft += 1;
      inc = 0;
    }
    setHeightCm(String(cm));
    setFeet(String(Math.min(7, Math.max(4, ft))));
    setInches(String(Math.min(11, Math.max(0, inc))));
    setWeightKg(settings.weightKg ? String(settings.weightKg) : '78');
    setAge(settings.age ? String(settings.age) : '27');
    setSex(settings.sex ?? 'male');
    setActivityLevel(settings.activityLevel ?? 'moderate');
    setGoalOverride(settings.fitnessGoal ?? null);
    setBuildOverride(settings.buildTarget ?? null);
    setStep('form');
  }, [open, settings]);

  const handleSwitchHeightUnit = (nextUnit: 'cm' | 'ft') => {
    if (nextUnit === heightUnit) return;
    if (nextUnit === 'ft') {
      const cm = Number(heightCm) || 175;
      const totalIn = cm / 2.54;
      let ft = Math.floor(totalIn / 12);
      let inc = Math.round(totalIn % 12);
      if (inc === 12) {
        ft += 1;
        inc = 0;
      }
      setFeet(String(Math.min(7, Math.max(4, ft))));
      setInches(String(Math.min(11, Math.max(0, inc))));
    } else {
      const ft = Number(feet) || 5;
      const inc = Number(inches) || 9;
      const cm = Math.round((ft * 12 + inc) * 2.54);
      setHeightCm(String(Math.min(240, Math.max(120, cm))));
    }
    setHeightUnit(nextUnit);
  };

  const resolvedHeightCm = useMemo(() => {
    if (heightUnit === 'cm') return Number(heightCm) || 0;
    const ft = Number(feet) || 0;
    const inc = Number(inches) || 0;
    return Math.round((ft * 12 + inc) * 2.54 * 10) / 10;
  }, [heightUnit, heightCm, feet, inches]);

  const resolvedWeightKg = Number(weightKg) || 0;

  const plan = useMemo(
    () =>
      computeBodyPlan({
        heightCm: resolvedHeightCm,
        weightKg: resolvedWeightKg,
        age: Number(age) || 26,
        sex,
        activityLevel,
        fitnessGoal: goalOverride ?? undefined,
        buildTarget: buildOverride ?? undefined,
      }),
    [resolvedHeightCm, resolvedWeightKg, age, sex, activityLevel, goalOverride, buildOverride],
  );

  if (!open) return null;

  const activeGoal: FitnessGoal = goalOverride ?? plan?.recommendedGoal ?? 'lose';
  const activeBuild: BuildTarget = buildOverride ?? plan?.buildTarget ?? 'athletic';

  // Position marker along BMI scale 15..35
  const bmiMarkerPct = plan ? Math.max(2, Math.min(98, ((plan.bmi - 15) / 20) * 100)) : 50;
  const bmiTone =
    !plan
      ? 'text-ink-muted'
      : plan.bmiCategory === 'Healthy'
        ? 'text-emerald-accent'
        : plan.bmiCategory === 'Overweight'
          ? 'text-amber-accent'
          : 'text-danger-accent';

  const handleApply = () => {
    if (!plan) return;
    onApply({
      heightCm: Math.round(resolvedHeightCm * 10) / 10,
      weightKg: Math.round(resolvedWeightKg * 10) / 10,
      age: Math.min(90, Math.max(14, Math.round(Number(age) || 26))),
      sex,
      activityLevel,
      fitnessGoal: activeGoal,
      buildTarget: activeBuild,
      goalWeightKg: plan.idealWeightKg,
      calorieTarget: plan.targetCalories,
      proteinTargetG: plan.proteinTargetG,
      carbsTargetG: plan.carbsTargetG,
      fatTargetG: plan.fatTargetG,
      waterTargetMl: plan.waterTargetMl,
      bodyProfileSkipped: false,
    });
    setStep('reveal');
  };

  if (step === 'reveal' && plan) {
    const absDiff = Math.abs(plan.weightDiffKg);
    const goalPhrase =
      activeGoal === 'lose'
        ? 'get lean and lose fat'
        : activeGoal === 'gain'
          ? 'build lean muscle cleanly'
          : 'maintain your healthy physique';

    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/82 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="blueprint-reveal-title"
      >
        <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-emerald-accent/35 bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in space-y-5">
          <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-hairline sm:hidden" />

          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-accent">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Targets updated</span>
              </p>
              <h2 id="blueprint-reveal-title" className="text-2xl font-bold tracking-tight text-ink">
                Your Blueprint Is Locked In
              </h2>
              <p className="text-xs leading-relaxed text-ink-soft">
                IronCrew has recalibrated your daily food (Protein, Carbs &amp; Fat) and Water targets so you can{' '}
                <span className="font-semibold text-ink">{goalPhrase}</span> sustainably.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close blueprint summary"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* BMI & Ideal Weight Comparison */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-hairline bg-canvas p-4 space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">Your BMI → Ideal BMI</p>
              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-xl font-bold text-ink">{plan.bmi.toFixed(1)}</span>
                <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
                <span className="text-xl font-bold text-emerald-accent">{plan.idealBmi.toFixed(1)}</span>
              </div>
              <p className={`text-[11px] font-semibold ${bmiTone}`}>
                {plan.bmiCategory} · Healthy 18.5–24.9
              </p>
            </div>

            <div className="rounded-2xl border border-hairline bg-canvas p-4 space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">
                {activeBuild === 'athletic' ? 'Weight → Lean target' : 'Weight → Healthy target'}
              </p>
              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-xl font-bold text-ink">{resolvedWeightKg}</span>
                <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
                <span className="text-xl font-bold text-emerald-accent">{plan.idealWeightKg} kg</span>
              </div>
              <p className="text-[11px] text-ink-muted tabular-nums">
                {absDiff < 0.8
                  ? 'Right inside your target range'
                  : plan.weightDiffKg > 0
                    ? `${plan.weightDiffKg.toFixed(1)} kg to lose · ${plan.idealWeightMinKg}–${plan.idealWeightMaxKg} kg`
                    : `${absDiff.toFixed(1)} kg to gain · ${plan.idealWeightMinKg}–${plan.idealWeightMaxKg} kg`}
              </p>
            </div>
          </div>

          {/* Realistic Timeline Card */}
          <div className="rounded-2xl border border-amber-accent/30 bg-amber-accent/[0.06] p-4 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-accent">
              Estimated Timeline
            </p>
            {plan.estimatedWeeksToIdeal > 0 ? (
              <>
                <p className="text-lg font-bold tracking-tight text-ink tabular-nums">
                  ~{plan.estimatedWeeksToIdeal} week{plan.estimatedWeeksToIdeal === 1 ? '' : 's'}
                  {plan.estimatedGoalDateLabel ? (
                    <span className="ml-2 text-sm font-medium text-ink-soft">
                      (around {plan.estimatedGoalDateLabel})
                    </span>
                  ) : null}
                </p>
                <p className="text-xs leading-relaxed text-ink-soft tabular-nums">
                  Stay near <span className="font-semibold text-ink">{plan.targetCalories.toLocaleString('en-US')} kcal/day</span>{' '}
                  (a steady {Math.abs(plan.dailyDelta)} kcal/day {plan.dailyDelta < 0 ? 'deficit' : 'surplus'} · ~{plan.weeklyRateKg.toFixed(2)} kg/week)
                  to reach <span className="font-semibold text-emerald-accent">{plan.idealWeightKg} kg</span> safely without losing muscle.
                </p>
              </>
            ) : (
              <p className="text-sm leading-relaxed text-ink-soft tabular-nums">
                You&apos;re already in a strong zone! Fuel around{' '}
                <span className="font-semibold text-ink">{plan.targetCalories.toLocaleString('en-US')} kcal/day</span>{' '}
                and focus on progressive strength &amp; daily consistency.
              </p>
            )}
          </div>

          {/* New Daily Targets Strip */}
          <div className="grid grid-cols-4 gap-2 rounded-2xl border border-hairline bg-canvas p-3.5 text-center">
            <div>
              <p className="text-[10px] text-ink-muted">Calories</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-ink">
                {plan.targetCalories.toLocaleString('en-US')}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-ink-muted">Protein</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-accent">
                {plan.proteinTargetG}g
              </p>
            </div>
            <div>
              <p className="text-[10px] text-ink-muted">Carbs / Fat</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-ink">
                {plan.carbsTargetG}/{plan.fatTargetG}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-ink-muted">Water</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-accent">
                {(plan.waterTargetMl / 1000).toFixed(2).replace(/\.00$/, '')}L
              </p>
            </div>
          </div>

          {/* Crisp Motivating Punch Line */}
          <div className="border-t border-hairline pt-4 text-center space-y-1">
            <p className="text-sm font-bold tracking-tight text-ink">
              Built day by day. Earned rep by rep.
            </p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Work hard, log your daily workouts and food intake consistently, and trust the numbers as you earn your ideal shape. Good luck!
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover shadow-[0_8px_24px_rgba(0,184,128,0.28)] dark:shadow-[0_8px_24px_rgba(0,229,160,0.22)] cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>Let&apos;s get to work</span>
          </button>
          <p className="text-center text-[10px] text-ink-muted">
            Estimate for general fitness guidance · Adjust anytime in Preferences
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="body-profile-title"
    >
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium text-emerald-accent">Body profile &amp; daily targets</p>
            <h2 id="body-profile-title" className="text-xl font-bold tracking-tight text-ink">
              Calculate BMI &amp; ideal macros
            </h2>
            <p className="text-xs text-ink-muted">
              Stored privately on your phone. Auto-updates Calories, Protein, Carbs, Fat &amp; Water.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close body profile"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Height & Weight */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">Height</span>
              <div className="flex items-center gap-1 rounded-lg border border-hairline bg-canvas p-0.5">
                {(['cm', 'ft'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => handleSwitchHeightUnit(u)}
                    className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-medium cursor-pointer ${
                      heightUnit === u ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted'
                    }`}
                  >
                    {u === 'cm' ? 'cm' : 'ft / in'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {heightUnit === 'cm' ? (
                <label className="block">
                  <span className="mb-1 block text-[11px] text-ink-muted">Height (cm)</span>
                  <input
                    type="number"
                    min={120}
                    max={240}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                  />
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-ink-muted">Feet</span>
                    <input
                      type="number"
                      min={4}
                      max={7}
                      value={feet}
                      onChange={(e) => setFeet(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-ink-muted">Inches</span>
                    <input
                      type="number"
                      min={0}
                      max={11}
                      value={inches}
                      onChange={(e) => setInches(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </label>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] text-ink-muted">Current weight (kg)</span>
                <input
                  type="number"
                  min={30}
                  max={250}
                  step={0.5}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[11px] text-ink-muted">Age</span>
                <input
                  type="number"
                  min={14}
                  max={90}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-sm tabular-nums text-ink focus:border-emerald-accent focus:outline-none"
                />
              </label>
              <div>
                <span className="mb-1 block text-[11px] text-ink-muted">Sex</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                  {(['male', 'female', 'other'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSex(s)}
                      className={`min-h-[34px] rounded-lg text-xs font-medium capitalize cursor-pointer ${
                        sex === s ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted'
                      }`}
                    >
                      {s === 'other' ? 'Other' : s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Activity & Goal */}
          <div className="space-y-3 border-t border-hairline pt-4">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">Training frequency</span>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {ACTIVITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActivityLevel(opt.id)}
                    className={`min-h-[40px] rounded-xl border px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      activityLevel === opt.id
                        ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                        : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">Target build</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-canvas p-1">
                {BUILD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBuildOverride(opt.id)}
                    className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeBuild === opt.id
                        ? 'bg-surface-raised text-emerald-accent'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-ink-muted">Daily goal</span>
                {plan && (
                  <span className="text-[11px] text-emerald-accent">
                    Recommended: {GOAL_OPTIONS.find((g) => g.id === plan.recommendedGoal)?.label}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-hairline bg-canvas p-1">
                {GOAL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGoalOverride(opt.id)}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      activeGoal === opt.id
                        ? 'bg-surface-raised text-emerald-accent'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Calculated Plan */}
          {plan && (
            <div className="space-y-4 rounded-2xl border border-emerald-accent/25 bg-canvas p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-ink-muted">Body Mass Index</p>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-mono text-2xl font-bold tabular-nums text-ink">
                      {plan.bmi.toFixed(1)}
                    </span>
                    <span className={`text-xs font-semibold ${bmiTone}`}>{plan.bmiCategory}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-ink-muted">
                    {activeBuild === 'athletic' ? 'Muscular target' : 'Healthy target'}
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-emerald-accent mt-0.5">
                    {plan.idealWeightKg} kg
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-ink-muted">
                    Range {plan.idealWeightMinKg}–{plan.idealWeightMaxKg} kg
                  </p>
                </div>
              </div>

              {/* BMI Gauge Bar */}
              <div className="space-y-1">
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-gradient-to-r from-[#60A5FA] via-emerald-accent via-50% via-amber-accent to-danger-accent">
                  <span
                    className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-canvas"
                    style={{ left: `${bmiMarkerPct}%` }}
                  />
                </div>
                <div className="flex justify-between font-mono text-[10px] tabular-nums text-ink-muted">
                  <span>15</span>
                  <span>18.5</span>
                  <span>25</span>
                  <span>30</span>
                  <span>35</span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-hairline pt-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-ink-soft">
                    <Scale className="h-3.5 w-3.5 text-emerald-accent" />
                    {plan.weightDiffKg > 0.8
                      ? `${plan.weightDiffKg} kg above target`
                      : plan.weightDiffKg < -0.8
                        ? `${Math.abs(plan.weightDiffKg)} kg below target`
                        : 'Right inside your target zone'}
                  </span>
                  {plan.estimatedWeeksToIdeal > 0 && (
                    <span className="font-mono tabular-nums text-amber-accent">
                      ~{plan.estimatedWeeksToIdeal} wks at {Math.abs(plan.dailyDelta)} kcal/day{' '}
                      {plan.dailyDelta < 0 ? 'deficit' : 'surplus'}
                    </span>
                  )}
                </div>
                <p className="text-[10px] leading-relaxed text-ink-muted tabular-nums">
                  Standard healthy: {plan.healthyMinKg}–{plan.healthyMaxKg} kg (Global 18.5–24.9) ·{' '}
                  {plan.healthyMinKg}–{plan.southAsianMaxKg} kg (South Asian 18.5–22.9)
                  {activeBuild === 'athletic' ? ' · Muscular build sits higher on BMI due to lean mass.' : ''}
                </p>
              </div>

              {/* Auto-calculated Daily Targets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 border-t border-hairline pt-3">
                <div>
                  <p className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Flame className="h-3 w-3 text-amber-accent" />
                    Calories
                  </p>
                  <p className="font-mono text-base font-bold tabular-nums text-ink">
                    {plan.targetCalories.toLocaleString('en-US')}
                  </p>
                  <p className="text-[10px] text-ink-muted">TDEE {plan.tdee.toLocaleString('en-US')}</p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Protein</p>
                  <p className="font-mono text-base font-bold tabular-nums text-emerald-accent">
                    {plan.proteinTargetG} g
                  </p>
                  <p className="text-[10px] text-ink-muted">Lean muscle</p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Carbs / Fat</p>
                  <p className="font-mono text-base font-bold tabular-nums text-ink">
                    {plan.carbsTargetG} / {plan.fatTargetG} g
                  </p>
                  <p className="text-[10px] text-ink-muted">Daily split</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Droplets className="h-3 w-3 text-emerald-accent" />
                    Water
                  </p>
                  <p className="font-mono text-base font-bold tabular-nums text-emerald-accent">
                    {(plan.waterTargetMl / 1000).toFixed(2).replace(/\.00$/, '')} L
                  </p>
                  <p className="text-[10px] text-ink-muted">Training day</p>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 pt-1">
            {onSkip && (
              <button
                type="button"
                onClick={() => {
                  onSkip();
                  onClose();
                }}
                className="min-h-[44px] w-full sm:w-auto rounded-xl px-4 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                Maybe later
              </button>
            )}
            <button
              type="button"
              disabled={!plan}
              onClick={handleApply}
              className="inline-flex min-h-[46px] flex-1 w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>Apply daily targets</span>
            </button>
          </div>
          <p className="text-center text-[11px] text-ink-muted flex items-center justify-center gap-1.5">
            <Target className="h-3 w-3 text-ink-muted" />
            <span>General fitness estimate — adjust anytime in Preferences</span>
          </p>
        </div>
      </div>
    </div>
  );
};
