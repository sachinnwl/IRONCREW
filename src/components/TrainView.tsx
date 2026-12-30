import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Info,
  Link2,
  Minus,
  Pause,
  Play,
  Plus,
  SkipForward,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  ExerciseCatalogItem,
  ExerciseSet,
  MuscleGroup,
  RoutineTemplate,
  SessionExercise,
  SetPhase,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { EXERCISE_CATALOG } from '../data/exercises';
import {
  computeWorkoutMetrics,
  formatRestClock,
  formatShortVolume,
  formatTimer,
  generateWarmupRamp,
  getOverloadNudge,
  getPreviousSessionMap,
  getSmartRestSeconds,
  isWithinTrainingWindow,
} from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';
import { decodeRoutineConfig, encodeRoutineConfig } from '../lib/routineShare';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import heroPlatesImg from '../assets/images/ironcrew_hero_plates_1798554705232.jpg';

interface Props {
  settings: UserSettings;
  routines: RoutineTemplate[];
  activeTitle: string;
  onChangeTitle: (title: string) => void;
  sessionExercises: SessionExercise[];
  onUpdateExercises: (next: SessionExercise[]) => void;
  sessionRunning: boolean;
  sessionElapsedSec: number;
  backfillMode: boolean;
  onToggleBackfill: () => void;
  onStartOrResume: () => void;
  onPauseSession: () => void;
  onFinishSession: () => void;
  onStartRoutine: (routine: RoutineTemplate) => void;
  onSaveAsRoutine: (name: string, focus: string) => void;
  onCloneRoutine: (routine: RoutineTemplate) => void;
  restRemainingSec: number | null;
  restTotalSec: number;
  onAdjustRest: (deltaSec: number) => void;
  onDismissRest: () => void;
  onCompleteWorkingSetTriggerRest: (exerciseId?: string) => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  currentUid: string;
  currentName: string;
  recentWorkouts: WorkoutRecord[];
  restSoundMuted: boolean;
  onToggleRestMute: () => void;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  wakeLockEnabled: boolean;
  onToggleWakeLock: () => void;
  customExercises: ExerciseCatalogItem[];
  onAddCustomExercise: (item: Omit<ExerciseCatalogItem, 'id' | 'isCustom' | 'swaps'>) => ExerciseCatalogItem;
}

const MUSCLE_FILTERS: ('All' | MuscleGroup)[] = ['All', 'Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'];
const EQUIP_FILTERS = ['All', 'Bodyweight', 'Barbell', 'Dumbbell', 'Cable', 'Machine'] as const;

export const TrainView: React.FC<Props> = ({
  settings,
  routines,
  activeTitle,
  onChangeTitle,
  sessionExercises,
  onUpdateExercises,
  sessionRunning,
  sessionElapsedSec,
  backfillMode,
  onToggleBackfill,
  onStartOrResume,
  onPauseSession,
  onFinishSession,
  onStartRoutine,
  onSaveAsRoutine,
  onCloneRoutine,
  restRemainingSec,
  restTotalSec,
  onAdjustRest,
  onDismissRest,
  onCompleteWorkingSetTriggerRest,
  onNotify,
  currentUid,
  currentName,
  recentWorkouts,
  restSoundMuted,
  onToggleRestMute,
  wakeLockSupported,
  wakeLockActive,
  wakeLockEnabled,
  onToggleWakeLock,
  customExercises,
  onAddCustomExercise,
}) => {
  const [subTab, setSubTab] = useState<'session' | 'routines'>('session');
  const [expandedPrep, setExpandedPrep] = useState<Record<string, boolean>>({});
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
  const [guideExercise, setGuideExercise] = useState<SessionExercise | null>(null);
  const [plateTarget, setPlateTarget] = useState<{
    exId: string;
    exerciseName: string;
    initialWeight: number;
    setId: string | null;
  } | null>(null);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<'All' | MuscleGroup>('All');
  const [equipFilter, setEquipFilter] = useState<(typeof EQUIP_FILTERS)[number]>('All');
  const [showCustomExForm, setShowCustomExForm] = useState(false);
  const [customExForm, setCustomExForm] = useState({
    name: '',
    muscleGroup: 'Chest' as MuscleGroup,
    equipment: 'Dumbbell',
    mechanics: 'compound' as 'compound' | 'isolation',
    cue: '',
  });
  const [showSaveRoutine, setShowSaveRoutine] = useState(false);
  const [newRoutineName, setNewRoutineName] = useState('');
  const [newRoutineFocus, setNewRoutineFocus] = useState('');
  const [importCode, setImportCode] = useState('');
  const [showImport, setShowImport] = useState(false);

  const fullCatalog = useMemo(
    () => [...customExercises, ...EXERCISE_CATALOG],
    [customExercises],
  );

  const prevMap = useMemo(
    () => getPreviousSessionMap(recentWorkouts.filter((w) => w.authorId === currentUid)),
    [recentWorkouts, currentUid],
  );

  const inActiveWindow = useMemo(() => isWithinTrainingWindow(settings), [settings]);
  const liveTimersEnabled = inActiveWindow && !backfillMode;

  const metrics = useMemo(() => computeWorkoutMetrics(sessionExercises), [sessionExercises]);

  const swapExercise = useMemo(
    () => sessionExercises.find((e) => e.id === swapTargetId) ?? null,
    [sessionExercises, swapTargetId],
  );

  const swapOptions = useMemo(() => {
    if (!swapExercise) return [];
    const cat = fullCatalog.find((c) => c.id === swapExercise.exerciseId);
    if (!cat) {
      return fullCatalog
        .filter((c) => c.muscleGroup === swapExercise.muscleGroup && c.id !== swapExercise.exerciseId)
        .slice(0, 8);
    }
    const direct = cat.swaps
      .map((id) => fullCatalog.find((c) => c.id === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const fallback = fullCatalog.filter(
      (c) =>
        c.muscleGroup === cat.muscleGroup &&
        c.id !== cat.id &&
        !direct.some((d) => d.id === c.id),
    );
    return [...direct, ...fallback].slice(0, 8);
  }, [swapExercise, fullCatalog]);

  const filteredCatalog = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    return fullCatalog
      .filter((e) => {
        if (muscleFilter !== 'All' && e.muscleGroup !== muscleFilter) return false;
        if (equipFilter !== 'All') {
          const eq = e.equipment.toLowerCase();
          if (equipFilter === 'Bodyweight') {
            if (!eq.includes('bodyweight') && !eq.includes('pull-up') && !eq.includes('band')) return false;
          } else if (!eq.includes(equipFilter.toLowerCase())) {
            return false;
          }
        }
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.muscleGroup.toLowerCase().includes(q) ||
          e.equipment.toLowerCase().includes(q) ||
          (e.aliases ?? []).some((a) => a.toLowerCase().includes(q)) ||
          (e.secondaryMuscles ?? []).some((m) => m.toLowerCase().includes(q))
        );
      })
      .slice(0, q ? 80 : 60);
  }, [fullCatalog, exerciseSearch, muscleFilter, equipFilter]);

  const updateSet = (
    exId: string,
    phase: SetPhase,
    setId: string,
    patch: Partial<ExerciseSet>,
  ) => {
    const field = phase === 'warmup' ? 'warmupSets' : phase === 'cooldown' ? 'cooldownSets' : 'workingSets';
    let triggerRest = false;

    const next = sessionExercises.map((ex) => {
      if (ex.id !== exId) return ex;
      const updated = ex[field].map((s) => {
        if (s.id !== setId) return s;
        if (phase === 'working' && patch.completed === true && !s.completed) {
          triggerRest = true;
        }
        return { ...s, ...patch };
      });
      return { ...ex, [field]: updated };
    });

    onUpdateExercises(next);
    if (triggerRest) {
      const triggeredEx = sessionExercises.find((e) => e.id === exId);
      triggerHaptic(18);
      if (!sessionRunning) onStartOrResume();
      if (liveTimersEnabled) {
        onCompleteWorkingSetTriggerRest(triggeredEx?.exerciseId);
      } else {
        onNotify('Off-hours · Rest timer paused', 'info');
      }
    }
  };

  const addSet = (exId: string, phase: SetPhase) => {
    const field = phase === 'warmup' ? 'warmupSets' : phase === 'cooldown' ? 'cooldownSets' : 'workingSets';
    const next = sessionExercises.map((ex) => {
      if (ex.id !== exId) return ex;
      const list = ex[field];
      const last = list[list.length - 1];
      const newSet: ExerciseSet = {
        id: `${exId}-${phase}-${Date.now()}`,
        phase,
        weight: last ? last.weight : phase === 'working' ? 40 : 20,
        reps: last ? last.reps : phase === 'working' ? 8 : 10,
        completed: false,
      };
      return { ...ex, [field]: [...list, newSet] };
    });
    onUpdateExercises(next);
  };

  const removeSet = (exId: string, phase: SetPhase, setId: string) => {
    const field = phase === 'warmup' ? 'warmupSets' : phase === 'cooldown' ? 'cooldownSets' : 'workingSets';
    const next = sessionExercises.map((ex) => {
      if (ex.id !== exId) return ex;
      return { ...ex, [field]: ex[field].filter((s) => s.id !== setId) };
    });
    onUpdateExercises(next);
  };

  const toggleSuperset = (index: number) => {
    const current = sessionExercises[index];
    const nextItem = sessionExercises[index + 1];
    if (!current || !nextItem) {
      onNotify('Add another exercise below to pair a superset', 'info');
      return;
    }
    const alreadyPaired =
      current.supersetGroup != null && current.supersetGroup === nextItem.supersetGroup;
    const maxGroup = Math.max(0, ...sessionExercises.map((e) => e.supersetGroup ?? 0));
    const groupId = alreadyPaired ? null : maxGroup + 1;

    const updated = sessionExercises.map((ex, i) =>
      i === index || i === index + 1 ? { ...ex, supersetGroup: groupId } : ex,
    );
    onUpdateExercises(updated);
    onNotify(alreadyPaired ? 'Superset unlinked' : `Superset ${String.fromCharCode(64 + (groupId || 1))} linked`, 'success');
  };

  const handleSwapExercise = (newItemId: string) => {
    const replacement = fullCatalog.find((e) => e.id === newItemId);
    if (!replacement || !swapTargetId) return;
    onUpdateExercises(
      sessionExercises.map((ex) =>
        ex.id === swapTargetId
          ? {
              ...ex,
              exerciseId: replacement.id,
              name: replacement.name,
              muscleGroup: replacement.muscleGroup,
            }
          : ex,
      ),
    );
    setSwapTargetId(null);
    onNotify(`Swapped to ${replacement.name}`, 'success');
  };

  const handleAddExercise = (catalogId: string) => {
    const item = fullCatalog.find((e) => e.id === catalogId);
    if (!item) return;
    const isBw = item.equipment.toLowerCase().includes('bodyweight');
    const prev = prevMap.get(item.id)?.[0];
    const defaultW = prev ? prev.weight : isBw ? 0 : settings.weightUnit === 'lb' ? 95 : 40;
    const defaultR = prev ? prev.reps : isBw ? 10 : 8;
    const exId = `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ramp = isBw ? [{ weight: 0, reps: 6 }] : generateWarmupRamp(defaultW, settings.weightUnit).slice(0, 1);
    const newEx: SessionExercise = {
      id: exId,
      exerciseId: item.id,
      name: item.name,
      muscleGroup: item.muscleGroup,
      supersetGroup: null,
      warmupSets: ramp.map((r, i) => ({
        id: `${exId}-wu-${i + 1}`,
        phase: 'warmup' as const,
        weight: r.weight,
        reps: r.reps,
        completed: false,
      })),
      workingSets: [
        { id: `${exId}-wk-1`, phase: 'working', weight: defaultW, reps: defaultR, completed: false },
        { id: `${exId}-wk-2`, phase: 'working', weight: defaultW, reps: defaultR, completed: false },
        { id: `${exId}-wk-3`, phase: 'working', weight: defaultW, reps: defaultR, completed: false },
      ],
      cooldownSets: [],
    };
    onUpdateExercises([...sessionExercises, newEx]);
    setShowAddExercise(false);
    setExerciseSearch('');
    onNotify(`Added ${item.name}`, 'success');
  };

  const handleAutoWarmupRamp = (exId: string) => {
    const target = sessionExercises.find((e) => e.id === exId);
    if (!target) return;
    const workingWeight = Math.max(0, ...target.workingSets.map((s) => s.weight));
    const ramp = generateWarmupRamp(workingWeight, settings.weightUnit);
    const next = sessionExercises.map((ex) => {
      if (ex.id !== exId) return ex;
      return {
        ...ex,
        warmupSets: ramp.map((r, i) => ({
          id: `${ex.id}-ramp-${Date.now()}-${i}`,
          phase: 'warmup' as const,
          weight: r.weight,
          reps: r.reps,
          completed: false,
        })),
      };
    });
    onUpdateExercises(next);
    setExpandedPrep((prev) => ({ ...prev, [exId]: true }));
    triggerHaptic(12);
    onNotify(`Generated ${ramp.length} warm-up ramp sets`, 'success');
  };

  const handleCreateCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customExForm.name.trim();
    if (!name) return;
    const created = onAddCustomExercise({
      name,
      muscleGroup: customExForm.muscleGroup,
      equipment: customExForm.equipment,
      mechanics: customExForm.mechanics,
      cue: customExForm.cue.trim() || 'Control the eccentric and lock in posture.',
      aliases: [],
    });
    setCustomExForm({ name: '', muscleGroup: 'Chest', equipment: 'Dumbbell', mechanics: 'compound', cue: '' });
    setShowCustomExForm(false);
    handleAddExercise(created.id);
  };

  const handleRemoveExercise = (exId: string) => {
    onUpdateExercises(sessionExercises.filter((e) => e.id !== exId));
  };

  const handleCopyRoutineCode = async (routine: RoutineTemplate) => {
    const code = encodeRoutineConfig(routine);
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`Copied ${routine.name} config`, 'success');
    } catch {
      onNotify('Clipboard unavailable · Copy manually from prompt', 'warn');
    }
  };

  const handleImportRoutine = () => {
    const decoded = decodeRoutineConfig(importCode, currentUid, currentName);
    if (!decoded) {
      onNotify('Invalid routine share code', 'warn');
      return;
    }
    onCloneRoutine(decoded);
    setImportCode('');
    setShowImport(false);
    onNotify(`Cloned ${decoded.name}`, 'success');
  };

  const stepWeight = settings.weightUnit === 'lb' ? 5 : 2.5;
  const supersetLabel = (group?: number | null) =>
    group ? `Superset ${String.fromCharCode(64 + ((group - 1) % 26) + 1)}` : null;

  return (
    <div className="space-y-6">
      {/* Hero Banner Card with generated iron plates backdrop */}
      <section className="relative overflow-hidden rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card">
        <img
          src={heroPlatesImg}
          alt="Matte black cast iron barbell plates"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0F] via-[#0A0A0F]/75 to-[#0A0A0F]/45" />

        <div className="relative p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[#8E8EA0]">
            <span>
              {settings.trainingWindow === 'morning' ? 'Morning window' : 'Evening window'}{' '}
              {settings.windowStart}–{settings.windowEnd}
            </span>
            <span className={liveTimersEnabled ? 'text-[#00E5A0] font-medium' : 'text-[#F59E0B] font-medium'}>
              {liveTimersEnabled ? 'Live rest timers on' : backfillMode ? 'Backfill mode · Timers paused' : 'Off-hours · Timers paused'}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <input
                type="text"
                aria-label="Workout title"
                value={activeTitle}
                onChange={(e) => onChangeTitle(e.target.value)}
                maxLength={64}
                className="w-full bg-transparent text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#F4F4F6] focus:outline-none border-b border-transparent focus:border-[#00E5A0]"
              />
              <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <span className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums tracking-tight text-[#F4F4F6]">
                  {formatTimer(sessionElapsedSec)}
                </span>
                <span className="font-mono text-xs sm:text-sm tabular-nums text-[#8E8EA0]">
                  {formatShortVolume(metrics.totalVolume, settings.weightUnit)} working · {metrics.workingSetsCount} sets
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {wakeLockSupported && (
                <button
                  type="button"
                  onClick={onToggleWakeLock}
                  title={wakeLockActive ? 'Screen kept awake while training' : 'Keep screen awake during session'}
                  aria-label="Toggle keep screen awake"
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    wakeLockEnabled
                      ? 'border-[#00E5A0]/55 bg-[#00E5A0]/12 text-[#00E5A0]'
                      : 'border-[#232332] bg-[#0A0A0F]/80 text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6]'
                  }`}
                >
                  <Sun className="h-4 w-4 shrink-0" />
                  <span>{wakeLockActive ? 'Awake' : 'Keep awake'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleBackfill}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  backfillMode
                    ? 'border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#F59E0B]'
                    : 'border-[#232332] bg-[#0A0A0F]/80 text-[#F4F4F6] hover:bg-[#1B1B26]'
                }`}
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>{backfillMode ? 'Backfilling' : 'Backfill'}</span>
              </button>

              {sessionRunning ? (
                <button
                  type="button"
                  onClick={onPauseSession}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#232332] bg-[#14141C] px-4 text-sm font-medium text-[#F4F4F6] hover:bg-[#1B1B26] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="h-4 w-4" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartOrResume}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00E5A0] px-4 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{sessionElapsedSec > 0 ? 'Resume' : 'Start session'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onFinishSession}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#00E5A0]/60 bg-[#00E5A0]/10 px-4 text-sm font-semibold text-[#00E5A0] hover:bg-[#00E5A0]/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                <span>Finish</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Segmented control: Active Session / Routines */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#232332] bg-[#14141C] p-1">
          <button
            type="button"
            onClick={() => setSubTab('session')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'session' ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
            }`}
          >
            Active session
          </button>
          <button
            type="button"
            onClick={() => setSubTab('routines')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'routines' ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
            }`}
          >
            Routines ({routines.length})
          </button>
        </div>

        {subTab === 'session' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSaveRoutine(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#232332] bg-[#14141C] px-3.5 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Save template</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddExercise(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1B1B26] px-3.5 text-xs font-semibold text-[#00E5A0] hover:bg-[#232332] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add exercise</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#232332] bg-[#14141C] px-3.5 text-xs font-medium text-[#00E5A0] hover:bg-[#1B1B26] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Import code</span>
          </button>
        )}
      </div>

      {/* Active Session Stacked Exercise Deck */}
      {subTab === 'session' && (
        <div className="space-y-4">
          {sessionExercises.length === 0 ? (
            <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-10 text-center">
              <p className="text-base font-semibold text-[#F4F4F6]">Your deck is empty</p>
              <p className="mt-1 text-sm text-[#8E8EA0]">Add an exercise or launch a crew routine to start logging.</p>
              <button
                type="button"
                onClick={() => setShowAddExercise(true)}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add exercise</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {sessionExercises.map((ex, idx) => {
                const prepOpen = Boolean(expandedPrep[ex.id]);
                const prepCount = ex.warmupSets.length + ex.cooldownSets.length;
                const workingDone = ex.workingSets.filter((s) => s.completed).length;
                const ssLabel = supersetLabel(ex.supersetGroup);

                const progressPct =
                  ex.workingSets.length > 0
                    ? Math.round((workingDone / ex.workingSets.length) * 100)
                    : 0;

                return (
                  <article
                    key={ex.id}
                    className={`overflow-hidden rounded-2xl border bg-[#14141C] obsidian-card transition-colors ${
                      ex.supersetGroup ? 'border-[#00E5A0]/45' : 'border-[#232332]'
                    }`}
                  >
                    {/* Whisper-thin top completion progress line */}
                    <div className="h-[2px] w-full bg-[#232332]/60">
                      <div
                        className="h-full bg-[#00E5A0] transition-[width] duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>

                    {/* Full-width Card Header — zero truncation */}
                    <div className="px-4 pt-4 pb-3.5 sm:px-5 sm:pt-5 sm:pb-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[#8E8EA0]">
                          <span className="font-mono text-[#00E5A0]/90 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true" className="text-[#232332]">/</span>
                          <span className="uppercase tracking-wider text-[10px] text-[#8E8EA0]">
                            {ex.muscleGroup}
                          </span>
                          {ssLabel && (
                            <>
                              <span aria-hidden="true" className="text-[#232332]">·</span>
                              <span className="font-semibold text-[#00E5A0]">{ssLabel}</span>
                            </>
                          )}
                        </div>
                        <span
                          className={`font-mono text-xs tabular-nums shrink-0 ${
                            workingDone === ex.workingSets.length && ex.workingSets.length > 0
                              ? 'text-[#00E5A0] font-semibold'
                              : 'text-[#8E8EA0]'
                          }`}
                        >
                          {workingDone}/{ex.workingSets.length} sets
                        </span>
                      </div>

                      <h3 className="mt-1.5 text-[17px] sm:text-lg font-semibold leading-snug tracking-tight text-[#F4F4F6] text-balance break-words">
                        {ex.name}
                      </h3>
                    </div>

                    {/* Tactile 5-action hairline toolbar */}
                    <div className="grid grid-cols-5 divide-x divide-[#232332]/70 border-t border-[#232332]/80 bg-[#0A0A0F]/45">
                      <button
                        type="button"
                        onClick={() => setGuideExercise(ex)}
                        title="Form cue & history"
                        aria-label={`Guide for ${ex.name}`}
                        className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#00E5A0] transition-colors cursor-pointer"
                      >
                        <Info className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[10px] font-medium tracking-tight">Guide</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetSet =
                            ex.workingSets.find((s) => !s.completed) ?? ex.workingSets[0];
                          setPlateTarget({
                            exId: ex.id,
                            exerciseName: ex.name,
                            initialWeight: targetSet?.weight ?? (settings.weightUnit === 'lb' ? 135 : 60),
                            setId: targetSet?.id ?? null,
                          });
                        }}
                        title="Barbell plate calculator"
                        aria-label={`Open plate calculator for ${ex.name}`}
                        className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#00E5A0] transition-colors cursor-pointer"
                      >
                        <Calculator className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[10px] font-medium tracking-tight">Plates</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSuperset(idx)}
                        title="Link superset with next exercise"
                        aria-label={`Toggle superset for ${ex.name}`}
                        className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                          ex.supersetGroup
                            ? 'bg-[#00E5A0]/12 text-[#00E5A0]'
                            : 'text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[10px] font-medium tracking-tight">
                          {ex.supersetGroup ? 'Linked' : 'Superset'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSwapTargetId(ex.id)}
                        title="Swap exercise for occupied equipment"
                        aria-label={`Swap ${ex.name}`}
                        className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[10px] font-medium tracking-tight">Swap</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveExercise(ex.id)}
                        title="Remove exercise"
                        aria-label={`Remove ${ex.name}`}
                        className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F59E0B] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[10px] font-medium tracking-tight">Remove</span>
                      </button>
                    </div>

                    {/* Separated Warm-up / Cool-down Sub-tracker */}
                    <div className="border-t border-[#232332] px-4 sm:px-5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPrep((prev) => ({ ...prev, [ex.id]: !prev[ex.id] }))
                        }
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
                      >
                        <span className="min-w-0 leading-snug">
                          Warm-up &amp; cool-down ({prepCount})
                          <span className="ml-1.5 hidden sm:inline text-[#8E8EA0]/70">· Excluded from volume</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-[#8E8EA0]/70 sm:hidden">Excluded</span>
                          {prepOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0" />
                          )}
                        </span>
                      </button>

                      {prepOpen && (
                        <div className="pb-4 space-y-3">
                          <button
                            type="button"
                            onClick={() => handleAutoWarmupRamp(ex.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#00E5A0]/40 bg-[#00E5A0]/10 px-3 text-xs font-medium text-[#00E5A0] hover:bg-[#00E5A0]/20 cursor-pointer"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            <span>Auto warm-up ramp (40% · 60% · 80%)</span>
                          </button>

                          {(['warmup', 'cooldown'] as const).map((phase) => {
                            const sets = phase === 'warmup' ? ex.warmupSets : ex.cooldownSets;
                            return (
                              <div key={phase} className="space-y-2">
                                <div className="flex items-center justify-between text-xs text-[#8E8EA0]">
                                  <span className="capitalize">{phase === 'warmup' ? 'Warm-up prep' : 'Cool-down recovery'}</span>
                                  <button
                                    type="button"
                                    onClick={() => addSet(ex.id, phase)}
                                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#00E5A0] hover:underline cursor-pointer"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>Add</span>
                                  </button>
                                </div>
                                {sets.length === 0 ? (
                                  <p className="text-xs text-[#8E8EA0]/70">No {phase} sets added.</p>
                                ) : (
                                  sets.map((s, si) => (
                                    <SetRow
                                      key={s.id}
                                      indexLabel={phase === 'warmup' ? `W${si + 1}` : `C${si + 1}`}
                                      set={s}
                                      unit={settings.weightUnit}
                                      stepWeight={stepWeight}
                                      onChange={(patch) => updateSet(ex.id, phase, s.id, patch)}
                                      onRemove={() => removeSet(ex.id, phase, s.id)}
                                      subtle
                                    />
                                  ))
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Working Sets */}
                    <div className="border-t border-[#232332] p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-medium text-[#8E8EA0]">
                        <span>Working sets ({settings.weightUnit})</span>
                        <span>Reps · Done</span>
                      </div>
                      {ex.workingSets.map((s, si) => (
                        <SetRow
                          key={s.id}
                          indexLabel={`${si + 1}`}
                          set={s}
                          unit={settings.weightUnit}
                          stepWeight={stepWeight}
                          prevTarget={prevMap.get(ex.exerciseId)?.[si]}
                          onChange={(patch) => updateSet(ex.id, 'working', s.id, patch)}
                          onRemove={
                            ex.workingSets.length > 1
                              ? () => removeSet(ex.id, 'working', s.id)
                              : undefined
                          }
                        />
                      ))}

                      <button
                        type="button"
                        onClick={() => addSet(ex.id, 'working')}
                        className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#232332] text-xs font-medium text-[#8E8EA0] hover:border-[#00E5A0]/50 hover:text-[#F4F4F6] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Add working set</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Routines Library & One-Tap Crew Clone */}
      {subTab === 'routines' && (
        <div className="space-y-4">
          {showImport && (
            <div className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F4F4F6]">Clone shared routine</h3>
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                rows={3}
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="Paste IRONCREW_R1:... config shared by a crew member"
                className="w-full rounded-xl border border-[#232332] bg-[#0A0A0F] p-3 font-mono text-xs text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleImportRoutine}
                className="min-h-[44px] rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] cursor-pointer"
              >
                Clone into my routines
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {routines.map((rt) => (
              <article
                key={rt.id}
                className="flex flex-col justify-between rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 text-xs text-[#8E8EA0]">
                    <span className="min-w-0 leading-snug">{rt.focus}</span>
                    <span className="font-mono tabular-nums shrink-0">{rt.cloneCount} clones</span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold leading-snug text-[#F4F4F6]">{rt.name}</h3>
                  <ul className="mt-4 divide-y divide-[#232332] border-t border-[#232332]">
                    {rt.exercises.map((ex, i) => (
                      <li key={`${rt.id}-${i}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                        <span className="min-w-0 leading-snug text-[#F4F4F6]">{ex.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#8E8EA0] shrink-0">
                          {ex.workingCount}×{ex.defaultReps}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 flex items-center gap-2 pt-3 border-t border-[#232332]">
                  <button
                    type="button"
                    onClick={() => {
                      onStartRoutine(rt);
                      setSubTab('session');
                    }}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#00E5A0] px-4 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Load</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyRoutineCode(rt)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#232332] px-3.5 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Floating Emerald Rest Timer (automatically hidden outside window or backfill mode) */}
      {restRemainingSec !== null && liveTimersEnabled && (
        <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[368px] z-40 overflow-hidden rounded-2xl border border-[#00E5A0]/50 bg-[#14141C] obsidian-card shadow-2xl animate-sheet-in">
          <div className="h-1 w-full bg-[#232332]">
            <div
              className="h-full bg-[#00E5A0] transition-[width] duration-300"
              style={{
                width: `${Math.max(0, Math.min(100, (restRemainingSec / Math.max(1, restTotalSec)) * 100))}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 p-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#00E5A0]">Rest timer</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#F4F4F6]">
                {formatRestClock(restRemainingSec)}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleRestMute}
                aria-label={restSoundMuted ? 'Unmute rest chime' : 'Mute rest chime'}
                title={restSoundMuted ? 'Chime muted' : 'Chime enabled'}
                className={`inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[#232332] bg-[#0A0A0F] hover:bg-[#1B1B26] cursor-pointer ${
                  restSoundMuted ? 'text-[#8E8EA0]' : 'text-[#00E5A0]'
                }`}
              >
                {restSoundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onAdjustRest(-15)}
                className="min-h-[42px] rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => onAdjustRest(15)}
                className="min-h-[42px] rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={onDismissRest}
                aria-label="Skip rest timer"
                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#00E5A0] text-[#0A0A0F] cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Swap Sheet */}
      {swapExercise && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-[#F4F4F6]">Swap exercise</h3>
                <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0]">
                  Equipment busy? Replace {swapExercise.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTargetId(null)}
                aria-label="Close swap dialog"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-[#232332]">
              {swapOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSwapExercise(opt.id)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-[#1B1B26] rounded-xl px-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-[#F4F4F6]">{opt.name}</p>
                    <p className="mt-0.5 text-xs text-[#8E8EA0]">{opt.muscleGroup} · {opt.equipment}</p>
                  </div>
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#00E5A0]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Exercise Guide & History Peek Sheet */}
      {guideExercise && (() => {
        const meta = fullCatalog.find((c) => c.id === guideExercise.exerciseId);
        const recentSets = prevMap.get(guideExercise.exerciseId) ?? [];
        const smartSec = getSmartRestSeconds(meta, settings.restSeconds, settings.smartRestEnabled !== false);
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 animate-sheet-in space-y-4">
              <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-snug text-[#00E5A0]">
                    {meta?.muscleGroup ?? guideExercise.muscleGroup} · {meta?.equipment ?? 'Gym'} · {meta?.mechanics ?? 'compound'}
                  </p>
                  <h3 className="mt-1 text-lg font-bold leading-snug text-[#F4F4F6]">{guideExercise.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideExercise(null)}
                  aria-label="Close exercise guide"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5 space-y-2 text-sm">
                <p className="text-xs font-medium text-[#8E8EA0]">Form cue</p>
                <p className="leading-relaxed text-[#F4F4F6]">
                  {meta?.cue || 'Brace core, control the lowering phase, and keep steady joint alignment.'}
                </p>
                {meta?.secondaryMuscles && meta.secondaryMuscles.length > 0 && (
                  <p className="pt-1 text-xs text-[#8E8EA0]">
                    Secondary: <span className="text-[#F4F4F6]">{meta.secondaryMuscles.join(', ')}</span>
                  </p>
                )}
                <p className="text-xs text-[#8E8EA0]">
                  Smart rest timer: <span className="font-mono text-[#00E5A0]">{smartSec}s</span>
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#8E8EA0] mb-2">Previous working sets</p>
                {recentSets.length === 0 ? (
                  <p className="text-xs text-[#8E8EA0]">No logged history for this movement yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {recentSets.map((s, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-[#232332] bg-[#0A0A0F] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F6]"
                      >
                        #{idx + 1}: {s.weight} {settings.weightUnit} × {s.reps}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add Exercise Sheet (246+ openGym-inspired catalog + filters + custom) */}
      {showAddExercise && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-[#F4F4F6]">Exercise Library</h3>
                <p className="text-xs text-[#8E8EA0] font-mono tabular-nums">
                  {fullCatalog.length} movements · Gym &amp; bodyweight offline
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCustomExForm((v) => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#00E5A0]/45 bg-[#00E5A0]/10 px-2.5 text-xs font-medium text-[#00E5A0] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Custom</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddExercise(false)}
                  aria-label="Close exercise library"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {showCustomExForm && (
              <form
                onSubmit={handleCreateCustomExercise}
                className="mt-3 rounded-xl border border-[#00E5A0]/35 bg-[#0A0A0F] p-3.5 space-y-2.5"
              >
                <input
                  type="text"
                  required
                  value={customExForm.name}
                  onChange={(e) => setCustomExForm({ ...customExForm, name: e.target.value })}
                  placeholder="Movement name (e.g. Ring Archer Push-Up)"
                  className="min-h-[40px] w-full rounded-lg border border-[#232332] bg-[#14141C] px-3 text-sm text-[#F4F4F6]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={customExForm.muscleGroup}
                    onChange={(e) => setCustomExForm({ ...customExForm, muscleGroup: e.target.value as MuscleGroup })}
                    className="min-h-[38px] rounded-lg border border-[#232332] bg-[#14141C] px-2 text-xs text-[#F4F4F6]"
                  >
                    {(['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'] as MuscleGroup[]).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={customExForm.equipment}
                    onChange={(e) => setCustomExForm({ ...customExForm, equipment: e.target.value })}
                    className="min-h-[38px] rounded-lg border border-[#232332] bg-[#14141C] px-2 text-xs text-[#F4F4F6]"
                  >
                    {['Bodyweight', 'Barbell', 'Dumbbell', 'Cable', 'Machine', 'Kettlebell'].map((eq) => (
                      <option key={eq} value={eq}>{eq}</option>
                    ))}
                  </select>
                  <select
                    value={customExForm.mechanics}
                    onChange={(e) => setCustomExForm({ ...customExForm, mechanics: e.target.value as 'compound' | 'isolation' })}
                    className="min-h-[38px] rounded-lg border border-[#232332] bg-[#14141C] px-2 text-xs text-[#F4F4F6]"
                  >
                    <option value="compound">Compound</option>
                    <option value="isolation">Isolation</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={customExForm.cue}
                  onChange={(e) => setCustomExForm({ ...customExForm, cue: e.target.value })}
                  placeholder="Optional 1-line form cue"
                  className="min-h-[38px] w-full rounded-lg border border-[#232332] bg-[#14141C] px-3 text-xs text-[#F4F4F6]"
                />
                <button
                  type="submit"
                  className="min-h-[38px] w-full rounded-lg bg-[#00E5A0] text-xs font-semibold text-[#0A0A0F] cursor-pointer"
                >
                  Save &amp; add to session
                </button>
              </form>
            )}

            <input
              type="search"
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Search movement, alias (e.g. RDL, OHP), or muscle..."
              className="mt-3 min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
            />

            <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar shrink-0">
              {MUSCLE_FILTERS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMuscleFilter(m)}
                  className={`min-h-[30px] shrink-0 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                    muscleFilter === m
                      ? 'border-[#00E5A0]/60 bg-[#00E5A0]/12 text-[#00E5A0]'
                      : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar shrink-0">
              {EQUIP_FILTERS.map((eq) => (
                <button
                  key={eq}
                  type="button"
                  onClick={() => setEquipFilter(eq)}
                  className={`min-h-[28px] shrink-0 rounded-lg border px-2.5 text-[11px] font-medium cursor-pointer ${
                    equipFilter === eq
                      ? 'border-[#F4F4F6]/40 bg-[#1B1B26] text-[#F4F4F6]'
                      : 'border-[#232332] bg-[#0A0A0F] text-[#8E8EA0]'
                  }`}
                >
                  {eq === 'Bodyweight' ? 'Bodyweight / Travel' : eq}
                </button>
              ))}
            </div>

            <div className="mt-2.5 flex-1 overflow-y-auto divide-y divide-[#232332]">
              {filteredCatalog.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#8E8EA0]">
                  No exercises match those filters.
                </p>
              ) : (
                filteredCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddExercise(item.id)}
                    className="flex min-h-[58px] w-full items-center justify-between gap-3 px-2 py-2 text-left hover:bg-[#1B1B26] rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-[#F4F4F6]">{item.name}</p>
                      <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0]">
                        {item.muscleGroup} · {item.equipment}
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-[#00E5A0]" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Routine Modal */}
      {showSaveRoutine && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 animate-sheet-in">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Save as crew routine</h3>
            <p className="mt-1 text-xs text-[#8E8EA0]">Packages your active exercises for one-tap cloning.</p>
            <div className="mt-4 space-y-3">
              <input
                type="text"
                maxLength={64}
                value={newRoutineName}
                onChange={(e) => setNewRoutineName(e.target.value)}
                placeholder="Routine name (e.g. Upper Volume)"
                className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
              />
              <input
                type="text"
                maxLength={48}
                value={newRoutineFocus}
                onChange={(e) => setNewRoutineFocus(e.target.value)}
                placeholder="Focus (e.g. Chest · Back)"
                className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] focus:border-[#00E5A0] focus:outline-none"
              />
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowSaveRoutine(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#232332] text-sm text-[#8E8EA0] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const name = newRoutineName.trim() || activeTitle;
                  onSaveAsRoutine(name, newRoutineFocus.trim() || 'Custom Split');
                  setNewRoutineName('');
                  setNewRoutineFocus('');
                  setShowSaveRoutine(false);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] cursor-pointer"
              >
                Save routine
              </button>
            </div>
          </div>
        </div>
      )}

      <PlateCalculatorModal
        open={Boolean(plateTarget)}
        onClose={() => setPlateTarget(null)}
        initialWeight={plateTarget?.initialWeight ?? (settings.weightUnit === 'lb' ? 135 : 60)}
        unit={settings.weightUnit}
        exerciseName={plateTarget?.exerciseName}
        onApplyWeight={(weight) => {
          if (!plateTarget) return;
          const next = sessionExercises.map((ex) => {
            if (ex.id !== plateTarget.exId) return ex;
            return {
              ...ex,
              workingSets: ex.workingSets.map((s) =>
                s.id === plateTarget.setId || !s.completed ? { ...s, weight } : s,
              ),
            };
          });
          onUpdateExercises(next);
          onNotify(`Set ${weight} ${settings.weightUnit} on ${plateTarget.exerciseName}`, 'success');
        }}
      />
    </div>
  );
};

interface SetRowProps {
  indexLabel: string;
  set: ExerciseSet;
  unit: 'kg' | 'lb';
  stepWeight: number;
  subtle?: boolean;
  prevTarget?: { weight: number; reps: number };
  onChange: (patch: Partial<ExerciseSet>) => void;
  onRemove?: () => void;
}

const SetRow: React.FC<SetRowProps> = ({
  indexLabel,
  set,
  unit,
  stepWeight,
  subtle,
  prevTarget,
  onChange,
  onRemove,
}) => {
  const nudge = prevTarget ? getOverloadNudge(prevTarget, unit) : null;
  return (
    <div
      className={`rounded-xl px-1.5 py-1 transition-colors ${
        set.completed ? 'bg-[#00E5A0]/8' : subtle ? 'bg-[#0A0A0F]/60' : 'bg-[#0A0A0F]'
      }`}
    >
      <div className="flex items-center justify-between gap-1 sm:gap-2">
        <span className="w-6 text-center font-mono text-xs font-medium tabular-nums text-[#8E8EA0] shrink-0">
          {indexLabel}
        </span>

        {/* Weight Stepper */}
        <div className="flex items-center min-w-0">
          <button
            type="button"
            onClick={() => onChange({ weight: Math.max(0, Math.round((set.weight - stepWeight) * 10) / 10) })}
            aria-label="Decrease weight"
            className="inline-flex h-10 w-8 sm:w-9 items-center justify-center rounded-lg text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            step={stepWeight}
            min={0}
            aria-label="Weight"
            value={set.weight}
            onChange={(e) => onChange({ weight: Math.max(0, Number(e.target.value) || 0) })}
            className="w-11 sm:w-12 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-[#F4F4F6] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onChange({ weight: Math.round((set.weight + stepWeight) * 10) / 10 })}
            aria-label="Increase weight"
            className="inline-flex h-10 w-8 sm:w-9 items-center justify-center rounded-lg text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Reps Stepper */}
        <div className="flex items-center min-w-0">
          <button
            type="button"
            onClick={() => onChange({ reps: Math.max(0, set.reps - 1) })}
            aria-label="Decrease reps"
            className="inline-flex h-10 w-7 sm:w-8 items-center justify-center rounded-lg text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            min={0}
            aria-label="Reps"
            value={set.reps}
            onChange={(e) => onChange({ reps: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
            className="w-8 sm:w-9 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-[#F4F4F6] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onChange({ reps: set.reps + 1 })}
            aria-label="Increase reps"
            className="inline-flex h-10 w-7 sm:w-8 items-center justify-center rounded-lg text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="Remove set"
              className="hidden sm:inline-flex h-9 w-8 items-center justify-center rounded-lg text-[#8E8EA0]/60 hover:text-[#F59E0B] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onChange({ completed: !set.completed })}
            aria-label={set.completed ? 'Mark incomplete' : 'Complete set'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              set.completed
                ? 'bg-[#00E5A0] text-[#0A0A0F]'
                : 'border border-[#232332] bg-[#14141C] text-[#8E8EA0] hover:border-[#00E5A0]/50 hover:text-[#F4F4F6]'
            }`}
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {nudge && (
        <div className="mt-0.5 flex items-center justify-between px-2 pb-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onChange({ weight: nudge.weight, reps: nudge.reps });
            }}
            className="font-mono text-[11px] tabular-nums text-[#8E8EA0] hover:text-[#00E5A0] transition-colors cursor-pointer text-left"
          >
            {nudge.text}
          </button>
        </div>
      )}
    </div>
  );
};
