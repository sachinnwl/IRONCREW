import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BedDouble,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Footprints,
  Info,
  Layers,
  LayoutList,
  Link2,
  Minus,
  Pause,
  Pencil,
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
  generateCooldownWeight,
  generateWarmupRamp,
  getOverloadNudge,
  getPreviousSessionMap,
  getSmartRestSeconds,
  isWithinTrainingWindow,
  matchesMultiWordQuery,
  roundToGymWeight,
} from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';
import { decodeRoutineConfig, encodeRoutineConfig } from '../lib/routineShare';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { RoutineEditorModal } from './RoutineEditorModal';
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
  onUpdateRoutine: (updated: RoutineTemplate, saveAsCopy: boolean) => Promise<void> | void;
  onDeleteRoutine: (routine: RoutineTemplate) => Promise<void> | void;
  inCrew: boolean;
  isCrewOwner: boolean;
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
  onOpenRunTracker?: () => void;
  isRestDayToday?: boolean;
  hasRealWorkoutToday?: boolean;
  onToggleRestDay?: () => void;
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
  onUpdateRoutine,
  onDeleteRoutine,
  inCrew,
  isCrewOwner,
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
  onOpenRunTracker,
  isRestDayToday = false,
  hasRealWorkoutToday = false,
  onToggleRestDay,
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
  const [saveMode, setSaveMode] = useState<'new' | 'replace'>('new');
  const [replaceRoutineId, setReplaceRoutineId] = useState<string>('');
  const [newRoutineName, setNewRoutineName] = useState('');
  const [newRoutineFocus, setNewRoutineFocus] = useState('');
  const [importCode, setImportCode] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<RoutineTemplate | null>(null);
  const [deleteRoutineTarget, setDeleteRoutineTarget] = useState<RoutineTemplate | null>(null);
  const [deletingRoutine, setDeletingRoutine] = useState(false);

  const [viewMode, setViewMode] = useState<'deck' | 'list'>(() => {
    try {
      return localStorage.getItem('ironcrew_train_view_mode') === 'list' ? 'list' : 'deck';
    } catch {
      return 'deck';
    }
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [completingExId, setCompletingExId] = useState<string | null>(null);
  const [pendingNextIndex, setPendingNextIndex] = useState<number | null>(null);
  const deckScrollRef = useRef<HTMLDivElement | null>(null);
  const railScrollRef = useRef<HTMLDivElement | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef(false);

  const [routineViewMode, setRoutineViewMode] = useState<'deck' | 'list'>(() => {
    try {
      return localStorage.getItem('ironcrew_routine_view_mode') === 'list' ? 'list' : 'deck';
    } catch {
      return 'deck';
    }
  });
  const [routineIndex, setRoutineIndex] = useState(0);
  const routineDeckScrollRef = useRef<HTMLDivElement | null>(null);
  const routineRailScrollRef = useRef<HTMLDivElement | null>(null);
  const routineProgrammaticRef = useRef(false);

  const setAndPersistViewMode = (mode: 'deck' | 'list') => {
    setViewMode(mode);
    try {
      localStorage.setItem('ironcrew_train_view_mode', mode);
    } catch {
      // ignore storage quota
    }
  };

  const setAndPersistRoutineViewMode = (mode: 'deck' | 'list') => {
    setRoutineViewMode(mode);
    try {
      localStorage.setItem('ironcrew_routine_view_mode', mode);
    } catch {
      // ignore storage quota
    }
  };

  const scrollRoutineDeckToIndex = useCallback((idx: number, smooth = true) => {
    const container = routineDeckScrollRef.current;
    if (!container) return;
    const child = container.children[idx] as HTMLElement | undefined;
    if (!child) return;
    routineProgrammaticRef.current = true;
    const left = Math.max(0, child.offsetLeft - container.offsetLeft - (container.clientWidth - child.clientWidth) / 2);
    container.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
    window.setTimeout(() => {
      routineProgrammaticRef.current = false;
    }, smooth ? 420 : 60);
  }, []);

  const jumpToRoutine = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(routines.length - 1, idx));
      setRoutineIndex(clamped);
      scrollRoutineDeckToIndex(clamped, true);
      const rail = routineRailScrollRef.current;
      const pill = rail?.children[clamped] as HTMLElement | undefined;
      if (pill && typeof pill.scrollIntoView === 'function') {
        pill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    },
    [routines.length, scrollRoutineDeckToIndex],
  );

  const handleRoutineDeckScroll = useCallback(() => {
    if (routineProgrammaticRef.current) return;
    const container = routineDeckScrollRef.current;
    if (!container) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < container.children.length; i += 1) {
      const child = container.children[i] as HTMLElement;
      const childCenter = child.offsetLeft - container.offsetLeft + child.clientWidth / 2;
      const dist = Math.abs(childCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setRoutineIndex((prev) => (prev === bestIdx ? prev : bestIdx));
  }, []);

  useEffect(() => {
    if (routines.length === 0) {
      setRoutineIndex(0);
    } else if (routineIndex >= routines.length) {
      setRoutineIndex(routines.length - 1);
    }
  }, [routines.length, routineIndex]);

  const cancelAutoAdvance = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setCompletingExId(null);
    setPendingNextIndex(null);
  }, []);

  useEffect(() => () => cancelAutoAdvance(), [cancelAutoAdvance]);

  useEffect(() => {
    if (sessionExercises.length === 0) {
      setActiveIndex(0);
      cancelAutoAdvance();
      return;
    }
    if (activeIndex >= sessionExercises.length) {
      setActiveIndex(sessionExercises.length - 1);
    }
  }, [sessionExercises.length, activeIndex, cancelAutoAdvance]);

  const scrollDeckToIndex = useCallback((idx: number, smooth = true) => {
    const container = deckScrollRef.current;
    if (!container) return;
    const child = container.children[idx] as HTMLElement | undefined;
    if (!child) return;
    programmaticScrollRef.current = true;
    const left = Math.max(0, child.offsetLeft - container.offsetLeft - (container.clientWidth - child.clientWidth) / 2);
    container.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
    window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, smooth ? 420 : 60);
  }, []);

  const jumpToCard = useCallback(
    (idx: number, cancelTimer = true) => {
      if (sessionExercises.length === 0) return;
      const clamped = Math.max(0, Math.min(sessionExercises.length - 1, idx));
      if (cancelTimer) cancelAutoAdvance();
      setActiveIndex(clamped);
      scrollDeckToIndex(clamped, true);
    },
    [sessionExercises.length, cancelAutoAdvance, scrollDeckToIndex],
  );

  // Keep active rail pill scrolled into view
  useEffect(() => {
    if (viewMode !== 'deck' || subTab !== 'session') return;
    const rail = railScrollRef.current;
    if (!rail) return;
    const chip = rail.children[activeIndex] as HTMLElement | undefined;
    if (!chip) return;
    const chipLeft = chip.offsetLeft;
    const chipRight = chipLeft + chip.offsetWidth;
    if (chipLeft < rail.scrollLeft + 12) {
      rail.scrollTo({ left: Math.max(0, chipLeft - 12), behavior: 'smooth' });
    } else if (chipRight > rail.scrollLeft + rail.clientWidth - 12) {
      rail.scrollTo({ left: chipRight - rail.clientWidth + 12, behavior: 'smooth' });
    }
  }, [activeIndex, viewMode, subTab]);

  // Sync scroll position when switching back into deck mode
  useEffect(() => {
    if (viewMode === 'deck' && subTab === 'session') {
      const id = window.requestAnimationFrame(() => scrollDeckToIndex(activeIndex, false));
      return () => window.cancelAnimationFrame(id);
    }
  }, [viewMode, subTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard arrow navigation for desktop deck users
  useEffect(() => {
    if (viewMode !== 'deck' || subTab !== 'session' || sessionExercises.length <= 1) return;
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        swapTargetId ||
        guideExercise ||
        plateTarget ||
        showAddExercise ||
        showSaveRoutine ||
        editingRoutine ||
        deleteRoutineTarget
      ) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToCard(activeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToCard(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    viewMode,
    subTab,
    sessionExercises.length,
    activeIndex,
    jumpToCard,
    swapTargetId,
    guideExercise,
    plateTarget,
    showAddExercise,
    showSaveRoutine,
    editingRoutine,
    deleteRoutineTarget,
  ]);

  const handleDeckScroll = () => {
    if (programmaticScrollRef.current) return;
    const container = deckScrollRef.current;
    if (!container || container.children.length === 0) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;
    for (let i = 0; i < container.children.length; i++) {
      const el = container.children[i] as HTMLElement;
      const elCenter = el.offsetLeft - container.offsetLeft + el.clientWidth / 2;
      const dist = Math.abs(elCenter - center);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    if (closestIdx !== activeIndex) {
      setActiveIndex(closestIdx);
    }
  };

  const completedExercisesCount = useMemo(
    () =>
      sessionExercises.filter(
        (ex) => ex.workingSets.length > 0 && ex.workingSets.every((s) => s.completed),
      ).length,
    [sessionExercises],
  );
  const allExercisesDone =
    sessionExercises.length > 0 && completedExercisesCount === sessionExercises.length;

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
        if (!exerciseSearch.trim()) return true;
        return matchesMultiWordQuery(
          exerciseSearch,
          e.name,
          e.muscleGroup,
          e.equipment,
          ...(e.aliases ?? []),
          ...(e.secondaryMuscles ?? []),
        );
      })
      .slice(0, 250);
  }, [fullCatalog, exerciseSearch, muscleFilter, equipFilter]);

  const updateSet = (
    exId: string,
    phase: SetPhase,
    setId: string,
    patch: Partial<ExerciseSet>,
  ) => {
    const field = phase === 'warmup' ? 'warmupSets' : phase === 'cooldown' ? 'cooldownSets' : 'workingSets';
    let triggerRest = false;
    const prevEx = sessionExercises.find((e) => e.id === exId);
    const wasAllWorkingDone = Boolean(
      prevEx && prevEx.workingSets.length > 0 && prevEx.workingSets.every((s) => s.completed),
    );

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

    // If user unchecked a set on the completing card, cancel auto-advance
    if (phase === 'working' && patch.completed === false && completingExId === exId) {
      cancelAutoAdvance();
    }

    if (triggerRest) {
      const triggeredIdx = next.findIndex((e) => e.id === exId);
      const updatedEx = next[triggeredIdx];
      const nowAllWorkingDone = Boolean(
        updatedEx && updatedEx.workingSets.length > 0 && updatedEx.workingSets.every((s) => s.completed),
      );
      triggerHaptic(nowAllWorkingDone && !wasAllWorkingDone ? 32 : 18);
      if (!sessionRunning) onStartOrResume();
      if (liveTimersEnabled) {
        onCompleteWorkingSetTriggerRest(updatedEx?.exerciseId);
      }

      // Trigger punchy done stamp & ~1s auto-advance in deck mode when last working set finishes
      if (nowAllWorkingDone && !wasAllWorkingDone && viewMode === 'deck') {
        cancelAutoAdvance();
        let nextIncomplete = -1;
        for (let offset = 1; offset < next.length; offset++) {
          const candidateIdx = (triggeredIdx + offset) % next.length;
          const candidate = next[candidateIdx];
          if (candidate.workingSets.some((s) => !s.completed)) {
            nextIncomplete = candidateIdx;
            break;
          }
        }
        setCompletingExId(exId);
        setPendingNextIndex(nextIncomplete >= 0 ? nextIncomplete : null);

        if (nextIncomplete >= 0) {
          advanceTimerRef.current = window.setTimeout(() => {
            setActiveIndex(nextIncomplete);
            scrollDeckToIndex(nextIncomplete, true);
            setPendingNextIndex(null);
            settleTimerRef.current = window.setTimeout(() => {
              setCompletingExId(null);
              settleTimerRef.current = null;
            }, 340);
            advanceTimerRef.current = null;
          }, 980);
        } else {
          // Final exercise finished — celebrate briefly then reveal completion banner
          advanceTimerRef.current = window.setTimeout(() => {
            setCompletingExId(null);
            setPendingNextIndex(null);
            onNotify('All exercises complete · Ready to finish', 'success');
            advanceTimerRef.current = null;
          }, 980);
        }
      }
    }
  };

  const addSet = (exId: string, phase: SetPhase) => {
    const field = phase === 'warmup' ? 'warmupSets' : phase === 'cooldown' ? 'cooldownSets' : 'workingSets';
    const next = sessionExercises.map((ex) => {
      if (ex.id !== exId) return ex;
      const list = ex[field];
      const last = list[list.length - 1];
      const catalogItem = fullCatalog.find((c) => c.id === ex.exerciseId);
      const equipment = catalogItem?.equipment;
      const isBw = Boolean(equipment?.toLowerCase().includes('bodyweight'));
      const topWorkingWeight = Math.max(0, ...ex.workingSets.map((s) => s.weight));

      let defaultWeight = 0;
      if (last) {
        defaultWeight = last.weight;
      } else if (phase === 'working') {
        defaultWeight = isBw ? 0 : settings.weightUnit === 'lb' ? 45 : 20;
      } else if (phase === 'warmup') {
        defaultWeight = isBw || topWorkingWeight <= 0
          ? 0
          : generateWarmupRamp(topWorkingWeight, settings.weightUnit, equipment)[0]?.weight ?? 0;
      } else {
        defaultWeight = isBw || topWorkingWeight <= 0
          ? 0
          : generateCooldownWeight(topWorkingWeight, settings.weightUnit, equipment);
      }

      const newSet: ExerciseSet = {
        id: `${exId}-${phase}-${Date.now()}`,
        phase,
        weight: defaultWeight,
        reps: last ? last.reps : phase === 'working' ? 8 : phase === 'cooldown' ? 12 : 10,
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
    const defaultW = prev
      ? prev.weight
      : isBw
        ? 0
        : roundToGymWeight(
            settings.weightUnit === 'lb'
              ? item.mechanics === 'compound' ? 95 : 25
              : item.mechanics === 'compound' ? 40 : 12.5,
            settings.weightUnit,
            item.equipment,
          );
    const defaultR = prev ? prev.reps : isBw ? 10 : item.mechanics === 'compound' ? 8 : 12;
    const exId = `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ramp = isBw
      ? [{ weight: 0, reps: 6 }]
      : generateWarmupRamp(defaultW, settings.weightUnit, item.equipment).slice(0, 1);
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
    const nextList = [...sessionExercises, newEx];
    onUpdateExercises(nextList);
    setShowAddExercise(false);
    setExerciseSearch('');
    onNotify(`Added ${item.name}`, 'success');
    if (viewMode === 'deck') {
      const targetIdx = nextList.length - 1;
      window.requestAnimationFrame(() => jumpToCard(targetIdx));
    }
  };

  const handleAutoWarmupRamp = (exId: string) => {
    const target = sessionExercises.find((e) => e.id === exId);
    if (!target) return;
    const catalogItem = fullCatalog.find((c) => c.id === target.exerciseId);
    const workingWeight = Math.max(0, ...target.workingSets.map((s) => s.weight));
    const ramp = generateWarmupRamp(workingWeight, settings.weightUnit, catalogItem?.equipment);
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
    cancelAutoAdvance();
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
      <section className="relative overflow-hidden rounded-2xl border border-hairline bg-surface obsidian-card">
        <img
          src={heroPlatesImg}
          alt="Matte black cast iron barbell plates"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/80 to-canvas/50" />

        <div className="relative p-4 sm:p-5 space-y-3">
          {backfillMode && (
            <div className="flex items-center">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-accent/12 px-2.5 py-1 text-[11px] font-semibold text-amber-accent">
                Backfill mode · Timers paused
              </span>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1 space-y-0.5">
              <input
                type="text"
                aria-label="Workout title"
                value={activeTitle}
                onChange={(e) => onChangeTitle(e.target.value)}
                maxLength={64}
                className="w-full bg-transparent text-xl sm:text-3xl font-bold tracking-tight leading-tight text-ink focus:outline-none border-b border-transparent focus:border-emerald-accent"
              />
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="font-mono text-2xl sm:text-4xl font-semibold tabular-nums tracking-tight text-ink">
                  {formatTimer(sessionElapsedSec)}
                </span>
                <span className="text-xs sm:text-sm font-medium tabular-nums text-ink-muted">
                  {formatShortVolume(metrics.totalVolume, settings.weightUnit)} working · {metrics.workingSetsCount} sets
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:items-end shrink-0">
              {/* Primary action pair — crisp equal columns on mobile */}
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                {sessionRunning ? (
                  <button
                    type="button"
                    onClick={onPauseSession}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-raised whitespace-nowrap cursor-pointer"
                  >
                    <Pause className="h-4 w-4" />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartOrResume}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover shadow-[0_6px_20px_rgba(0,229,160,0.25)] whitespace-nowrap transition-all cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>{sessionElapsedSec > 0 ? 'Resume' : 'Start session'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onFinishSession}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-accent/55 bg-emerald-accent/12 px-4 text-sm font-semibold text-emerald-accent hover:bg-emerald-accent/20 whitespace-nowrap cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>Finish</span>
                </button>
              </div>

              {/* Compact secondary utility controls */}
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                {wakeLockSupported && (
                  <button
                    type="button"
                    onClick={onToggleWakeLock}
                    title={wakeLockActive ? 'Screen kept awake while training' : 'Keep screen awake during session'}
                    aria-label="Toggle keep screen awake"
                    className={`inline-flex min-h-[38px] sm:flex-none items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      wakeLockEnabled
                        ? 'border-emerald-accent/45 bg-emerald-accent/10 text-emerald-accent'
                        : 'border-hairline bg-canvas/75 text-ink-muted hover:bg-surface-raised hover:text-ink'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5 shrink-0" />
                    <span>{wakeLockActive ? 'Awake' : 'Keep awake'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleBackfill}
                  className={`inline-flex min-h-[38px] sm:flex-none items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    backfillMode
                      ? 'border-amber-accent/60 bg-amber-accent/15 text-amber-accent'
                      : 'border-hairline bg-canvas/75 text-ink-soft hover:bg-surface-raised'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>{backfillMode ? 'Backfilling' : 'Backfill'}</span>
                </button>

                {onOpenRunTracker && (
                  <button
                    type="button"
                    onClick={onOpenRunTracker}
                    className="inline-flex min-h-[38px] sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-emerald-accent/40 bg-emerald-accent/12 px-3 text-xs font-semibold text-emerald-accent transition-colors hover:bg-emerald-accent/20 whitespace-nowrap cursor-pointer"
                  >
                    <Footprints className="h-3.5 w-3.5 shrink-0" />
                    <span>Walk / Run</span>
                  </button>
                )}

                {onToggleRestDay && !hasRealWorkoutToday && (
                  <button
                    type="button"
                    onClick={onToggleRestDay}
                    aria-pressed={isRestDayToday}
                    title={
                      isRestDayToday
                        ? 'Rest day active — tap to resume training'
                        : 'Sick or resting? Auto-complete workout & keep your streak alive'
                    }
                    className={`inline-flex min-h-[38px] sm:flex-none items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isRestDayToday
                        ? 'border-amber-accent/55 bg-amber-accent/15 text-amber-accent hover:bg-amber-accent/20'
                        : 'border-hairline bg-canvas/75 text-ink-soft hover:bg-surface-raised hover:text-ink'
                    }`}
                  >
                    <BedDouble className="h-3.5 w-3.5 shrink-0" />
                    <span>{isRestDayToday ? 'Rest Active' : 'Rest Day'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {isRestDayToday && onToggleRestDay && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-accent/35 bg-amber-accent/10 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-accent/15 text-amber-accent">
              <BedDouble className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">
                Recovery / Rest Day active
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Workout is auto-completed with zero fake volume so your streak stays protected. Keep logging your water and meals today.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleRestDay}
            className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-xl border border-hairline-strong bg-surface px-3.5 text-xs font-semibold text-ink transition hover:bg-surface-raised whitespace-nowrap cursor-pointer"
          >
            Switch back to Training
          </button>
        </div>
      )}

      {/* Segmented control: Active Session / Routines + Deck/List Toggle */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 sm:inline-flex rounded-xl border border-hairline bg-surface p-1">
          <button
            type="button"
            onClick={() => setSubTab('session')}
            className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'session' ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Active session
          </button>
          <button
            type="button"
            onClick={() => setSubTab('routines')}
            className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'routines' ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Routines ({routines.length})
          </button>
        </div>

        {subTab === 'session' ? (
          <div className="flex items-center gap-2">
            {/* Persistent Deck / List toggle */}
            <div className="inline-flex rounded-xl border border-hairline bg-surface p-1 shrink-0">
              <button
                type="button"
                onClick={() => setAndPersistViewMode('deck')}
                aria-label="Deck swipe view"
                aria-pressed={viewMode === 'deck'}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'deck' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Deck</span>
              </button>
              <button
                type="button"
                onClick={() => setAndPersistViewMode('list')}
                aria-label="Stacked list view"
                aria-pressed={viewMode === 'list'}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'list' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>List</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const match = routines.find(
                  (r) => r.name.trim().toLowerCase() === activeTitle.trim().toLowerCase(),
                );
                setSaveMode('new');
                setReplaceRoutineId(match?.id ?? routines[0]?.id ?? '');
                setNewRoutineName(activeTitle);
                setNewRoutineFocus(match?.focus ?? '');
                setShowSaveRoutine(true);
              }}
              className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center rounded-xl border border-hairline bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-raised whitespace-nowrap cursor-pointer"
            >
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddExercise(true)}
              className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-surface-raised px-3.5 text-xs font-semibold text-emerald-accent hover:bg-hairline whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-hairline bg-surface px-3.5 text-xs font-medium text-emerald-accent hover:bg-surface-raised whitespace-nowrap cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Import code</span>
          </button>
        )}
      </div>

      {/* Active Session: Smoked Obsidian Glass Swipe Deck OR Classic List */}
      {subTab === 'session' && (
        <div className="space-y-3.5">
          {sessionExercises.length === 0 ? (
            <div className="rounded-2xl border border-hairline obsidian-glass-card p-10 text-center">
              <p className="text-base font-semibold text-ink">Your deck is empty</p>
              <p className="mt-1 text-sm text-ink-muted">Add an exercise or launch a crew routine to start logging.</p>
              <button
                type="button"
                onClick={() => setShowAddExercise(true)}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add exercise</span>
              </button>
            </div>
          ) : (() => {
            const renderExerciseCard = (ex: SessionExercise, idx: number, isDeckCard: boolean) => {
              const prepOpen = Boolean(expandedPrep[ex.id]);
              const prepCount = ex.warmupSets.length + ex.cooldownSets.length;
              const workingDone = ex.workingSets.filter((s) => s.completed).length;
              const isComplete = ex.workingSets.length > 0 && workingDone === ex.workingSets.length;
              const isCompleting = completingExId === ex.id;
              const isCurrent = idx === activeIndex;
              const ssLabel = supersetLabel(ex.supersetGroup);
              const prevFirst = prevMap.get(ex.exerciseId)?.[0];
              const progressPct =
                ex.workingSets.length > 0
                  ? Math.round((workingDone / ex.workingSets.length) * 100)
                  : 0;

              return (
                <article
                  key={ex.id}
                  className={`relative overflow-hidden rounded-2xl border transition-all duration-300 obsidian-glass-card ${
                    isComplete || isCompleting
                      ? 'border-emerald-accent/55 obsidian-glass-card-done'
                      : ex.supersetGroup
                        ? 'border-emerald-accent/40 obsidian-glass-card-active'
                        : isDeckCard && isCurrent
                          ? 'border-hairline-strong obsidian-glass-card-active'
                          : 'border-hairline'
                  }`}
                >
                  {/* Punchy Done Pulse & Checkmark Stamp Overlay */}
                  {isCompleting && (
                    <div
                      className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl bg-canvas/62 backdrop-blur-[3px]"
                      aria-live="polite"
                    >
                      <div className="pointer-events-none absolute inset-2 rounded-xl border border-emerald-accent/55 animate-done-pulse" />
                      <div className="animate-done-stamp flex flex-col items-center gap-2">
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-cta text-on-accent shadow-[0_0_32px_rgba(0,229,160,0.48)]">
                          <Check className="h-9 w-9 stroke-[3]" />
                        </div>
                        <p className="text-sm font-bold tracking-tight text-ink">
                          Exercise complete
                        </p>
                        {pendingNextIndex !== null && (
                          <button
                            type="button"
                            onClick={cancelAutoAdvance}
                            className="pointer-events-auto mt-1 inline-flex min-h-[34px] items-center rounded-xl border border-hairline bg-surface/90 px-3.5 text-xs font-semibold text-ink hover:border-emerald-accent/50 cursor-pointer"
                          >
                            Stay on card
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Whisper-thin top completion progress line */}
                  <div className="h-[2.5px] w-full bg-hairline/70">
                    <div
                      className="h-full bg-emerald-cta transition-[width] duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  {/* Card Header */}
                  <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 sm:pb-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-ink-muted">
                        <span className="font-semibold text-emerald-accent tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true" className="text-hairline-strong">/</span>
                        <span>{ex.muscleGroup}</span>
                        {ssLabel && (
                          <>
                            <span aria-hidden="true" className="text-hairline-strong">·</span>
                            <span className="font-semibold text-emerald-accent">{ssLabel}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isComplete && (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-cta text-on-accent">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                        <span
                          className={`text-xs tabular-nums ${
                            isComplete ? 'text-emerald-accent font-semibold' : 'text-ink-muted'
                          }`}
                        >
                          {workingDone}/{ex.workingSets.length} sets
                        </span>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <h3 className="text-[17px] sm:text-lg font-semibold leading-snug tracking-tight text-ink text-balance break-words">
                        {ex.name}
                      </h3>
                    </div>

                    <p className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                      {prevFirst
                        ? `Last: ${prevFirst.weight} ${settings.weightUnit} × ${prevFirst.reps}`
                        : 'First time logged'}
                    </p>
                  </div>

                  {/* Tactile 5-action hairline toolbar */}
                  <div className="grid grid-cols-5 divide-x divide-hairline/70 border-t border-hairline/75 bg-canvas/35">
                    <button
                      type="button"
                      onClick={() => setGuideExercise(ex)}
                      title="Form cue & history"
                      aria-label={`Guide for ${ex.name}`}
                      className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-ink-muted hover:bg-surface-raised/70 hover:text-emerald-accent transition-colors cursor-pointer"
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
                      className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-ink-muted hover:bg-surface-raised/70 hover:text-emerald-accent transition-colors cursor-pointer"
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
                          ? 'bg-emerald-accent/12 text-emerald-accent'
                          : 'text-ink-muted hover:bg-surface-raised/70 hover:text-ink'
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
                      className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-ink-muted hover:bg-surface-raised/70 hover:text-ink transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="text-[10px] font-medium tracking-tight">Swap</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveExercise(ex.id)}
                      title="Remove exercise"
                      aria-label={`Remove ${ex.name}`}
                      className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-ink-muted hover:bg-surface-raised/70 hover:text-amber-accent transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="text-[10px] font-medium tracking-tight">Remove</span>
                    </button>
                  </div>

                  {/* Separated Warm-up / Cool-down Sub-tracker */}
                  <div className="border-t border-hairline/75 px-4 sm:px-5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPrep((prev) => ({ ...prev, [ex.id]: !prev[ex.id] }))
                      }
                      className="flex min-h-[42px] w-full items-center justify-between gap-2 text-left text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <span className="min-w-0 leading-snug">
                        Warm-up &amp; cool-down ({prepCount})
                        <span className="ml-1.5 hidden sm:inline text-ink-muted/70">· Excluded from volume</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-ink-muted/70 sm:hidden">Excluded</span>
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
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-3 text-xs font-medium text-emerald-accent hover:bg-emerald-accent/20 cursor-pointer"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>Auto warm-up ramp (40% · 60% · 80%)</span>
                        </button>

                        {(['warmup', 'cooldown'] as const).map((phase) => {
                          const sets = phase === 'warmup' ? ex.warmupSets : ex.cooldownSets;
                          return (
                            <div key={phase} className="space-y-2">
                              <div className="flex items-center justify-between text-xs text-ink-muted">
                                <span className="capitalize">{phase === 'warmup' ? 'Warm-up prep' : 'Cool-down recovery'}</span>
                                <button
                                  type="button"
                                  onClick={() => addSet(ex.id, phase)}
                                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-emerald-accent hover:underline cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>Add</span>
                                </button>
                              </div>
                              {sets.length === 0 ? (
                                <p className="text-xs text-ink-muted/70">No {phase} sets added.</p>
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
                  <div className="border-t border-hairline/75 p-4 sm:p-5 space-y-2">
                    <div className="flex items-center justify-between gap-1 sm:gap-2 px-1.5 text-[11px] font-medium text-ink-muted">
                      <span className="w-6 text-center shrink-0">#</span>
                      <span className="flex-1 text-center">Weight ({settings.weightUnit})</span>
                      <span className="flex-1 text-center">Reps</span>
                      <span className="w-10 sm:w-[76px] text-center shrink-0">Done</span>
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
                      className="mt-1.5 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-hairline-strong text-xs font-medium text-ink-muted hover:border-emerald-accent/50 hover:text-ink cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add working set</span>
                    </button>
                  </div>

                  {/* Hairline auto-advance progress bar along bottom edge */}
                  {isCompleting && pendingNextIndex !== null && (
                    <div className="h-[3px] w-full bg-hairline/60 overflow-hidden">
                      <div className="h-full w-full bg-emerald-cta animate-advance-drain" />
                    </div>
                  )}
                </article>
              );
            };

            if (viewMode === 'list') {
              return (
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  {sessionExercises.map((ex, idx) => renderExerciseCard(ex, idx, false))}
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {/* Interactive Exercise Jump Rail */}
                <div className="flex items-center justify-between gap-2">
                  <div
                    ref={railScrollRef}
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0"
                  >
                    {sessionExercises.map((ex, idx) => {
                      const done = ex.workingSets.length > 0 && ex.workingSets.every((s) => s.completed);
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => jumpToCard(idx)}
                          aria-label={`Jump to ${ex.name}${done ? ' (complete)' : ''}`}
                          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                            isActive
                              ? 'border-emerald-accent/70 bg-emerald-accent/14 text-ink'
                              : done
                                ? 'border-emerald-accent/35 bg-emerald-accent/8 text-emerald-accent'
                                : 'border-hairline bg-surface/80 text-ink-muted hover:text-ink'
                          }`}
                        >
                          {done ? (
                            <Check className="h-3 w-3 stroke-[3] text-emerald-accent" />
                          ) : (
                            <span>{String(idx + 1).padStart(2, '0')}</span>
                          )}
                          <span className="hidden sm:inline max-w-[96px] truncate font-medium">
                            {ex.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact desktop / tablet prev-next stepper */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-medium tabular-nums text-ink-muted hidden sm:inline mr-1">
                      {completedExercisesCount}/{sessionExercises.length} done
                    </span>
                    <button
                      type="button"
                      disabled={activeIndex <= 0}
                      onClick={() => jumpToCard(activeIndex - 1)}
                      aria-label="Previous exercise"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={activeIndex >= sessionExercises.length - 1}
                      onClick={() => jumpToCard(activeIndex + 1)}
                      aria-label="Next exercise"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Ambient emerald aura behind the smoked glass deck */}
                <div className="relative">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 -top-2 h-24 rounded-full bg-emerald-accent/[0.06] blur-3xl"
                  />

                  {/* Scroll-snapped horizontal obsidian glass deck */}
                  <div
                    ref={deckScrollRef}
                    onScroll={handleDeckScroll}
                    className="relative flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
                  >
                    {sessionExercises.map((ex, idx) => (
                      <div
                        key={ex.id}
                        className={`snap-center shrink-0 transition-opacity duration-200 ${
                          sessionExercises.length === 1
                            ? 'w-full'
                            : 'w-[91%] sm:w-[78%] lg:w-[68%] xl:w-[58%]'
                        } ${idx === activeIndex ? 'opacity-100' : 'opacity-80'}`}
                      >
                        {renderExerciseCard(ex, idx, true)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* All-complete celebration finish prompt */}
                {allExercisesDone && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-accent/45 bg-emerald-accent/10 px-4 py-3.5 animate-sheet-in">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">All exercises complete</p>
                      <p className="text-xs text-emerald-accent tabular-nums">
                        {formatShortVolume(metrics.totalVolume, settings.weightUnit)} logged across {metrics.workingSetsCount} working sets
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onFinishSession}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer shrink-0"
                    >
                      <Check className="h-4 w-4 stroke-[2.5]" />
                      <span>Finish session</span>
                    </button>
                  </div>
                )}

                {/* Subtle swipe / count hint */}
                {!allExercisesDone && sessionExercises.length > 1 && (
                  <div className="flex items-center justify-between px-1 text-[11px] tabular-nums text-ink-muted">
                    <span>Swipe left or right to switch exercises</span>
                    <span>
                      {activeIndex + 1} / {sessionExercises.length} · {completedExercisesCount} done
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Routines Library & One-Tap Crew Clone */}
      {subTab === 'routines' && (
        <div className="space-y-4">
          {showImport && (
            <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">Clone shared routine</h3>
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                rows={3}
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="Paste IRONCREW_R1:... config shared by a crew member"
                className="w-full rounded-xl border border-hairline bg-canvas p-3 font-mono text-xs text-ink focus:border-emerald-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={handleImportRoutine}
                className="min-h-[44px] rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent cursor-pointer"
              >
                Clone into my routines
              </button>
            </div>
          )}

          {/* Routine Deck / List Toolbar */}
          {routines.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex items-center gap-2 text-xs text-ink-muted">
                <span className="font-mono font-semibold tabular-nums text-ink">
                  {routines.length} {routines.length === 1 ? 'routine' : 'routines'}
                </span>
                {routineViewMode === 'deck' && routines.length > 1 && (
                  <span className="hidden sm:inline">· Swipe or tap jump rail to switch</span>
                )}
              </div>

              <div className="inline-flex rounded-xl border border-hairline bg-surface p-1">
                <button
                  type="button"
                  onClick={() => setAndPersistRoutineViewMode('deck')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${
                    routineViewMode === 'deck' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Deck</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAndPersistRoutineViewMode('list')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${
                    routineViewMode === 'list' ? 'bg-surface-raised text-emerald-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  <span>List</span>
                </button>
              </div>
            </div>
          )}

          {routineViewMode === 'deck' && routines.length > 0 ? (() => {
            const safeIdx = Math.min(routineIndex, routines.length - 1);
            return (
              <div className="space-y-3.5">
                {/* Jump Rail */}
                <div className="flex items-center gap-2">
                  <div
                    ref={routineRailScrollRef}
                    className="flex flex-1 gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                  >
                    {routines.map((rt, idx) => {
                      const active = idx === safeIdx;
                      return (
                        <button
                          key={rt.id}
                          type="button"
                          onClick={() => jumpToRoutine(idx)}
                          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                              : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                          }`}
                        >
                          <span className="font-mono text-[10px] opacity-80">{String(idx + 1).padStart(2, '0')}</span>
                          <span>{rt.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="hidden sm:flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={safeIdx === 0}
                      onClick={() => jumpToRoutine(safeIdx - 1)}
                      aria-label="Previous routine"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={safeIdx >= routines.length - 1}
                      onClick={() => jumpToRoutine(safeIdx + 1)}
                      aria-label="Next routine"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Horizontal Scroll-Snap Card Deck */}
                <div className="relative">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 -top-2 h-24 rounded-full bg-emerald-accent/[0.05] blur-3xl"
                  />
                  <div
                    ref={routineDeckScrollRef}
                    onScroll={handleRoutineDeckScroll}
                    className="relative flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
                  >
                    {routines.map((rt, idx) => (
                      <article
                        key={rt.id}
                        className={`snap-center shrink-0 flex flex-col justify-between rounded-2xl border border-hairline bg-surface obsidian-card p-5 transition-opacity duration-200 ${
                          routines.length === 1
                            ? 'w-full'
                            : 'w-[91%] sm:w-[74%] lg:w-[58%] xl:w-[46%]'
                        } ${idx === safeIdx ? 'opacity-100' : 'opacity-80'}`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 text-xs text-ink-muted">
                            <span className="min-w-0 leading-snug">{rt.focus}</span>
                            <span className="font-mono tabular-nums shrink-0">{rt.exercises.length} lifts</span>
                          </div>
                          <h3 className="mt-1.5 text-xl font-bold tracking-tight leading-snug text-ink">
                            {rt.name}
                          </h3>
                          <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
                            {rt.exercises.map((ex, i) => (
                              <li key={`${rt.id}-${i}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                                <span className="min-w-0 leading-snug text-ink">{ex.name}</span>
                                <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
                                  {ex.workingCount}×{ex.defaultReps}
                                  {ex.defaultWeight > 0 ? ` · ${ex.defaultWeight} ${settings.weightUnit}` : ''}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="mt-5 flex items-center gap-2 pt-3 border-t border-hairline">
                          <button
                            type="button"
                            onClick={() => {
                              cancelAutoAdvance();
                              setActiveIndex(0);
                              onStartRoutine(rt);
                              setSubTab('session');
                            }}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                          >
                            <Play className="h-4 w-4 fill-current" />
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyRoutineCode(rt)}
                            aria-label={`Share ${rt.name}`}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hairline px-3 text-xs font-medium text-ink hover:bg-surface-raised whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Share</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              setEditingRoutine(rt);
                            }}
                            aria-label={`Edit ${rt.name}`}
                            title="Edit routine"
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-hairline text-ink-soft hover:border-emerald-accent/50 hover:text-emerald-accent hover:bg-surface-raised shrink-0 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              setDeleteRoutineTarget(rt);
                            }}
                            aria-label={`Delete ${rt.name}`}
                            title="Delete routine"
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-hairline text-ink-muted hover:border-rose-accent/50 hover:text-rose-soft hover:bg-rose-accent/10 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>

                {/* Dot Counter & Hint */}
                {routines.length > 1 && (
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5">
                      {routines.map((rt, idx) => (
                        <button
                          key={`dot-${rt.id}`}
                          type="button"
                          onClick={() => jumpToRoutine(idx)}
                          aria-label={`Go to ${rt.name}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === safeIdx ? 'w-5 bg-emerald-cta' : 'w-1.5 bg-surface-hover hover:bg-ink-muted'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                      {safeIdx + 1} / {routines.length}
                    </span>
                  </div>
                )}
              </div>
            );
          })() : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {routines.map((rt) => (
                <article
                  key={rt.id}
                  className="flex flex-col justify-between rounded-2xl border border-hairline bg-surface obsidian-card p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 text-xs text-ink-muted">
                      <span className="min-w-0 leading-snug">{rt.focus}</span>
                      <span className="font-mono tabular-nums shrink-0">{rt.cloneCount} clones</span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold leading-snug text-ink">{rt.name}</h3>
                    <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
                      {rt.exercises.map((ex, i) => (
                        <li key={`${rt.id}-${i}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                          <span className="min-w-0 leading-snug text-ink">{ex.name}</span>
                          <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
                            {ex.workingCount}×{ex.defaultReps}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 flex items-center gap-2 pt-3 border-t border-hairline">
                    <button
                      type="button"
                      onClick={() => {
                        cancelAutoAdvance();
                        setActiveIndex(0);
                        onStartRoutine(rt);
                        setSubTab('session');
                      }}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyRoutineCode(rt)}
                      aria-label={`Share ${rt.name}`}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hairline px-3 text-xs font-medium text-ink hover:bg-surface-raised whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        setEditingRoutine(rt);
                      }}
                      aria-label={`Edit ${rt.name}`}
                      title="Edit routine"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-hairline text-ink-soft hover:border-emerald-accent/50 hover:text-emerald-accent hover:bg-surface-raised shrink-0 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        setDeleteRoutineTarget(rt);
                      }}
                      aria-label={`Delete ${rt.name}`}
                      title="Delete routine"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-hairline text-ink-muted hover:border-rose-accent/50 hover:text-rose-soft hover:bg-rose-accent/10 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Floating Emerald Rest Timer (automatically hidden outside window or backfill mode) */}
      {restRemainingSec !== null && liveTimersEnabled && (
        <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[368px] z-40 overflow-hidden rounded-2xl border border-emerald-accent/50 bg-surface obsidian-card shadow-2xl animate-sheet-in">
          <div className="h-1 w-full bg-hairline">
            <div
              className="h-full bg-emerald-cta transition-[width] duration-300"
              style={{
                width: `${Math.max(0, Math.min(100, (restRemainingSec / Math.max(1, restTotalSec)) * 100))}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 p-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-emerald-accent">Rest timer</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                {formatRestClock(restRemainingSec)}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleRestMute}
                aria-label={restSoundMuted ? 'Unmute rest chime' : 'Mute rest chime'}
                title={restSoundMuted ? 'Chime muted' : 'Chime enabled'}
                className={`inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-hairline bg-canvas hover:bg-surface-raised cursor-pointer ${
                  restSoundMuted ? 'text-ink-muted' : 'text-emerald-accent'
                }`}
              >
                {restSoundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onAdjustRest(-15)}
                className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-xs font-medium tabular-nums text-ink hover:bg-surface-raised cursor-pointer"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => onAdjustRest(15)}
                className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-xs font-medium tabular-nums text-ink hover:bg-surface-raised cursor-pointer"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={onDismissRest}
                aria-label="Skip rest timer"
                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-emerald-cta text-on-accent cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Swap Sheet */}
      {swapExercise && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-ink">Swap exercise</h3>
                <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                  Equipment busy? Replace {swapExercise.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTargetId(null)}
                aria-label="Close swap dialog"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-hairline">
              {swapOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSwapExercise(opt.id)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-surface-raised rounded-xl px-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-ink">{opt.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{opt.muscleGroup} · {opt.equipment}</p>
                  </div>
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-emerald-accent" />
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
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 animate-sheet-in space-y-4">
              <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-hairline sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-snug text-emerald-accent">
                    {meta?.muscleGroup ?? guideExercise.muscleGroup} · {meta?.equipment ?? 'Gym'} · {meta?.mechanics ?? 'compound'}
                  </p>
                  <h3 className="mt-1 text-lg font-bold leading-snug text-ink">{guideExercise.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideExercise(null)}
                  aria-label="Close exercise guide"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-2 text-sm">
                <p className="text-xs font-medium text-ink-muted">Form cue</p>
                <p className="leading-relaxed text-ink">
                  {meta?.cue || 'Brace core, control the lowering phase, and keep steady joint alignment.'}
                </p>
                {meta?.secondaryMuscles && meta.secondaryMuscles.length > 0 && (
                  <p className="pt-1 text-xs text-ink-muted">
                    Secondary: <span className="text-ink">{meta.secondaryMuscles.join(', ')}</span>
                  </p>
                )}
                <p className="text-xs text-ink-muted">
                  Smart rest timer: <span className="font-mono text-emerald-accent">{smartSec}s</span>
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-muted mb-2">Previous working sets</p>
                {recentSets.length === 0 ? (
                  <p className="text-xs text-ink-muted">No logged history for this movement yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {recentSets.map((s, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs tabular-nums text-ink"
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
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-5 sm:p-6 animate-sheet-in">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-ink">Exercise Library</h3>
                <p className="text-xs text-ink-muted font-mono tabular-nums">
                  {fullCatalog.length} movements · Gym &amp; bodyweight offline
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCustomExForm((v) => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-emerald-accent/45 bg-emerald-accent/10 px-2.5 text-xs font-medium text-emerald-accent cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Custom</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddExercise(false)}
                  aria-label="Close exercise library"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {showCustomExForm && (
              <form
                onSubmit={handleCreateCustomExercise}
                className="mt-3 rounded-xl border border-emerald-accent/35 bg-canvas p-3.5 space-y-2.5"
              >
                <input
                  type="text"
                  required
                  value={customExForm.name}
                  onChange={(e) => setCustomExForm({ ...customExForm, name: e.target.value })}
                  placeholder="Movement name (e.g. Ring Archer Push-Up)"
                  className="min-h-[40px] w-full rounded-lg border border-hairline bg-surface px-3 text-sm text-ink"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={customExForm.muscleGroup}
                    onChange={(e) => setCustomExForm({ ...customExForm, muscleGroup: e.target.value as MuscleGroup })}
                    className="min-h-[38px] rounded-lg border border-hairline bg-surface px-2 text-xs text-ink"
                  >
                    {(['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'] as MuscleGroup[]).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={customExForm.equipment}
                    onChange={(e) => setCustomExForm({ ...customExForm, equipment: e.target.value })}
                    className="min-h-[38px] rounded-lg border border-hairline bg-surface px-2 text-xs text-ink"
                  >
                    {['Bodyweight', 'Barbell', 'Dumbbell', 'Cable', 'Machine', 'Kettlebell'].map((eq) => (
                      <option key={eq} value={eq}>{eq}</option>
                    ))}
                  </select>
                  <select
                    value={customExForm.mechanics}
                    onChange={(e) => setCustomExForm({ ...customExForm, mechanics: e.target.value as 'compound' | 'isolation' })}
                    className="min-h-[38px] rounded-lg border border-hairline bg-surface px-2 text-xs text-ink"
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
                  className="min-h-[38px] w-full rounded-lg border border-hairline bg-surface px-3 text-xs text-ink"
                />
                <button
                  type="submit"
                  className="min-h-[38px] w-full rounded-lg bg-emerald-cta text-xs font-semibold text-on-accent cursor-pointer"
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
              className="mt-3 min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
            />

            <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar shrink-0">
              {MUSCLE_FILTERS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMuscleFilter(m)}
                  className={`min-h-[30px] shrink-0 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                    muscleFilter === m
                      ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                      : 'border-hairline bg-canvas text-ink-muted'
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
                      ? 'border-ink/40 bg-surface-raised text-ink'
                      : 'border-hairline bg-canvas text-ink-muted'
                  }`}
                >
                  {eq === 'Bodyweight' ? 'Bodyweight / Travel' : eq}
                </button>
              ))}
            </div>

            <div className="mt-2.5 flex-1 overflow-y-auto divide-y divide-hairline">
              {filteredCatalog.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">
                  No exercises match those filters.
                </p>
              ) : (
                filteredCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddExercise(item.id)}
                    className="flex min-h-[58px] w-full items-center justify-between gap-3 px-2 py-2 text-left hover:bg-surface-raised rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-ink">{item.name}</p>
                      <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                        {item.muscleGroup} · {item.equipment}
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-emerald-accent" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Routine Modal */}
      {showSaveRoutine && (() => {
        const selectedTarget = routines.find((r) => r.id === replaceRoutineId) ?? null;
        const isReplaceCopyFallback = Boolean(
          selectedTarget && inCrew && selectedTarget.authorId !== currentUid,
        );
        const canSubmitReplace = saveMode === 'replace' && Boolean(selectedTarget);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Save routine"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm"
          >
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-surface-hover sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-ink">Save workout as routine</h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    Create a new template or overwrite an existing routine with these {sessionExercises.length} exercises.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSaveRoutine(false)}
                  aria-label="Close save routine modal"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Mode Switcher */}
              {routines.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setSaveMode('new')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      saveMode === 'new'
                        ? 'bg-surface-raised text-emerald-accent'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    New routine
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaveMode('replace');
                      if (!replaceRoutineId && routines[0]) {
                        setReplaceRoutineId(routines[0].id);
                      }
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      saveMode === 'replace'
                        ? 'bg-surface-raised text-emerald-accent'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Replace existing
                  </button>
                </div>
              )}

              {saveMode === 'new' ? (
                <div className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="save-routine-name" className="mb-1 block text-xs text-ink-muted">
                      Routine name
                    </label>
                    <input
                      id="save-routine-name"
                      type="text"
                      maxLength={64}
                      value={newRoutineName}
                      onChange={(e) => setNewRoutineName(e.target.value)}
                      placeholder="Routine name (e.g. Upper Volume)"
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="save-routine-focus" className="mb-1 block text-xs text-ink-muted">
                      Focus
                    </label>
                    <input
                      id="save-routine-focus"
                      type="text"
                      maxLength={48}
                      value={newRoutineFocus}
                      onChange={(e) => setNewRoutineFocus(e.target.value)}
                      placeholder="Focus (e.g. Chest · Back)"
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  <p className="text-xs text-ink-muted">Choose which routine to replace:</p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                    {routines.map((rt) => {
                      const active = rt.id === replaceRoutineId;
                      return (
                        <button
                          key={rt.id}
                          type="button"
                          onClick={() => setReplaceRoutineId(rt.id)}
                          className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-accent/70 bg-emerald-accent/12'
                              : 'border-hairline bg-canvas hover:bg-surface-raised'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-ink">
                              {rt.name}
                            </p>
                            <p className="truncate text-[11px] text-ink-muted">
                              {rt.exercises.length} exercises · {rt.focus}
                            </p>
                          </div>
                          {active && <Check className="h-4 w-4 shrink-0 text-emerald-accent" />}
                        </button>
                      );
                    })}
                  </div>
                  {isReplaceCopyFallback && (
                    <p className="rounded-xl border border-amber-accent/35 bg-amber-accent/10 px-3 py-2 text-[11px] leading-relaxed text-amber-soft">
                      Created by another crew member — saving creates your own updated copy instead of modifying theirs.
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveRoutine(false)}
                  className="min-h-[44px] flex-1 rounded-xl border border-hairline text-sm text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saveMode === 'replace' && !canSubmitReplace}
                  onClick={async () => {
                    if (saveMode === 'replace' && selectedTarget) {
                      const updatedRoutine: RoutineTemplate = {
                        ...selectedTarget,
                        updatedAtMs: Date.now(),
                        exercises: sessionExercises.map((ex) => ({
                          exerciseId: ex.exerciseId,
                          name: ex.name,
                          muscleGroup: ex.muscleGroup,
                          warmupCount: ex.warmupSets.length,
                          workingCount: Math.max(1, ex.workingSets.length),
                          cooldownCount: ex.cooldownSets.length,
                          defaultWeight: Math.max(
                            0,
                            Math.round((ex.workingSets[0]?.weight ?? 0) * 10) / 10,
                          ),
                          defaultReps: Math.max(1, ex.workingSets[0]?.reps ?? 8),
                          supersetGroup: ex.supersetGroup ?? null,
                        })),
                      };
                      setShowSaveRoutine(false);
                      await onUpdateRoutine(updatedRoutine, isReplaceCopyFallback);
                      return;
                    }
                    const name = newRoutineName.trim() || activeTitle;
                    onSaveAsRoutine(name, newRoutineFocus.trim() || 'Custom Split');
                    setNewRoutineName('');
                    setNewRoutineFocus('');
                    setShowSaveRoutine(false);
                  }}
                  className="min-h-[44px] flex-[1.25] rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-40 cursor-pointer"
                >
                  {saveMode === 'replace'
                    ? isReplaceCopyFallback
                      ? 'Save as my copy'
                      : 'Replace routine'
                    : 'Save new routine'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full Routine Editor Modal */}
      <RoutineEditorModal
        open={Boolean(editingRoutine)}
        routine={editingRoutine}
        weightUnit={settings.weightUnit}
        isCopyFallback={Boolean(
          editingRoutine && inCrew && editingRoutine.authorId !== currentUid,
        )}
        onClose={() => setEditingRoutine(null)}
        onSave={async (updated, saveAsCopy) => {
          setEditingRoutine(null);
          await onUpdateRoutine(updated, saveAsCopy);
        }}
      />

      {/* Delete Routine Confirmation Modal */}
      {deleteRoutineTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete routine confirmation"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-hairline bg-surface obsidian-glass-card p-6 pb-safe sm:pb-6 space-y-5 animate-sheet-in">
            <div className="mx-auto h-1 w-10 rounded-full bg-surface-hover sm:hidden" />
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-rose-accent/35 bg-rose-accent/12 text-rose-soft">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-semibold tracking-tight text-ink">
                  Delete routine?
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                  Remove <span className="font-semibold text-ink">{deleteRoutineTarget.name}</span> ({deleteRoutineTarget.exercises.length}{' '}
                  {deleteRoutineTarget.exercises.length === 1 ? 'exercise' : 'exercises'}) from your routines.
                </p>
                {inCrew &&
                  (deleteRoutineTarget.authorId === currentUid || isCrewOwner) && (
                    <p className="mt-1.5 text-xs text-ink-muted">
                      This also removes the routine from your synced crew library.
                    </p>
                  )}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={deletingRoutine}
                onClick={() => setDeleteRoutineTarget(null)}
                className="min-h-[46px] flex-1 rounded-xl border border-hairline bg-canvas text-sm font-medium text-ink-soft hover:text-ink hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRoutine}
                onClick={async () => {
                  const target = deleteRoutineTarget;
                  setDeletingRoutine(true);
                  triggerHaptic(18);
                  try {
                    await onDeleteRoutine(target);
                  } finally {
                    setDeletingRoutine(false);
                    setDeleteRoutineTarget(null);
                  }
                }}
                className="min-h-[46px] flex-1 rounded-xl bg-[#E11D48] text-sm font-semibold text-white hover:bg-rose-accent disabled:opacity-50 transition-colors cursor-pointer"
              >
                {deletingRoutine ? 'Deleting...' : 'Delete routine'}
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
  const [weightDraft, setWeightDraft] = useState<string>(String(set.weight));
  const [editingWeight, setEditingWeight] = useState(false);

  useEffect(() => {
    if (!editingWeight) {
      setWeightDraft(String(set.weight));
    }
  }, [set.weight, editingWeight]);

  const commitWeightDraft = () => {
    setEditingWeight(false);
    const parsed = parseFloat(weightDraft);
    const clean = Number.isFinite(parsed) && parsed >= 0
      ? Math.min(1000, Math.round(parsed * 10) / 10)
      : 0;
    onChange({ weight: clean });
    setWeightDraft(String(clean));
  };

  return (
    <div
      className={`rounded-xl px-1.5 py-1 transition-colors ${
        set.completed ? 'bg-emerald-accent/8' : subtle ? 'bg-canvas/60' : 'bg-canvas'
      }`}
    >
      <div className="flex items-center justify-between gap-1 sm:gap-2">
        <span className="w-6 text-center font-mono text-xs font-medium tabular-nums text-ink-muted shrink-0">
          {indexLabel}
        </span>

        {/* Weight Stepper */}
        <div className="flex flex-1 items-center justify-center min-w-0">
          <button
            type="button"
            onClick={() => onChange({ weight: Math.max(0, Math.round((set.weight - stepWeight) * 10) / 10) })}
            aria-label="Decrease weight"
            className="inline-flex h-10 w-8 sm:w-9 items-center justify-center rounded-lg bg-surface/80 text-ink-soft hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Weight"
            value={weightDraft}
            onFocus={(e) => {
              setEditingWeight(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^0-9.]/g, '');
              const parts = raw.split('.');
              const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
              setWeightDraft(cleaned);
              const parsed = parseFloat(cleaned);
              if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000) {
                onChange({ weight: Math.round(parsed * 10) / 10 });
              }
            }}
            onBlur={commitWeightDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitWeightDraft();
                e.currentTarget.blur();
              }
            }}
            className="w-12 sm:w-14 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-ink focus:outline-none focus:border-b focus:border-emerald-accent"
          />
          <button
            type="button"
            onClick={() => onChange({ weight: Math.round((set.weight + stepWeight) * 10) / 10 })}
            aria-label="Increase weight"
            className="inline-flex h-10 w-8 sm:w-9 items-center justify-center rounded-lg bg-surface/80 text-ink-soft hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Reps Stepper */}
        <div className="flex flex-1 items-center justify-center min-w-0">
          <button
            type="button"
            onClick={() => onChange({ reps: Math.max(0, set.reps - 1) })}
            aria-label="Decrease reps"
            className="inline-flex h-10 w-8 items-center justify-center rounded-lg bg-surface/80 text-ink-soft hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Reps"
            value={String(set.reps)}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^0-9]/g, '');
              onChange({ reps: cleaned ? Math.min(200, Number(cleaned)) : 0 });
            }}
            className="w-9 sm:w-10 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-ink focus:outline-none focus:border-b focus:border-emerald-accent"
          />
          <button
            type="button"
            onClick={() => onChange({ reps: set.reps + 1 })}
            aria-label="Increase reps"
            className="inline-flex h-10 w-8 items-center justify-center rounded-lg bg-surface/80 text-ink-soft hover:bg-surface-raised hover:text-ink cursor-pointer"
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
              className="hidden sm:inline-flex h-9 w-8 items-center justify-center rounded-lg text-ink-muted/60 hover:text-amber-accent cursor-pointer"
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
                ? 'bg-emerald-cta text-on-accent'
                : 'border border-hairline bg-surface text-ink-muted hover:border-emerald-accent/50 hover:text-ink'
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
            className="font-mono text-[11px] tabular-nums text-ink-muted hover:text-emerald-accent transition-colors cursor-pointer text-left"
          >
            {nudge.text}
          </button>
        </div>
      )}
    </div>
  );
};
