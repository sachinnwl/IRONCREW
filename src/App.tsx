import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Camera,
  Dumbbell,
  HeartPulse,
  Settings,
  Users,
} from 'lucide-react';
import type {
  AppTab,
  CrewInfo,
  DailyLogRecord,
  ExerciseCatalogItem,
  FoodItem,
  FoodLogEntry,
  MealSlot,
  NutritionDayState,
  ReactionKind,
  ReactionRecord,
  RoutineTemplate,
  SavedMealCombo,
  SessionExercise,
  SupplementItem,
  TransformationPhoto,
  UserSettings,
  WorkoutRecord,
} from './types';
import {
  DEFAULT_SETTINGS,
  EXERCISE_CATALOG,
  formatDateKey,
  getSeededDailyLogs,
  getSeededWorkouts,
  STARTER_ROUTINES,
} from './data/exercises';
import {
  computeStreaks,
  computeWorkoutMetrics,
  countNewPRs,
  EIGHT_DAYS_MS,
  filterExpiredPosters,
  getSmartRestSeconds,
  isWithinTrainingWindow,
} from './lib/analytics';
import {
  addReactionToCloud,
  createCrewInCloud,
  fetchAndPurgeExpiredDailyLogs,
  fetchCrewReactions,
  fetchCrewRoutines,
  fetchCrewWorkouts,
  fetchMyCrew,
  fetchUserProfile,
  incrementRoutineClone,
  joinCrewByCode,
  leaveCrewInCloud,
  saveDailyLogToCloud,
  saveRoutineToCloud,
  saveWorkoutToCloud,
  upsertUserProfile,
} from './lib/crewService';
import { auth, googleProvider, testFirestoreConnection } from './lib/firebase';
import { playRestCompleteChime, triggerHaptic, useWakeLock } from './lib/feedback';
import { deleteLocalPhoto, getAllLocalPhotos, saveLocalPhoto } from './lib/indexedDb';
import { AuditView } from './components/AuditView';
import { CrewView } from './components/CrewView';
import type { DailyIntake } from './components/DailyTargetsCard';
import { InviteJoinModal } from './components/InviteJoinModal';
import { NutritionSheet, type NutritionSheetTab } from './components/NutritionSheet';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProgressView } from './components/ProgressView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SessionCompleteModal } from './components/SessionCompleteModal';
import { SettingsModal } from './components/SettingsModal';
import { Toast, type ToastMessage } from './components/Toast';
import { TrainView } from './components/TrainView';
import { TransformView } from './components/TransformView';

const STORAGE_KEYS = {
  settings: 'ironcrew_settings_v1',
  workouts: 'ironcrew_workouts_v1',
  routines: 'ironcrew_routines_v1',
  dailyLogs: 'ironcrew_daily_logs_v1',
  reactions: 'ironcrew_reactions_v1',
  draft: 'ironcrew_active_draft_v1',
  dailyIntake: 'ironcrew_daily_intake_v1',
  nutritionDays: 'ironcrew_nutrition_days_v1',
  customFoods: 'ironcrew_custom_foods_v1',
  favFoods: 'ironcrew_fav_foods_v1',
  mealCombos: 'ironcrew_meal_combos_v1',
  customExercises: 'ironcrew_custom_exercises_v1',
  customSupplements: 'ironcrew_custom_supplements_v1',
  hiddenSupplements: 'ironcrew_hidden_supplements_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function routineToSessionExercises(routine: RoutineTemplate): SessionExercise[] {
  return routine.exercises.map((spec, idx) => {
    const exId = `s-${Date.now()}-${idx}`;
    return {
      id: exId,
      exerciseId: spec.exerciseId,
      name: spec.name,
      muscleGroup: spec.muscleGroup,
      supersetGroup: spec.supersetGroup ?? null,
      warmupSets: Array.from({ length: spec.warmupCount }, (_, i) => ({
        id: `${exId}-wu-${i}`,
        phase: 'warmup' as const,
        weight: Math.max(5, Math.round(spec.defaultWeight * 0.5)),
        reps: 10,
        completed: false,
      })),
      workingSets: Array.from({ length: spec.workingCount }, (_, i) => ({
        id: `${exId}-wk-${i}`,
        phase: 'working' as const,
        weight: spec.defaultWeight,
        reps: spec.defaultReps,
        completed: false,
      })),
      cooldownSets: Array.from({ length: spec.cooldownCount }, (_, i) => ({
        id: `${exId}-cd-${i}`,
        phase: 'cooldown' as const,
        weight: Math.max(5, Math.round(spec.defaultWeight * 0.4)),
        reps: 12,
        completed: false,
      })),
    };
  });
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Dumbbell }[] = [
  { id: 'train', label: 'Train', icon: Dumbbell },
  { id: 'crew', label: 'Crew', icon: Users },
  { id: 'audit', label: 'Recovery', icon: HeartPulse },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'transform', label: 'Transform', icon: Camera },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('train');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [crew, setCrew] = useState<CrewInfo | null>(null);

  const currentUid = fbUser?.uid ?? 'local-user';

  const [settings, setSettings] = useState<UserSettings>(() =>
    loadJson<UserSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  );

  const [workouts, setWorkouts] = useState<WorkoutRecord[]>(() =>
    loadJson<WorkoutRecord[]>(
      STORAGE_KEYS.workouts,
      getSeededWorkouts('local-user', DEFAULT_SETTINGS.displayName),
    ),
  );

  const [routines, setRoutines] = useState<RoutineTemplate[]>(() =>
    loadJson<RoutineTemplate[]>(STORAGE_KEYS.routines, STARTER_ROUTINES),
  );

  const [dailyLogs, setDailyLogs] = useState<DailyLogRecord[]>(() => {
    const raw = loadJson<DailyLogRecord[]>(
      STORAGE_KEYS.dailyLogs,
      getSeededDailyLogs('local-user', DEFAULT_SETTINGS.displayName),
    );
    return filterExpiredPosters(raw);
  });

  const [reactions, setReactions] = useState<ReactionRecord[]>(() =>
    loadJson<ReactionRecord[]>(STORAGE_KEYS.reactions, []),
  );

  const [photos, setPhotos] = useState<TransformationPhoto[]>([]);

  const [dailyIntakeMap, setDailyIntakeMap] = useState<Record<string, DailyIntake>>(() =>
    loadJson<Record<string, DailyIntake>>(STORAGE_KEYS.dailyIntake, {}),
  );

  // Local-only private nutrition, supplements, and custom exercise libraries (NEVER synced to Firestore)
  const [nutritionDays, setNutritionDays] = useState<Record<string, NutritionDayState>>(() =>
    loadJson<Record<string, NutritionDayState>>(STORAGE_KEYS.nutritionDays, {}),
  );
  const [customFoods, setCustomFoods] = useState<FoodItem[]>(() =>
    loadJson<FoodItem[]>(STORAGE_KEYS.customFoods, []),
  );
  const [favoriteFoodIds, setFavoriteFoodIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.favFoods, []),
  );
  const [mealCombos, setMealCombos] = useState<SavedMealCombo[]>(() =>
    loadJson<SavedMealCombo[]>(STORAGE_KEYS.mealCombos, []),
  );
  const [customExercises, setCustomExercises] = useState<ExerciseCatalogItem[]>(() =>
    loadJson<ExerciseCatalogItem[]>(STORAGE_KEYS.customExercises, []),
  );
  const [customSupplements, setCustomSupplements] = useState<SupplementItem[]>(() =>
    loadJson<SupplementItem[]>(STORAGE_KEYS.customSupplements, []),
  );
  const [hiddenSupplementIds, setHiddenSupplementIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.hiddenSupplements, []),
  );

  const [nutritionSheetOpen, setNutritionSheetOpen] = useState(false);
  const [nutritionSheetTab, setNutritionSheetTab] = useState<NutritionSheetTab>('food');

  // Guided ?join=CODE crew invite onboarding
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('join')?.trim().toUpperCase();
      return code && /^[A-Z0-9]{6,12}$/.test(code) ? code : null;
    } catch {
      return null;
    }
  });
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Post-workout summary celebration modal
  const [sessionSummary, setSessionSummary] = useState<{
    title: string;
    totalVolume: number;
    workingSetsCount: number;
    prCount: number;
    durationSec: number;
    streakDays: number;
    backfilled: boolean;
  } | null>(null);

  // Keep screen awake during live sessions
  const [wakeLockEnabled, setWakeLockEnabled] = useState(true);

  // Active Workout Draft
  const initialDraft = useMemo(
    () =>
      loadJson<{
        title: string;
        exercises: SessionExercise[];
        elapsedSec: number;
        backfillMode: boolean;
      }>(STORAGE_KEYS.draft, {
        title: STARTER_ROUTINES[0].name,
        exercises: routineToSessionExercises(STARTER_ROUTINES[0]),
        elapsedSec: 0,
        backfillMode: false,
      }),
    [],
  );

  const [activeTitle, setActiveTitle] = useState(initialDraft.title);
  const [sessionExercises, setSessionExercises] = useState<SessionExercise[]>(initialDraft.exercises);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(initialDraft.elapsedSec);
  const [sessionRunning, setSessionRunning] = useState(false);
  const [backfillMode, setBackfillMode] = useState(initialDraft.backfillMode);

  const wakeLock = useWakeLock(wakeLockEnabled && sessionRunning);

  // Floating Emerald Rest Timer
  const [restRemainingSec, setRestRemainingSec] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState(settings.restSeconds);

  const notify = useCallback((text: string, tone: 'success' | 'info' | 'warn' = 'success') => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist local snapshots
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.workouts, JSON.stringify(workouts.slice(0, 80)));
  }, [workouts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(routines.slice(0, 30)));
  }, [routines]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.dailyLogs,
      JSON.stringify(filterExpiredPosters(dailyLogs).slice(0, 40)),
    );
  }, [dailyLogs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reactions, JSON.stringify(reactions.slice(0, 120)));
  }, [reactions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.dailyIntake, JSON.stringify(dailyIntakeMap));
  }, [dailyIntakeMap]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.nutritionDays, JSON.stringify(nutritionDays));
  }, [nutritionDays]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customFoods, JSON.stringify(customFoods));
  }, [customFoods]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.favFoods, JSON.stringify(favoriteFoodIds));
  }, [favoriteFoodIds]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.mealCombos, JSON.stringify(mealCombos));
  }, [mealCombos]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customExercises, JSON.stringify(customExercises));
  }, [customExercises]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customSupplements, JSON.stringify(customSupplements));
  }, [customSupplements]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.hiddenSupplements, JSON.stringify(hiddenSupplementIds));
  }, [hiddenSupplementIds]);

  // Debounce draft saves (never spam storage on ticks)
  useEffect(() => {
    const id = window.setTimeout(() => {
      localStorage.setItem(
        STORAGE_KEYS.draft,
        JSON.stringify({
          title: activeTitle,
          exercises: sessionExercises,
          elapsedSec: sessionElapsedSec,
          backfillMode,
        }),
      );
    }, 600);
    return () => window.clearTimeout(id);
  }, [activeTitle, sessionExercises, sessionElapsedSec, backfillMode]);

  // Load strictly on-device IndexedDB transformation photos
  useEffect(() => {
    getAllLocalPhotos().then(setPhotos).catch(() => {});
  }, []);

  // Startup Firestore connectivity probe + Auth subscription
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load cloud profile & crew when authenticated
  useEffect(() => {
    if (!authReady || !fbUser) {
      setCrew(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const profile = await fetchUserProfile(fbUser.uid);
        let mergedSettings = settings;
        if (profile && !cancelled) {
          mergedSettings = { ...settings, ...profile };
          setSettings(mergedSettings);
        } else if (!cancelled && fbUser.displayName) {
          mergedSettings = {
            ...settings,
            displayName: fbUser.displayName.slice(0, 48),
            avatarInitial: fbUser.displayName.slice(0, 1).toUpperCase(),
          };
          setSettings(mergedSettings);
        }

        const foundCrew = await fetchMyCrew(fbUser.uid, mergedSettings.crewId);
        if (cancelled) return;
        setCrew(foundCrew);

        if (foundCrew) {
          const [cw, cr, cd, crx] = await Promise.all([
            fetchCrewWorkouts(foundCrew.id),
            fetchCrewRoutines(foundCrew.id),
            fetchAndPurgeExpiredDailyLogs(foundCrew.id),
            fetchCrewReactions(foundCrew.id),
          ]);
          if (cancelled) return;
          if (cw.length > 0) setWorkouts(cw);
          if (cr.length > 0) setRoutines(cr);
          if (cd.length > 0) setDailyLogs(cd);
          if (crx.length > 0) setReactions(crx);
        }
      } catch {
        // Keep local-first state smoothly if offline or unverified
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, fbUser?.uid]);

  // Session stopwatch ticker (local state only)
  useEffect(() => {
    if (!sessionRunning) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionRunning]);

  // Floating emerald rest timer countdown
  useEffect(() => {
    if (restRemainingSec === null) return;
    if (restRemainingSec <= 0) {
      setRestRemainingSec(null);
      playRestCompleteChime(Boolean(settings.restSoundMuted));
      triggerHaptic([110, 55, 110]);
      notify('Rest complete — next set ready', 'info');
      return;
    }
    const id = window.setInterval(() => {
      setRestRemainingSec((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemainingSec, settings.restSoundMuted, notify]);

  const todayKey = formatDateKey();
  const yesterdayKey = useMemo(() => {
    const d = new Date(`${todayKey}T12:00:00`);
    d.setDate(d.getDate() - 1);
    return formatDateKey(d);
  }, [todayKey]);

  const todayNutrition: NutritionDayState = nutritionDays[todayKey] ?? {
    entries: [],
    supplementsDone: [],
  };

  const todayMealMacros = useMemo(() => {
    let calories = 0;
    let protein = 0;
    for (const e of todayNutrition.entries) {
      calories += e.calories;
      protein += e.protein;
    }
    return { calories: Math.round(calories), protein: Math.round(protein) };
  }, [todayNutrition.entries]);

  const todayLog = useMemo<DailyLogRecord>(() => {
    const existing = dailyLogs.find((l) => l.dateKey === todayKey && l.authorId === currentUid);
    if (existing) return existing;
    return {
      id: `log-${currentUid}-${todayKey}`,
      authorId: currentUid,
      authorName: settings.displayName,
      dateKey: todayKey,
      waterDone: false,
      foodDone: false,
      workoutDone: workouts.some((w) => w.dateKey === todayKey && w.authorId === currentUid),
      recoveryScore: 82,
      restingHr: 55,
      strain: 12.4,
      sleepHours: 7.5,
      sleepQuality: 85,
      totalVolume: 0,
      streakDay: computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        dailyLogs.filter((d) => d.authorId === currentUid),
      ).currentStreak,
      posterReady: false,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
  }, [dailyLogs, todayKey, currentUid, settings.displayName, workouts]);

  const persistDailyLog = async (next: DailyLogRecord) => {
    setDailyLogs((prev) => {
      const rest = prev.filter((l) => !(l.dateKey === next.dateKey && l.authorId === next.authorId));
      return [next, ...rest];
    });
    if (fbUser && crew) {
      try {
        await saveDailyLogToCloud(crew.id, next);
      } catch {
        notify('Saved locally · Sync will retry online', 'warn');
      }
    }
  };

  const handleToggleDailyTask = async (task: 'waterDone' | 'foodDone' | 'workoutDone') => {
    const updated: DailyLogRecord = {
      ...todayLog,
      [task]: !todayLog[task],
      authorName: settings.displayName,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
    updated.posterReady = updated.waterDone && updated.foodDone && updated.workoutDone;
    const streaks = computeStreaks(
      workouts.filter((w) => w.authorId === currentUid),
      [updated, ...dailyLogs.filter((d) => d.id !== updated.id && d.authorId === currentUid)],
    );
    updated.streakDay = streaks.currentStreak;
    await persistDailyLog(updated);
    if (updated.posterReady && !todayLog.posterReady) {
      notify('Daily cycle closed · Summary poster unlocked', 'success');
    }
  };

  const todayIntakeRaw: DailyIntake = dailyIntakeMap[todayKey] ?? { waterMl: 0, proteinG: 0 };
  const todayIntake: DailyIntake = {
    waterMl: todayIntakeRaw.waterMl,
    proteinG: todayIntakeRaw.proteinG + todayMealMacros.protein,
  };

  const syncFoodGoalStatus = async (totalProteinG: number, totalCalories: number) => {
    const pGoal = settings.proteinTargetG ?? 150;
    const cGoal = settings.calorieTarget ?? 2200;
    const goalMet = totalProteinG >= pGoal || totalCalories >= cGoal * 0.9;
    if (goalMet !== todayLog.foodDone) {
      const updated: DailyLogRecord = {
        ...todayLog,
        foodDone: goalMet,
        authorName: settings.displayName,
        expiresAtMs: Date.now() + EIGHT_DAYS_MS,
        updatedAtMs: Date.now(),
      };
      updated.posterReady = updated.waterDone && updated.foodDone && updated.workoutDone;
      const streaks = computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        [updated, ...dailyLogs.filter((d) => d.id !== updated.id && d.authorId === currentUid)],
      );
      updated.streakDay = streaks.currentStreak;
      await persistDailyLog(updated);
      if (goalMet) notify('Daily nutrition target reached', 'success');
    }
  };

  const handleChangeWater = async (deltaMl: number) => {
    const nextMl = Math.max(0, todayIntakeRaw.waterMl + deltaMl);
    const target = settings.waterTargetMl ?? 3500;
    setDailyIntakeMap((prev) => ({
      ...prev,
      [todayKey]: { waterMl: nextMl, proteinG: todayIntakeRaw.proteinG },
    }));
    triggerHaptic(10);
    const goalMet = nextMl >= target;
    if (goalMet !== todayLog.waterDone) {
      const updated: DailyLogRecord = {
        ...todayLog,
        waterDone: goalMet,
        authorName: settings.displayName,
        expiresAtMs: Date.now() + EIGHT_DAYS_MS,
        updatedAtMs: Date.now(),
      };
      updated.posterReady = updated.waterDone && updated.foodDone && updated.workoutDone;
      const streaks = computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        [updated, ...dailyLogs.filter((d) => d.id !== updated.id && d.authorId === currentUid)],
      );
      updated.streakDay = streaks.currentStreak;
      await persistDailyLog(updated);
      if (goalMet) notify('Hydration target reached', 'success');
    }
  };

  const handleChangeProtein = async (deltaG: number) => {
    const nextOffset = Math.max(0, todayIntakeRaw.proteinG + deltaG);
    setDailyIntakeMap((prev) => ({
      ...prev,
      [todayKey]: { waterMl: todayIntakeRaw.waterMl, proteinG: nextOffset },
    }));
    triggerHaptic(10);
    await syncFoodGoalStatus(nextOffset + todayMealMacros.protein, todayMealMacros.calories);
  };

  const openNutrition = (tab: NutritionSheetTab = 'food') => {
    setNutritionSheetTab(tab);
    setNutritionSheetOpen(true);
  };

  const handleAddFoodEntry = async (entry: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>) => {
    const newEntry: FoodLogEntry = {
      ...entry,
      id: `fd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      loggedAtMs: Date.now(),
    };
    const nextEntries = [newEntry, ...todayNutrition.entries];
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: { ...todayNutrition, entries: nextEntries },
    }));
    const newCal = Math.round(nextEntries.reduce((a, e) => a + e.calories, 0));
    const newProt = Math.round(nextEntries.reduce((a, e) => a + e.protein, 0));
    await syncFoodGoalStatus(newProt + todayIntakeRaw.proteinG, newCal);
  };

  const handleRemoveFoodEntry = (entryId: string) => {
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: {
        ...todayNutrition,
        entries: todayNutrition.entries.filter((e) => e.id !== entryId),
      },
    }));
  };

  const handleCopyYesterdayMeals = async () => {
    const yEntries = nutritionDays[yesterdayKey]?.entries ?? [];
    if (yEntries.length === 0) return;
    const cloned: FoodLogEntry[] = yEntries.map((e, i) => ({
      ...e,
      id: `fd-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      loggedAtMs: Date.now(),
    }));
    const nextEntries = [...cloned, ...todayNutrition.entries];
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: { ...todayNutrition, entries: nextEntries },
    }));
    const newCal = Math.round(nextEntries.reduce((a, e) => a + e.calories, 0));
    const newProt = Math.round(nextEntries.reduce((a, e) => a + e.protein, 0));
    await syncFoodGoalStatus(newProt + todayIntakeRaw.proteinG, newCal);
    notify(`Copied ${cloned.length} items from yesterday`, 'success');
  };

  const handleToggleFavoriteFood = (foodId: string) => {
    setFavoriteFoodIds((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [foodId, ...prev],
    );
  };

  const handleAddCustomFood = (food: Omit<FoodItem, 'id' | 'isCustom'>) => {
    const created: FoodItem = {
      ...food,
      id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      isCustom: true,
    };
    setCustomFoods((prev) => [created, ...prev]);
  };

  const handleSaveComboFromMeal = (name: string, meal: MealSlot) => {
    const items = todayNutrition.entries
      .filter((e) => e.meal === meal)
      .map(({ id: _id, loggedAtMs: _t, ...rest }) => rest);
    if (items.length === 0) return;
    setMealCombos((prev) => [{ id: `cb-${Date.now()}`, name, items }, ...prev]);
  };

  const handleLogCombo = async (combo: SavedMealCombo, meal: MealSlot) => {
    const cloned: FoodLogEntry[] = combo.items.map((item, i) => ({
      ...item,
      meal,
      id: `fd-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      loggedAtMs: Date.now(),
    }));
    const nextEntries = [...cloned, ...todayNutrition.entries];
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: { ...todayNutrition, entries: nextEntries },
    }));
    const newCal = Math.round(nextEntries.reduce((a, e) => a + e.calories, 0));
    const newProt = Math.round(nextEntries.reduce((a, e) => a + e.protein, 0));
    await syncFoodGoalStatus(newProt + todayIntakeRaw.proteinG, newCal);
  };

  const handleDeleteCombo = (comboId: string) => {
    setMealCombos((prev) => prev.filter((c) => c.id !== comboId));
  };

  const handleToggleSupplement = (suppId: string) => {
    const done = todayNutrition.supplementsDone.includes(suppId)
      ? todayNutrition.supplementsDone.filter((id) => id !== suppId)
      : [...todayNutrition.supplementsDone, suppId];
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: { ...todayNutrition, supplementsDone: done },
    }));
  };

  const handleAddCustomSupplement = (supp: Omit<SupplementItem, 'id' | 'isCustom'>) => {
    const created: SupplementItem = {
      ...supp,
      id: `cs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      isCustom: true,
    };
    setCustomSupplements((prev) => [...prev, created]);
  };

  const handleHideSupplement = (suppId: string) => {
    setHiddenSupplementIds((prev) => (prev.includes(suppId) ? prev : [...prev, suppId]));
  };

  const handleRestoreHiddenSupplements = () => {
    setHiddenSupplementIds([]);
    notify('Restored hidden supplements', 'info');
  };

  const handleAddCustomExercise = (
    item: Omit<ExerciseCatalogItem, 'id' | 'isCustom' | 'swaps'>,
  ): ExerciseCatalogItem => {
    const created: ExerciseCatalogItem = {
      ...item,
      id: `cx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      swaps: [],
      isCustom: true,
    };
    setCustomExercises((prev) => [created, ...prev]);
    return created;
  };

  const handleUpdateTodayMetrics = async (
    patch: Partial<
      Pick<DailyLogRecord, 'recoveryScore' | 'restingHr' | 'strain' | 'sleepHours' | 'sleepQuality'>
    >,
  ) => {
    const updated: DailyLogRecord = {
      ...todayLog,
      ...patch,
      authorName: settings.displayName,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
    await persistDailyLog(updated);
  };

  const handleFinishSession = async () => {
    const { totalVolume, workingSetsCount, bestE1rm } = computeWorkoutMetrics(sessionExercises);
    if (workingSetsCount === 0) {
      notify('Check off at least one working set before finishing', 'warn');
      return;
    }
    const myHistory = workouts.filter((w) => w.authorId === currentUid);
    const prCount = countNewPRs(sessionExercises, myHistory);
    const isBackfilled = backfillMode || !isWithinTrainingWindow(settings);

    const record: WorkoutRecord = {
      id: `wk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      authorId: currentUid,
      authorName: settings.displayName,
      title: activeTitle.trim() || 'Workout',
      dateKey: todayKey,
      exercises: sessionExercises,
      totalVolume,
      workingSetsCount,
      prCount,
      bestE1rm,
      durationSec: Math.max(60, sessionElapsedSec),
      backfilled: isBackfilled,
      createdAtMs: Date.now(),
    };

    const nextWorkouts = [record, ...workouts];
    setWorkouts(nextWorkouts);
    setSessionRunning(false);
    setRestRemainingSec(null);
    setSessionElapsedSec(0);

    // Reset checkmarks cleanly for next session
    setSessionExercises((prev) =>
      prev.map((ex) => ({
        ...ex,
        warmupSets: ex.warmupSets.map((s) => ({ ...s, completed: false })),
        workingSets: ex.workingSets.map((s) => ({ ...s, completed: false })),
        cooldownSets: ex.cooldownSets.map((s) => ({ ...s, completed: false })),
      })),
    );

    // Update today's daily log
    const nextLog: DailyLogRecord = {
      ...todayLog,
      workoutDone: true,
      totalVolume: todayLog.totalVolume + totalVolume,
      posterReady: todayLog.waterDone && todayLog.foodDone,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
    const streak = computeStreaks(
      nextWorkouts.filter((w) => w.authorId === currentUid),
      [nextLog, ...dailyLogs.filter((l) => l.id !== nextLog.id && l.authorId === currentUid)],
    );
    nextLog.streakDay = streak.currentStreak;
    await persistDailyLog(nextLog);

    if (fbUser && crew) {
      try {
        await saveWorkoutToCloud(crew.id, record);
        await upsertUserProfile(fbUser.uid, settings, streak.currentStreak, streak.bestStreak, streak.monthlySessions);
      } catch {
        notify('Logged locally · Cloud sync pending', 'warn');
      }
    }

    triggerHaptic([45, 30, 80]);
    setSessionSummary({
      title: record.title,
      totalVolume: record.totalVolume,
      workingSetsCount: record.workingSetsCount,
      prCount: record.prCount,
      durationSec: record.durationSec,
      streakDays: streak.currentStreak,
      backfilled: record.backfilled,
    });
  };

  const handleSaveAsRoutine = async (name: string, focus: string) => {
    const rt: RoutineTemplate = {
      id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: currentUid,
      authorName: settings.displayName,
      name,
      focus,
      cloneCount: 0,
      updatedAtMs: Date.now(),
      exercises: sessionExercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        warmupCount: ex.warmupSets.length,
        workingCount: ex.workingSets.length,
        cooldownCount: ex.cooldownSets.length,
        defaultWeight: ex.workingSets[0]?.weight ?? 40,
        defaultReps: ex.workingSets[0]?.reps ?? 8,
        supersetGroup: ex.supersetGroup ?? null,
      })),
    };
    setRoutines((prev) => [rt, ...prev]);
    if (fbUser && crew) {
      try {
        await saveRoutineToCloud(crew.id, rt);
      } catch {
        // Keep local copy
      }
    }
    notify(`Saved routine "${name}"`, 'success');
  };

  const handleCloneRoutine = async (routine: RoutineTemplate) => {
    setRoutines((prev) => [routine, ...prev]);
    if (fbUser && crew) {
      try {
        await saveRoutineToCloud(crew.id, routine);
        if (routines.some((r) => r.id === routine.id)) {
          await incrementRoutineClone(crew.id, routine.id);
        }
      } catch {
        // Keep local clone
      }
    }
  };

  const handleStartRoutine = (routine: RoutineTemplate) => {
    setActiveTitle(routine.name);
    setSessionExercises(routineToSessionExercises(routine));
    setSessionElapsedSec(0);
    setSessionRunning(true);
    setRestRemainingSec(null);
    notify(`Loaded ${routine.name}`, 'info');
  };

  const handleReact = async (targetId: string, kind: ReactionKind) => {
    const optimistic: ReactionRecord = {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: currentUid,
      targetId,
      kind,
      createdAtMs: Date.now(),
    };
    setReactions((prev) => [optimistic, ...prev]);
    if (fbUser && crew) {
      try {
        await addReactionToCloud(crew.id, fbUser.uid, targetId, kind);
      } catch {
        // Keep local reaction feedback
      }
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google', 'success');
    } catch {
      notify('Google sign-in was closed or blocked', 'warn');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setCrew(null);
    notify('Signed out · Continuing locally', 'info');
  };

  const handleCreateCrew = async (name: string) => {
    if (!fbUser) return;
    try {
      const created = await createCrewInCloud(fbUser.uid, name);
      setCrew(created);
      const nextSettings = { ...settings, crewId: created.id };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs);
      await upsertUserProfile(fbUser.uid, nextSettings, s.currentStreak, s.bestStreak, s.monthlySessions);
      notify(`Created ${created.name} · Code ${created.inviteCode}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create crew', 'warn');
    }
  };

  const handleJoinCrew = async (code: string) => {
    if (!fbUser) return;
    try {
      const joined = await joinCrewByCode(fbUser.uid, code);
      setCrew(joined);
      const nextSettings = { ...settings, crewId: joined.id };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs);
      await upsertUserProfile(fbUser.uid, nextSettings, s.currentStreak, s.bestStreak, s.monthlySessions);
      notify(`Joined ${joined.name}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not join crew', 'warn');
    }
  };

  const handleLeaveCrew = async () => {
    if (!fbUser || !crew) return;
    try {
      await leaveCrewInCloud(fbUser.uid, crew.id);
      setCrew(null);
      setSettings((prev) => ({ ...prev, crewId: undefined }));
      notify('Left crew', 'info');
    } catch {
      notify('Could not leave crew', 'warn');
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    setRestTotalSec(next.restSeconds);
    if (fbUser) {
      try {
        const s = computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs);
        await upsertUserProfile(fbUser.uid, next, s.currentStreak, s.bestStreak, s.monthlySessions);
      } catch {
        // Local copy already saved
      }
    }
    notify('Preferences saved', 'success');
  };

  const clearInviteQueryParam = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
  };

  const handleDismissInvite = () => {
    setPendingInviteCode(null);
    setInviteError(null);
    clearInviteQueryParam();
  };

  const handleConfirmInviteJoin = async () => {
    if (!fbUser || !pendingInviteCode) return;
    setJoiningInvite(true);
    setInviteError(null);
    try {
      const joined = await joinCrewByCode(fbUser.uid, pendingInviteCode);
      setCrew(joined);
      const nextSettings = { ...settings, crewId: joined.id };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs);
      await upsertUserProfile(fbUser.uid, nextSettings, s.currentStreak, s.bestStreak, s.monthlySessions);
      notify(`Joined ${joined.name}`, 'success');
      setPendingInviteCode(null);
      clearInviteQueryParam();
      setActiveTab('crew');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not join crew with that code');
    } finally {
      setJoiningInvite(false);
    }
  };

  const handleExportBackup = () => {
    try {
      const payload = {
        version: 2,
        exportedAt: new Date().toISOString(),
        settings,
        workouts,
        routines,
        dailyLogs,
        dailyIntakeMap,
        nutritionDays,
        customFoods,
        favoriteFoodIds,
        mealCombos,
        customExercises,
        customSupplements,
        hiddenSupplementIds,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ironcrew-backup-${todayKey}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Exported backup v2 (${workouts.length} sessions)`, 'success');
    } catch {
      notify('Could not export JSON backup', 'warn');
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<{
        version: number;
        settings: UserSettings;
        workouts: WorkoutRecord[];
        routines: RoutineTemplate[];
        dailyLogs: DailyLogRecord[];
        dailyIntakeMap: Record<string, DailyIntake>;
        nutritionDays: Record<string, NutritionDayState>;
        customFoods: FoodItem[];
        favoriteFoodIds: string[];
        mealCombos: SavedMealCombo[];
        customExercises: ExerciseCatalogItem[];
        customSupplements: SupplementItem[];
        hiddenSupplementIds: string[];
      }>;
      if (
        !parsed ||
        !Array.isArray(parsed.workouts) ||
        !Array.isArray(parsed.routines) ||
        !Array.isArray(parsed.dailyLogs)
      ) {
        notify('Invalid backup file format', 'warn');
        return;
      }
      if (parsed.settings) {
        setSettings((prev) => ({ ...prev, ...parsed.settings }));
      }
      setWorkouts(parsed.workouts);
      setRoutines(parsed.routines);
      setDailyLogs(filterExpiredPosters(parsed.dailyLogs));
      if (parsed.dailyIntakeMap && typeof parsed.dailyIntakeMap === 'object') {
        setDailyIntakeMap(parsed.dailyIntakeMap);
      }
      // v2 fields (backward-compatible with v1 backups)
      if (parsed.nutritionDays && typeof parsed.nutritionDays === 'object') {
        setNutritionDays(parsed.nutritionDays);
      }
      if (Array.isArray(parsed.customFoods)) setCustomFoods(parsed.customFoods);
      if (Array.isArray(parsed.favoriteFoodIds)) setFavoriteFoodIds(parsed.favoriteFoodIds);
      if (Array.isArray(parsed.mealCombos)) setMealCombos(parsed.mealCombos);
      if (Array.isArray(parsed.customExercises)) setCustomExercises(parsed.customExercises);
      if (Array.isArray(parsed.customSupplements)) setCustomSupplements(parsed.customSupplements);
      if (Array.isArray(parsed.hiddenSupplementIds)) setHiddenSupplementIds(parsed.hiddenSupplementIds);
      notify(
        `Restored ${parsed.workouts.length} sessions · ${parsed.routines.length} routines`,
        'success',
      );
    } catch {
      notify('Could not read JSON backup file', 'warn');
    }
  };

  const handleResetSampleData = () => {
    setWorkouts(getSeededWorkouts(currentUid, settings.displayName));
    setRoutines(STARTER_ROUTINES);
    setDailyLogs(getSeededDailyLogs(currentUid, settings.displayName));
    notify('Starter workout logs restored', 'info');
  };

  const handleAddPhoto = async (photo: TransformationPhoto) => {
    await saveLocalPhoto(photo);
    setPhotos((prev) => [photo, ...prev]);
  };

  const handleDeletePhoto = async (id: string) => {
    await deleteLocalPhoto(id);
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    notify('Photo removed from this device', 'info');
  };

  const handleDeleteWorkout = (id: string) => {
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
    notify('Session removed from local history', 'info');
  };

  return (
    <div className="min-h-dvh bg-[#0A0A0F] text-[#F4F4F6]">
      {/* Top Bar Contract: 3 clean zones on desktop, compact 52px on mobile */}
      <header className="sticky top-0 z-30 border-b border-[#232332] bg-[#0A0A0F]/92 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('train');
            }}
            className="text-lg font-bold tracking-tight text-[#F4F4F6] whitespace-nowrap shrink-0"
          >
            IronCrew
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-[#00E5A0]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute -bottom-[17px] left-0 right-0 h-0.5 bg-[#00E5A0]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open preferences"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#232332] bg-[#14141C] text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main id="top" className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 md:pb-12 lg:px-8">
        {activeTab === 'train' && (
          <TrainView
            settings={settings}
            routines={routines}
            activeTitle={activeTitle}
            onChangeTitle={setActiveTitle}
            sessionExercises={sessionExercises}
            onUpdateExercises={setSessionExercises}
            sessionRunning={sessionRunning}
            sessionElapsedSec={sessionElapsedSec}
            backfillMode={backfillMode}
            onToggleBackfill={() => {
              setBackfillMode((v) => {
                const next = !v;
                if (next) setRestRemainingSec(null);
                notify(next ? 'Backfill mode on · Rest timers paused' : 'Live session mode restored', 'info');
                return next;
              });
            }}
            onStartOrResume={() => setSessionRunning(true)}
            onPauseSession={() => setSessionRunning(false)}
            onFinishSession={handleFinishSession}
            onStartRoutine={handleStartRoutine}
            onSaveAsRoutine={handleSaveAsRoutine}
            onCloneRoutine={handleCloneRoutine}
            restRemainingSec={restRemainingSec}
            restTotalSec={restTotalSec}
            onAdjustRest={(delta) =>
              setRestRemainingSec((prev) => (prev === null ? null : Math.max(5, prev + delta)))
            }
            onDismissRest={() => setRestRemainingSec(null)}
            onCompleteWorkingSetTriggerRest={(exerciseId) => {
              const catalogItem = [...customExercises, ...EXERCISE_CATALOG].find(
                (c) => c.id === exerciseId,
              );
              const smartSec = getSmartRestSeconds(
                catalogItem,
                settings.restSeconds,
                settings.smartRestEnabled !== false,
              );
              setRestTotalSec(smartSec);
              setRestRemainingSec(smartSec);
            }}
            onNotify={notify}
            currentUid={currentUid}
            currentName={settings.displayName}
            recentWorkouts={workouts}
            restSoundMuted={Boolean(settings.restSoundMuted)}
            onToggleRestMute={() => {
              setSettings((prev) => {
                const muted = !prev.restSoundMuted;
                notify(muted ? 'Rest chime muted' : 'Rest chime enabled', 'info');
                return { ...prev, restSoundMuted: muted };
              });
            }}
            wakeLockSupported={wakeLock.supported}
            wakeLockActive={wakeLock.active}
            wakeLockEnabled={wakeLockEnabled}
            onToggleWakeLock={() => {
              setWakeLockEnabled((v) => {
                const next = !v;
                notify(next ? 'Screen will stay awake during sessions' : 'Normal screen sleep restored', 'info');
                return next;
              });
            }}
            customExercises={customExercises}
            onAddCustomExercise={handleAddCustomExercise}
          />
        )}

        {activeTab === 'crew' && (
          <CrewView
            settings={settings}
            userSignedIn={Boolean(fbUser)}
            onSignIn={handleSignIn}
            crew={crew}
            onCreateCrew={handleCreateCrew}
            onJoinCrew={handleJoinCrew}
            onLeaveCrew={handleLeaveCrew}
            workouts={workouts}
            dailyLogs={dailyLogs}
            todayLog={todayLog}
            onToggleDailyTask={handleToggleDailyTask}
            reactions={reactions}
            onReact={handleReact}
            currentUid={currentUid}
            onNotify={notify}
            todayIntake={todayIntake}
            onChangeWater={handleChangeWater}
            onChangeProtein={handleChangeProtein}
            caloriesLogged={todayMealMacros.calories}
            supplementsDoneCount={todayNutrition.supplementsDone.length}
            onOpenNutrition={openNutrition}
          />
        )}

        {activeTab === 'audit' && (
          <AuditView
            settings={settings}
            todayLog={todayLog}
            dailyLogs={dailyLogs}
            workouts={workouts}
            currentUid={currentUid}
            onUpdateTodayMetrics={handleUpdateTodayMetrics}
            onToggleDailyTask={handleToggleDailyTask}
            onJumpToTrain={() => setActiveTab('train')}
            onNotify={notify}
            todayIntake={todayIntake}
            onChangeWater={handleChangeWater}
            onChangeProtein={handleChangeProtein}
            caloriesLogged={todayMealMacros.calories}
            supplementsDoneCount={todayNutrition.supplementsDone.length}
            onOpenNutrition={openNutrition}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView
            settings={settings}
            workouts={workouts}
            dailyLogs={dailyLogs}
            currentUid={currentUid}
            onDeleteWorkout={handleDeleteWorkout}
            nutritionDays={nutritionDays}
            dailyIntakeMap={dailyIntakeMap}
          />
        )}

        {activeTab === 'transform' && (
          <TransformView
            settings={settings}
            photos={photos}
            onAddPhoto={handleAddPhoto}
            onDeletePhoto={handleDeletePhoto}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Fixed Thumb Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#232332] bg-[#0A0A0F]/95 backdrop-blur-md md:hidden pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#00E5A0]' : 'text-[#8E8EA0]'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[11px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
        userSignedIn={Boolean(fbUser)}
        userEmail={fbUser?.email}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onResetSampleData={handleResetSampleData}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      <SessionCompleteModal
        summary={sessionSummary}
        unit={settings.weightUnit}
        onClose={() => setSessionSummary(null)}
        onGoToCrew={() => setActiveTab('crew')}
      />

      <InviteJoinModal
        inviteCode={pendingInviteCode}
        userSignedIn={Boolean(fbUser)}
        joining={joiningInvite}
        error={inviteError}
        onDismiss={handleDismissInvite}
        onSignIn={handleSignIn}
        onConfirmJoin={handleConfirmInviteJoin}
      />

      <NutritionSheet
        open={nutritionSheetOpen}
        initialTab={nutritionSheetTab}
        onClose={() => setNutritionSheetOpen(false)}
        dateKey={todayKey}
        yesterdayKey={yesterdayKey}
        settings={settings}
        dayState={todayNutrition}
        allDays={nutritionDays}
        waterMl={todayIntakeRaw.waterMl}
        manualProteinOffsetG={todayIntakeRaw.proteinG}
        customFoods={customFoods}
        favoriteFoodIds={favoriteFoodIds}
        mealCombos={mealCombos}
        customSupplements={customSupplements}
        hiddenSupplementIds={hiddenSupplementIds}
        onAddFoodEntry={handleAddFoodEntry}
        onRemoveFoodEntry={handleRemoveFoodEntry}
        onCopyYesterdayMeals={handleCopyYesterdayMeals}
        onToggleFavoriteFood={handleToggleFavoriteFood}
        onAddCustomFood={handleAddCustomFood}
        onSaveComboFromMeal={handleSaveComboFromMeal}
        onLogCombo={handleLogCombo}
        onDeleteCombo={handleDeleteCombo}
        onToggleSupplement={handleToggleSupplement}
        onAddCustomSupplement={handleAddCustomSupplement}
        onHideSupplement={handleHideSupplement}
        onRestoreHiddenSupplements={handleRestoreHiddenSupplements}
        onChangeWater={handleChangeWater}
        onNotify={notify}
      />

      <Toast toast={toast} />
      <OfflineIndicator />
    </div>
  );
}
