import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  Dumbbell,
  HeartPulse,
  Moon,
  Settings,
  Sun,
  Users,
  Utensils,
} from 'lucide-react';
import type {
  AppTab,
  BarcodeCacheEntry,
  BiometricDayRecord,
  BodyMeasurementEntry,
  BugReportRecord,
  CardioActivityRecord,
  CrewAlertItem,
  CrewGymConfig,
  CrewInfo,
  CrewMemberProfile,
  DailyLogRecord,
  ExerciseCatalogItem,
  FoodItem,
  FoodLogEntry,
  LocalCardioSession,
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
  buildWarmupSets,
  computeIronRank,
  computeStreaks,
  computeWorkoutMetrics,
  countNewPRs,
  EIGHT_DAYS_MS,
  filterExpiredPosters,
  formatShortVolume,
  generateCooldownWeight,
  getDailyMomentumCopy,
  getSmartRestSeconds,
  isPlaceholderDisplayName,
  isWithinTrainingWindow,
  roundToGymWeight,
} from './lib/analytics';
import {
  clearCrewGymInCloud,
  createCrewInCloud,
  deleteCardioActivityFromCloud,
  deleteRoutineFromCloud,
  deleteWorkoutFromCloud,
  fetchMyCrew,
  fetchUserProfile,
  incrementRoutineClone,
  joinCrewByCode,
  leaveCrewInCloud,
  makeReactionId,
  saveCardioActivityToCloud,
  saveDailyLogToCloud,
  saveRoutineToCloud,
  saveWorkoutToCloud,
  subscribeCrewData,
  toggleReactionInCloud,
  updateCrewGymInCloud,
  updateGymPresenceInCloud,
  updateRoutineInCloud,
  upsertCrewMemberProfile,
  upsertUserProfile,
} from './lib/crewService';
import {
  computeTotalCardioXp,
  formatDistanceKm,
  formatDurationClock,
  formatPace,
  haversineMeters,
  isMemberAtGymNow,
} from './lib/geoActivity';
import { buildEntriesFromRecipe } from './lib/recipes';
import { sortMeasurementsDesc } from './lib/bodyMeasurements';
import { getMealSchedule, getMissedMealSlotsForNow } from './lib/mealWindows';
import { fetchBugReportsForAdmin, isAdminUser } from './lib/bugReportService';
import { auth, testFirestoreConnection } from './lib/firebase';
import { signInWithGoogleSmart, signOutSmart, type SignInErrorKind } from './lib/nativeAuth';
import {
  loadSavedSoundPrefs,
  playMealReminderChime,
  playRestCompleteChime,
  saveSoundPrefs,
  triggerHaptic,
  useWakeLock,
} from './lib/feedback';
import {
  deleteLocalPhoto,
  getAllLocalPhotos,
  kvGet,
  kvSet,
  replaceAllLocalPhotos,
  saveLocalPhoto,
} from './lib/indexedDb';
import {
  computeEstimatedRecovery,
  computeEstimatedStrain,
  syncHealthConnectRange,
} from './lib/healthConnect';
import {
  APP_VERSION,
  APP_VERSION_CODE,
  applySystemBarsForTheme,
  CURRENT_RELEASE_NOTES,
  cancelMealWindowReminder,
  cancelRestNotification,
  checkForApkUpdate,
  initNativeShell,
  registerAppResumeListener,
  registerHardwareBackButton,
  registerNotificationTapListener,
  scheduleEveningAuditReminder,
  scheduleMealWindowReminders,
  scheduleRestNotification,
  sendCrewAlertNotification,
  type RemoteVersionInfo,
} from './lib/nativeBridge';
import { AuditView } from './components/AuditView';
import { AuthSheetModal } from './components/AuthSheetModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { BodyProfileModal } from './components/BodyProfileModal';
import { MeasurementLogModal } from './components/MeasurementLogModal';
import { RecipeBuilderModal } from './components/RecipeBuilderModal';
import { BugReportModal } from './components/BugReportModal';
import { CrewView } from './components/CrewView';
import type { DailyIntake } from './components/DailyTargetsCard';
import { FuelView } from './components/FuelView';
import { GymLocationModal } from './components/GymLocationModal';
import { InviteJoinModal } from './components/InviteJoinModal';
import { NutritionSheet, type NutritionSheetTab } from './components/NutritionSheet';
import { OnboardingExperience } from './components/OnboardingExperience';
import { RunTrackerModal } from './components/RunTrackerModal';
import { getCurrentCoords } from './lib/locationBridge';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PosterPreviewModal } from './components/PosterPreviewModal';
import { ProgressView } from './components/ProgressView';
import { PromoReelModal } from './components/PromoReelModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SessionCompleteModal } from './components/SessionCompleteModal';
import { SettingsModal } from './components/SettingsModal';
import { Toast, type ToastMessage } from './components/Toast';
import { TrainView } from './components/TrainView';
import { TransformView } from './components/TransformView';
import { UpdateBanner } from './components/UpdateBanner';
import { UpdateModal } from './components/UpdateModal';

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
  dismissedUpdate: 'ironcrew_dismissed_update_v1',
  lastSeenVersionCode: 'ironcrew_last_seen_version_code_v1',
  lastSeenCrewAlertMs: 'ironcrew_last_seen_crew_alert_ms_v1',
  onboardingDone: 'ironcrew_onboarding_done_v1',
};

const VAULT_KEYS = {
  migrated: 'vault_migrated_v2',
  workouts: 'workouts',
  routines: 'routines',
  dailyLogs: 'dailyLogs',
  reactions: 'reactions',
  dailyIntakeMap: 'dailyIntakeMap',
  nutritionDays: 'nutritionDays',
  customFoods: 'customFoods',
  favoriteFoodIds: 'favoriteFoodIds',
  mealCombos: 'mealCombos',
  customExercises: 'customExercises',
  customSupplements: 'customSupplements',
  hiddenSupplementIds: 'hiddenSupplementIds',
  biometricsMap: 'biometricsMap',
  barcodeCache: 'barcodeCache',
  bodyMeasurements: 'bodyMeasurements',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const MAIN_MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner'];

function getLoggedMainMeals(entries: FoodLogEntry[]): MealSlot[] {
  return MAIN_MEAL_SLOTS.filter((slot) => entries.some((e) => e.meal === slot));
}

function routineToSessionExercises(
  routine: RoutineTemplate,
  unit: 'kg' | 'lb' = 'kg',
): SessionExercise[] {
  return routine.exercises.map((spec, idx) => {
    const exId = `s-${Date.now()}-${idx}`;
    const catalogItem = EXERCISE_CATALOG.find((c) => c.id === spec.exerciseId);
    const equipment = catalogItem?.equipment;
    const workingWeight = spec.defaultWeight > 0 ? spec.defaultWeight : 0;
    const warmupPlan = buildWarmupSets(workingWeight, spec.warmupCount, unit, equipment);
    const cooldownWeight = generateCooldownWeight(workingWeight, unit, equipment);
    return {
      id: exId,
      exerciseId: spec.exerciseId,
      name: spec.name,
      muscleGroup: spec.muscleGroup,
      supersetGroup: spec.supersetGroup ?? null,
      warmupSets: warmupPlan.map((wu, i) => ({
        id: `${exId}-wu-${i}`,
        phase: 'warmup' as const,
        weight: wu.weight,
        reps: wu.reps,
        completed: false,
      })),
      workingSets: Array.from({ length: spec.workingCount }, (_, i) => ({
        id: `${exId}-wk-${i}`,
        phase: 'working' as const,
        weight: workingWeight,
        reps: spec.defaultReps,
        completed: false,
      })),
      cooldownSets: Array.from({ length: spec.cooldownCount }, (_, i) => ({
        id: `${exId}-cd-${i}`,
        phase: 'cooldown' as const,
        weight: cooldownWeight,
        reps: 12,
        completed: false,
      })),
    };
  });
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Dumbbell }[] = [
  { id: 'train', label: 'Train', icon: Dumbbell },
  { id: 'fuel', label: 'Fuel', icon: Utensils },
  { id: 'crew', label: 'Crew', icon: Users },
  { id: 'audit', label: 'Recovery', icon: HeartPulse },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('train');
  const [progressSubTab, setProgressSubTab] = useState<'strength' | 'transform'>('strength');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.onboardingDone) !== 'true';
    } catch {
      return true;
    }
  });
  const [signingIn, setSigningIn] = useState(false);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  const [signInErrorKind, setSignInErrorKind] = useState<SignInErrorKind | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [bodyProfileOpen, setBodyProfileOpen] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [promoReelOpen, setPromoReelOpen] = useState(false);
  const [adminBugReports, setAdminBugReports] = useState<BugReportRecord[]>([]);
  const [adminBugsLoading, setAdminBugsLoading] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [crew, setCrew] = useState<CrewInfo | null>(null);
  const [crewMembers, setCrewMembers] = useState<CrewMemberProfile[]>([]);
  const [cardioActivities, setCardioActivities] = useState<CardioActivityRecord[]>([]);
  const [localCardioSessions, setLocalCardioSessions] = useState<LocalCardioSession[]>(() => {
    try {
      const raw = localStorage.getItem('ironcrew:cardioSessions');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [gymPinOpen, setGymPinOpen] = useState(false);
  const [runTrackerOpen, setRunTrackerOpen] = useState(false);
  const [restDayKeys, setRestDayKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('ironcrew:restDays');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
    } catch {
      return [];
    }
  });
  const prevAtGymMapRef = useRef<Map<string, boolean> | null>(null);
  const seenCardioIdsRef = useRef<Set<string> | null>(null);

  const currentUid = fbUser?.uid ?? 'local-user';

  // Reactive dateKey that rolls over cleanly across midnight & app resume
  const [todayKey, setTodayKey] = useState<string>(() => formatDateKey());
  const [vaultReady, setVaultReady] = useState(false);
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteVersionInfo | null>(null);
  const [whatsNew, setWhatsNew] = useState<{ version: string; highlights: string[] } | null>(null);
  const [syncingHealth, setSyncingHealth] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(() => {
    const saved = loadJson<UserSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
    const soundPrefs = loadSavedSoundPrefs();
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      restSoundVolume: soundPrefs.volume ?? saved.restSoundVolume ?? DEFAULT_SETTINGS.restSoundVolume,
      restSoundMuted: soundPrefs.muted ?? saved.restSoundMuted ?? DEFAULT_SETTINGS.restSoundMuted,
    };
  });

  // Clean Jan 1 start: zero fake/seeded demo workouts or daily logs on fresh installs
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [routines, setRoutines] = useState<RoutineTemplate[]>(STARTER_ROUTINES);
  const [dailyLogs, setDailyLogs] = useState<DailyLogRecord[]>([]);
  const [reactions, setReactions] = useState<ReactionRecord[]>([]);
  const [photos, setPhotos] = useState<TransformationPhoto[]>([]);
  const [dailyIntakeMap, setDailyIntakeMap] = useState<Record<string, DailyIntake>>({});

  // Strictly on-device private wearable biometrics, nutrition, supplements, and custom libraries
  const [biometricsMap, setBiometricsMap] = useState<Record<string, BiometricDayRecord>>({});
  const [nutritionDays, setNutritionDays] = useState<Record<string, NutritionDayState>>({});
  const [customFoods, setCustomFoods] = useState<FoodItem[]>([]);
  const [favoriteFoodIds, setFavoriteFoodIds] = useState<string[]>([]);
  const [mealCombos, setMealCombos] = useState<SavedMealCombo[]>([]);
  const [customExercises, setCustomExercises] = useState<ExerciseCatalogItem[]>([]);
  const [customSupplements, setCustomSupplements] = useState<SupplementItem[]>([]);
  const [hiddenSupplementIds, setHiddenSupplementIds] = useState<string[]>([]);
  const [barcodeCache, setBarcodeCache] = useState<Record<string, BarcodeCacheEntry>>({});
  const [bodyMeasurements, setBodyMeasurements] = useState<BodyMeasurementEntry[]>([]);

  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [measurementModalOpen, setMeasurementModalOpen] = useState(false);
  const [editingMeasurement, setEditingMeasurement] = useState<BodyMeasurementEntry | null>(null);

  const [nutritionSheetOpen, setNutritionSheetOpen] = useState(false);
  const [nutritionSheetTab, setNutritionSheetTab] = useState<NutritionSheetTab>('food');
  const [nutritionSheetMealSlot, setNutritionSheetMealSlot] = useState<MealSlot | undefined>(undefined);
  const [previewPosterLog, setPreviewPosterLog] = useState<DailyLogRecord | null>(null);
  const [lastSeenCrewAlertMs, setLastSeenCrewAlertMs] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.lastSeenCrewAlertMs) || '0');
      return Number.isFinite(saved) ? saved : 0;
    } catch {
      return 0;
    }
  });
  const seenLiveEventIdsRef = useRef<Set<string> | null>(null);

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
        exercises: routineToSessionExercises(STARTER_ROUTINES[0], settings.weightUnit),
        elapsedSec: 0,
        backfillMode: false,
      }),
    [],
  );

  const [activeTitle, setActiveTitle] = useState(initialDraft.title);
  const [sessionExercises, setSessionExercises] = useState<SessionExercise[]>(initialDraft.exercises);
  const sessionExercisesRef = useRef<SessionExercise[]>(initialDraft.exercises);
  useEffect(() => {
    sessionExercisesRef.current = sessionExercises;
  }, [sessionExercises]);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(initialDraft.elapsedSec);
  const [sessionRunning, setSessionRunning] = useState(false);
  const [backfillMode, setBackfillMode] = useState(initialDraft.backfillMode);

  const wakeLock = useWakeLock(wakeLockEnabled && sessionRunning);

  // Floating Emerald Rest Timer
  const [restRemainingSec, setRestRemainingSec] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState(settings.restSeconds);

  const notify = useCallback(
    (
      text: string,
      tone: 'success' | 'info' | 'warn' = 'success',
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number },
    ) => {
      setToast({
        id: Date.now(),
        text,
        tone,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const ms = options?.durationMs ?? (options?.actionLabel ? 4200 : 2600);
      toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
    },
    [],
  );

  // One-time IndexedDB vault hydration & legacy localStorage migration (zero 5 MB cap!)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const migrated = await kvGet<boolean>(VAULT_KEYS.migrated);
        if (!migrated) {
          const legacyWorkouts = loadJson<WorkoutRecord[] | null>(STORAGE_KEYS.workouts, null);
          const legacyRoutines = loadJson<RoutineTemplate[] | null>(STORAGE_KEYS.routines, null);
          const legacyDailyLogs = loadJson<DailyLogRecord[] | null>(STORAGE_KEYS.dailyLogs, null);
          const legacyReactions = loadJson<ReactionRecord[] | null>(STORAGE_KEYS.reactions, null);
          const legacyIntake = loadJson<Record<string, DailyIntake> | null>(STORAGE_KEYS.dailyIntake, null);
          const legacyNutrition = loadJson<Record<string, NutritionDayState> | null>(STORAGE_KEYS.nutritionDays, null);
          const legacyCustomFoods = loadJson<FoodItem[] | null>(STORAGE_KEYS.customFoods, null);
          const legacyFavs = loadJson<string[] | null>(STORAGE_KEYS.favFoods, null);
          const legacyCombos = loadJson<SavedMealCombo[] | null>(STORAGE_KEYS.mealCombos, null);
          const legacyCustomEx = loadJson<ExerciseCatalogItem[] | null>(STORAGE_KEYS.customExercises, null);
          const legacyCustomSupp = loadJson<SupplementItem[] | null>(STORAGE_KEYS.customSupplements, null);
          const legacyHiddenSupp = loadJson<string[] | null>(STORAGE_KEYS.hiddenSupplements, null);

          if (!cancelled) {
            if (legacyWorkouts) setWorkouts(legacyWorkouts);
            if (legacyRoutines && legacyRoutines.length > 0) setRoutines(legacyRoutines);
            if (legacyDailyLogs) setDailyLogs(filterExpiredPosters(legacyDailyLogs));
            if (legacyReactions) setReactions(legacyReactions);
            if (legacyIntake) setDailyIntakeMap(legacyIntake);
            if (legacyNutrition) setNutritionDays(legacyNutrition);
            if (legacyCustomFoods) setCustomFoods(legacyCustomFoods);
            if (legacyFavs) setFavoriteFoodIds(legacyFavs);
            if (legacyCombos) setMealCombos(legacyCombos);
            if (legacyCustomEx) setCustomExercises(legacyCustomEx);
            if (legacyCustomSupp) setCustomSupplements(legacyCustomSupp);
            if (legacyHiddenSupp) setHiddenSupplementIds(legacyHiddenSupp);
          }

          await Promise.all([
            kvSet(VAULT_KEYS.workouts, legacyWorkouts ?? []),
            kvSet(VAULT_KEYS.routines, legacyRoutines && legacyRoutines.length > 0 ? legacyRoutines : STARTER_ROUTINES),
            kvSet(VAULT_KEYS.dailyLogs, legacyDailyLogs ? filterExpiredPosters(legacyDailyLogs) : []),
            kvSet(VAULT_KEYS.reactions, legacyReactions ?? []),
            kvSet(VAULT_KEYS.dailyIntakeMap, legacyIntake ?? {}),
            kvSet(VAULT_KEYS.nutritionDays, legacyNutrition ?? {}),
            kvSet(VAULT_KEYS.customFoods, legacyCustomFoods ?? []),
            kvSet(VAULT_KEYS.favoriteFoodIds, legacyFavs ?? []),
            kvSet(VAULT_KEYS.mealCombos, legacyCombos ?? []),
            kvSet(VAULT_KEYS.customExercises, legacyCustomEx ?? []),
            kvSet(VAULT_KEYS.customSupplements, legacyCustomSupp ?? []),
            kvSet(VAULT_KEYS.hiddenSupplementIds, legacyHiddenSupp ?? []),
            kvSet(VAULT_KEYS.biometricsMap, {}),
            kvSet(VAULT_KEYS.migrated, true),
          ]);
        } else {
          const [
            vWorkouts,
            vRoutines,
            vDailyLogs,
            vReactions,
            vIntake,
            vNutrition,
            vCustomFoods,
            vFavs,
            vCombos,
            vCustomEx,
            vCustomSupp,
            vHiddenSupp,
            vBio,
            vBarcodeCache,
            vBodyMeasurements,
          ] = await Promise.all([
            kvGet<WorkoutRecord[]>(VAULT_KEYS.workouts),
            kvGet<RoutineTemplate[]>(VAULT_KEYS.routines),
            kvGet<DailyLogRecord[]>(VAULT_KEYS.dailyLogs),
            kvGet<ReactionRecord[]>(VAULT_KEYS.reactions),
            kvGet<Record<string, DailyIntake>>(VAULT_KEYS.dailyIntakeMap),
            kvGet<Record<string, NutritionDayState>>(VAULT_KEYS.nutritionDays),
            kvGet<FoodItem[]>(VAULT_KEYS.customFoods),
            kvGet<string[]>(VAULT_KEYS.favoriteFoodIds),
            kvGet<SavedMealCombo[]>(VAULT_KEYS.mealCombos),
            kvGet<ExerciseCatalogItem[]>(VAULT_KEYS.customExercises),
            kvGet<SupplementItem[]>(VAULT_KEYS.customSupplements),
            kvGet<string[]>(VAULT_KEYS.hiddenSupplementIds),
            kvGet<Record<string, BiometricDayRecord>>(VAULT_KEYS.biometricsMap),
            kvGet<Record<string, BarcodeCacheEntry>>(VAULT_KEYS.barcodeCache),
            kvGet<BodyMeasurementEntry[]>(VAULT_KEYS.bodyMeasurements),
          ]);
          if (!cancelled) {
            if (Array.isArray(vWorkouts)) setWorkouts(vWorkouts);
            if (Array.isArray(vRoutines) && vRoutines.length > 0) setRoutines(vRoutines);
            if (Array.isArray(vDailyLogs)) setDailyLogs(filterExpiredPosters(vDailyLogs));
            if (Array.isArray(vReactions)) setReactions(vReactions);
            if (vIntake && typeof vIntake === 'object') setDailyIntakeMap(vIntake);
            if (vNutrition && typeof vNutrition === 'object') setNutritionDays(vNutrition);
            if (Array.isArray(vCustomFoods)) setCustomFoods(vCustomFoods);
            if (Array.isArray(vFavs)) setFavoriteFoodIds(vFavs);
            if (Array.isArray(vCombos)) setMealCombos(vCombos);
            if (Array.isArray(vCustomEx)) setCustomExercises(vCustomEx);
            if (Array.isArray(vCustomSupp)) setCustomSupplements(vCustomSupp);
            if (Array.isArray(vHiddenSupp)) setHiddenSupplementIds(vHiddenSupp);
            if (vBio && typeof vBio === 'object') setBiometricsMap(vBio);
            if (vBarcodeCache && typeof vBarcodeCache === 'object') setBarcodeCache(vBarcodeCache);
            if (Array.isArray(vBodyMeasurements)) setBodyMeasurements(vBodyMeasurements);
          }
        }
      } finally {
        if (!cancelled) setVaultReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Lightweight localStorage settings only
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Persist unbounded history & private libraries strictly to IndexedDB (never truncates!)
  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.workouts, workouts);
  }, [vaultReady, workouts]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.routines, routines);
  }, [vaultReady, routines]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.dailyLogs, filterExpiredPosters(dailyLogs));
  }, [vaultReady, dailyLogs]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.reactions, reactions);
  }, [vaultReady, reactions]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.dailyIntakeMap, dailyIntakeMap);
  }, [vaultReady, dailyIntakeMap]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.nutritionDays, nutritionDays);
  }, [vaultReady, nutritionDays]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.customFoods, customFoods);
  }, [vaultReady, customFoods]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.favoriteFoodIds, favoriteFoodIds);
  }, [vaultReady, favoriteFoodIds]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.mealCombos, mealCombos);
  }, [vaultReady, mealCombos]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.customExercises, customExercises);
  }, [vaultReady, customExercises]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.customSupplements, customSupplements);
  }, [vaultReady, customSupplements]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.hiddenSupplementIds, hiddenSupplementIds);
  }, [vaultReady, hiddenSupplementIds]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.biometricsMap, biometricsMap);
  }, [vaultReady, biometricsMap]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.barcodeCache, barcodeCache);
  }, [vaultReady, barcodeCache]);

  useEffect(() => {
    if (!vaultReady) return;
    kvSet(VAULT_KEYS.bodyMeasurements, bodyMeasurements);
  }, [vaultReady, bodyMeasurements]);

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

  // Sync active theme ('dark' Obsidian Glass | 'light' Porcelain Glass) to DOM + browser chrome
  useEffect(() => {
    const mode: 'dark' | 'light' = settings.theme === 'light' ? 'light' : 'dark';
    const root = document.documentElement;
    if (mode === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    try {
      localStorage.setItem('ironcrew_theme', mode);
    } catch {
      // ignore storage errors
    }
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', mode === 'light' ? '#F3F4F8' : '#0A0A0F');
    }
    applySystemBarsForTheme(mode).catch(() => {});
  }, [settings.theme]);

  // Startup Firestore connectivity probe + Auth subscription
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Native shell init, post-update What's New check, APK update check, and midnight/resume rollover
  useEffect(() => {
    initNativeShell().catch(() => {});
    try {
      const savedCode = localStorage.getItem(STORAGE_KEYS.lastSeenVersionCode);
      if (savedCode === null) {
        // Fresh install: suppress What's New banner (user gets the Welcome Tour instead)
        localStorage.setItem(STORAGE_KEYS.lastSeenVersionCode, String(APP_VERSION_CODE));
      } else if (Number(savedCode) < APP_VERSION_CODE) {
        setWhatsNew({ version: APP_VERSION, highlights: [...CURRENT_RELEASE_NOTES] });
      }
    } catch {
      // ignore storage errors
    }

    checkForApkUpdate()
      .then((info) => {
        if (!info) return;
        const dismissed = localStorage.getItem(STORAGE_KEYS.dismissedUpdate);
        if (dismissed !== info.version) {
          setRemoteUpdate(info);
        }
      })
      .catch(() => {});

    const refreshToday = () => {
      const next = formatDateKey();
      setTodayKey((prev) => {
        if (prev !== next) {
          const hasChecked = sessionExercisesRef.current.some((ex) =>
            ex.workingSets.some((s) => s.completed),
          );
          if (hasChecked) {
            notify('New day started — review your open workout draft before finishing', 'info');
          }
          return next;
        }
        return prev;
      });
    };

    const handleResume = () => {
      refreshToday();
      const mode: 'dark' | 'light' =
        document.documentElement.classList.contains('light') ? 'light' : 'dark';
      applySystemBarsForTheme(mode).catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') handleResume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const unsubResume = registerAppResumeListener(handleResume);
    const tick = window.setInterval(refreshToday, 60_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      unsubResume();
      window.clearInterval(tick);
    };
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
          const soundPrefs = loadSavedSoundPrefs();
          mergedSettings = {
            ...settings,
            ...profile,
            // Never let a stale cloud profile overwrite the user's explicit on-device volume/mute
            restSoundVolume: soundPrefs.volume ?? settings.restSoundVolume ?? profile.restSoundVolume,
            restSoundMuted: soundPrefs.muted ?? settings.restSoundMuted ?? profile.restSoundMuted,
          };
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
      } catch {
        // Keep local-first state smoothly if offline
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, fbUser?.uid]);

  const isAdmin = useMemo(
    () => isAdminUser(fbUser?.email, fbUser?.emailVerified),
    [fbUser?.email, fbUser?.emailVerified],
  );

  const openBugCount = useMemo(
    () => adminBugReports.filter((r) => r.status === 'open' || r.status === 'in_progress').length,
    [adminBugReports],
  );

  const refreshAdminBugs = useCallback(async () => {
    if (!isAdmin) return;
    setAdminBugsLoading(true);
    try {
      const list = await fetchBugReportsForAdmin(25);
      setAdminBugReports(list);
      // Fire deduplicated Android notification for newly seen open bug reports
      try {
        const seenKey = 'ironcrew_seen_bug_ids_v1';
        const raw = localStorage.getItem(seenKey);
        const seen = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
        const newOpen = list.filter((r) => r.status === 'open' && !seen.has(r.id));
        if (newOpen.length > 0) {
          const latest = newOpen[0];
          sendCrewAlertNotification(
            `bug-${latest.id}`,
            newOpen.length === 1
              ? `New Bug Report: ${latest.title}`
              : `${newOpen.length} new IronCrew bug reports`,
            `From ${latest.authorName} · v${latest.appVersion} (${latest.platform})`,
          ).catch(() => {});
          for (const r of newOpen) seen.add(r.id);
          localStorage.setItem(seenKey, JSON.stringify([...seen].slice(-100)));
        }
      } catch {
        // ignore storage errors
      }
    } catch {
      // Quietly ignore if offline or permission unavailable
    } finally {
      setAdminBugsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (authReady && isAdmin) {
      refreshAdminBugs();
    } else if (!isAdmin) {
      setAdminBugReports([]);
    }
  }, [authReady, isAdmin, refreshAdminBugs]);

  // Live Crew real-time Firestore listeners (powered by persistent offline cache)
  useEffect(() => {
    if (!fbUser || !crew) {
      setCrewMembers([]);
      return;
    }
    // Auto-backfill self roster badge for existing crews (prefer real Google name if local is placeholder)
    const rosterName =
      isPlaceholderDisplayName(settings.displayName) && fbUser.displayName
        ? fbUser.displayName.trim().slice(0, 48)
        : settings.displayName;
    const rosterInitial = (rosterName.trim()[0] || settings.avatarInitial || 'M').toUpperCase();
    upsertCrewMemberProfile(crew.id, fbUser.uid, rosterName, rosterInitial).catch(() => {});
    seenLiveEventIdsRef.current = null;
    const unsub = subscribeCrewData(crew.id, fbUser.uid, crew.ownerId, {
      onWorkouts: (cloudWorkouts) => {
        if (seenLiveEventIdsRef.current === null) {
          seenLiveEventIdsRef.current = new Set(cloudWorkouts.map((w) => `pr-${w.id}`));
        } else {
          for (const w of cloudWorkouts) {
            const key = `pr-${w.id}`;
            if (!seenLiveEventIdsRef.current.has(key)) {
              seenLiveEventIdsRef.current.add(key);
              if (w.authorId !== fbUser.uid && w.prCount > 0) {
                sendCrewAlertNotification(
                  key,
                  `${w.authorName} hit ${w.prCount} PR${w.prCount > 1 ? 's' : ''}!`,
                  `${w.title} · ${formatShortVolume(w.totalVolume, settings.weightUnit)}`,
                ).catch(() => {});
              }
            }
          }
        }
        setWorkouts((prev) => {
          const map = new Map<string, WorkoutRecord>();
          for (const w of cloudWorkouts) map.set(w.id, w);
          // Preserve any strictly local queued workouts created while offline by this user
          for (const w of prev) {
            if (w.authorId === fbUser.uid && !map.has(w.id)) {
              map.set(w.id, w);
            }
          }
          return Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
      },
      onRoutines: (cloudRoutines) => {
        if (cloudRoutines.length > 0) setRoutines(cloudRoutines);
      },
      onDailyLogs: (cloudLogs) => {
        if (seenLiveEventIdsRef.current !== null) {
          for (const l of cloudLogs) {
            const key = `poster-${l.id}`;
            if (
              l.authorId !== fbUser.uid &&
              l.waterDone &&
              l.foodDone &&
              l.workoutDone &&
              !seenLiveEventIdsRef.current.has(key)
            ) {
              seenLiveEventIdsRef.current.add(key);
              sendCrewAlertNotification(
                key,
                `${l.authorName} closed today's cycle!`,
                `${l.streakDay}d streak · Daily poster is live in Crew Hub.`,
              ).catch(() => {});
            }
          }
        }
        setDailyLogs((prev) => {
          const map = new Map<string, DailyLogRecord>();
          for (const l of cloudLogs) map.set(l.id, l);
          for (const l of prev) {
            if (l.authorId === fbUser.uid && !map.has(l.id)) {
              map.set(l.id, l);
            }
          }
          return filterExpiredPosters(Array.from(map.values()));
        });
      },
      onReactions: (cloudReactions) => {
        if (seenLiveEventIdsRef.current !== null) {
          for (const r of cloudReactions) {
            const key = `rx-${r.id}`;
            if (!seenLiveEventIdsRef.current.has(key)) {
              seenLiveEventIdsRef.current.add(key);
              if (
                r.kind === 'nudge' &&
                r.authorId !== fbUser.uid &&
                r.targetId === `nudge-${todayKey}-${fbUser.uid}`
              ) {
                sendCrewAlertNotification(
                  key,
                  'Crew streak nudge!',
                  'A teammate nudged you to close your Water, Food & Workout rings today.',
                ).catch(() => {});
              }
            }
          }
        }
        setReactions(cloudReactions);
      },
      onMembers: (members) => {
        if (prevAtGymMapRef.current === null) {
          prevAtGymMapRef.current = new Map(
            members.map((m) => [m.uid, isMemberAtGymNow(m)]),
          );
        } else {
          for (const m of members) {
            const nowAtGym = isMemberAtGymNow(m);
            const wasAtGym = prevAtGymMapRef.current.get(m.uid) ?? false;
            prevAtGymMapRef.current.set(m.uid, nowAtGym);
            if (!wasAtGym && nowAtGym && m.uid !== fbUser.uid) {
              const gymLabel = crew.gym?.name ? ` at ${crew.gym.name}` : ' at the gym';
              sendCrewAlertNotification(
                `gym-${m.uid}-${m.gymCheckInAtMs || Date.now()}`,
                `${m.displayName} is at the gym!`,
                `Checked in${gymLabel}. Time to lock in.`,
              ).catch(() => {});
              notify(`${m.displayName} arrived${gymLabel}`, 'info');
            }
          }
        }
        setCrewMembers(members);
      },
      onActivities: (cloudActivities) => {
        if (seenCardioIdsRef.current === null) {
          seenCardioIdsRef.current = new Set(cloudActivities.map((a) => a.id));
        } else {
          for (const act of cloudActivities) {
            if (!seenCardioIdsRef.current.has(act.id)) {
              seenCardioIdsRef.current.add(act.id);
              if (act.authorId !== fbUser.uid) {
                sendCrewAlertNotification(
                  `cardio-${act.id}`,
                  `${act.authorName} logged a ${act.type}!`,
                  act.approxSteps > 0
                    ? `${formatDistanceKm(act.distanceMeters)} km · ${act.approxSteps.toLocaleString()} steps`
                    : `${formatDistanceKm(act.distanceMeters)} km · ${formatDurationClock(act.durationSec)}`,
                ).catch(() => {});
                notify(
                  `${act.authorName} posted a ${formatDistanceKm(act.distanceMeters)} km ${act.type}`,
                  'info',
                );
              }
            }
          }
        }
        setCardioActivities(cloudActivities);
      },
      onCrewMeta: (meta) => {
        setCrew((prev) => (prev && prev.id === meta.id ? { ...prev, ...meta } : prev));
      },
    });
    return unsub;
  }, [fbUser, crew?.id, crew?.ownerId, settings.weightUnit, todayKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist local GPS walk/run sessions on-device
  useEffect(() => {
    try {
      localStorage.setItem(
        'ironcrew:cardioSessions',
        JSON.stringify(localCardioSessions.slice(-40)),
      );
    } catch {
      // ignore quota
    }
  }, [localCardioSessions]);

  // Persist local Rest / Sick Day keys on-device
  useEffect(() => {
    try {
      localStorage.setItem('ironcrew:restDays', JSON.stringify(restDayKeys.slice(-60)));
    } catch {
      // ignore quota
    }
  }, [restDayKeys]);

  // Foreground opt-in Gym Geofence check (never runs without explicit consent toggle)
  useEffect(() => {
    if (!fbUser || !crew || !crew.gym || !settings.gymRadarEnabled) return;
    const gym = crew.gym;
    let cancelled = false;
    getCurrentCoords({ highAccuracy: false, timeoutMs: 8000, requestIfNeeded: false }).then((res) => {
      if (cancelled || !res.ok) return;
      const dist = haversineMeters(
        { lat: res.coords.lat, lng: res.coords.lng },
        { lat: gym.lat, lng: gym.lng },
      );
      const inside = dist <= gym.radiusM;
      const me = crewMembers.find((m) => m.uid === fbUser.uid);
      const currentlyAtGym = me ? isMemberAtGymNow(me) : false;
      if (inside && !currentlyAtGym) {
        const cleanName = settings.displayName || fbUser.displayName || 'Member';
        const initial = (settings.avatarInitial || cleanName[0] || 'M').toUpperCase();
        updateGymPresenceInCloud(crew.id, fbUser.uid, cleanName, initial, true).catch(() => {});
        notify(`Checked in at ${gym.name}`, 'success');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fbUser, crew?.id, crew?.gym?.lat, crew?.gym?.lng, settings.gymRadarEnabled, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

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
      cancelRestNotification().catch(() => {});
      playRestCompleteChime(Boolean(settings.restSoundMuted), settings.restSoundVolume ?? 0.85);
      triggerHaptic([140, 60, 140, 60, 200]);
      notify('Rest complete — next set ready', 'info');
      return;
    }
    const id = window.setInterval(() => {
      setRestRemainingSec((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemainingSec, settings.restSoundMuted, settings.restSoundVolume, notify]);

  // Hardware Android back button stack (closes overlays top-down before exiting)
  useEffect(() => {
    return registerHardwareBackButton(() => {
      if (authModalOpen) {
        setAuthModalOpen(false);
        return true;
      }
      if (runTrackerOpen) {
        setRunTrackerOpen(false);
        return true;
      }
      if (gymPinOpen) {
        setGymPinOpen(false);
        return true;
      }
      if (updateModalOpen) {
        setUpdateModalOpen(false);
        return true;
      }
      if (bodyProfileOpen) {
        setBodyProfileOpen(false);
        return true;
      }
      if (onboardingOpen) {
        try {
          localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
        } catch {
          // ignore
        }
        setOnboardingOpen(false);
        return true;
      }
      if (nutritionSheetOpen) {
        setNutritionSheetOpen(false);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (sessionSummary) {
        setSessionSummary(null);
        return true;
      }
      if (pendingInviteCode) {
        setPendingInviteCode(null);
        return true;
      }
      if (previewPosterLog) {
        setPreviewPosterLog(null);
        return true;
      }
      if (activeTab !== 'train') {
        setActiveTab('train');
        return true;
      }
      return false;
    });
  }, [
    authModalOpen,
    updateModalOpen,
    bodyProfileOpen,
    onboardingOpen,
    nutritionSheetOpen,
    settingsOpen,
    sessionSummary,
    pendingInviteCode,
    previewPosterLog,
    activeTab,
  ]);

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
    let carbs = 0;
    let fat = 0;
    for (const e of todayNutrition.entries) {
      calories += e.calories;
      protein += e.protein;
      carbs += e.carbs ?? 0;
      fat += e.fat ?? 0;
    }
    return {
      calories: Math.round(calories),
      protein: Math.round(protein),
      carbs: Math.round(carbs),
      fat: Math.round(fat),
    };
  }, [todayNutrition.entries]);

  const todayIntakeRaw: DailyIntake = dailyIntakeMap[todayKey] ?? { waterMl: 0, proteinG: 0 };
  const todayIntake: DailyIntake = {
    waterMl: todayIntakeRaw.waterMl,
    proteinG: todayMealMacros.protein,
  };
  const loggedMainMeals = useMemo(
    () => getLoggedMainMeals(todayNutrition.entries),
    [todayNutrition.entries],
  );
  const missingMainMeals = useMemo(
    () => MAIN_MEAL_SLOTS.filter((slot) => !loggedMainMeals.includes(slot)),
    [loggedMainMeals],
  );
  const todayMealCount = loggedMainMeals.length;
  const todayWaterDone = todayIntakeRaw.waterMl >= (settings.waterTargetMl ?? 3500);
  const todayFoodDone = todayMealCount === 3;
  const todayWorkoutVolume = useMemo(
    () =>
      workouts
        .filter((w) => w.dateKey === todayKey && w.authorId === currentUid)
        .reduce((acc, w) => acc + w.totalVolume, 0),
    [workouts, todayKey, currentUid],
  );
  const hasRealWorkoutToday = useMemo(
    () => workouts.some((w) => w.dateKey === todayKey && w.authorId === currentUid),
    [workouts, todayKey, currentUid],
  );
  const isRestDayToday = restDayKeys.includes(todayKey) && !hasRealWorkoutToday;
  const todayWorkoutDone = hasRealWorkoutToday || isRestDayToday;
  const todayPosterReady = todayWaterDone && todayFoodDone && todayWorkoutDone;

  const isPastDayLocked = (targetDateKey: string) => targetDateKey < formatDateKey();

  const todayLog = useMemo<DailyLogRecord>(() => {
    const existing = dailyLogs.find((l) => l.dateKey === todayKey && l.authorId === currentUid);
    const base: DailyLogRecord = existing ?? {
      id: `log-${currentUid}-${todayKey}`,
      authorId: currentUid,
      authorName: settings.displayName,
      dateKey: todayKey,
      waterDone: false,
      foodDone: false,
      workoutDone: false,
      recoveryScore: 82,
      restingHr: 55,
      strain: 12.4,
      sleepHours: 7.5,
      sleepQuality: 85,
      totalVolume: 0,
      streakDay: 0,
      posterReady: false,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
    const merged: DailyLogRecord = {
      ...base,
      waterDone: todayWaterDone,
      foodDone: todayFoodDone,
      workoutDone: todayWorkoutDone,
      totalVolume: hasRealWorkoutToday ? Math.max(base.totalVolume, todayWorkoutVolume) : 0,
      posterReady: todayPosterReady,
    };
    merged.streakDay = computeStreaks(
      workouts.filter((w) => w.authorId === currentUid),
      [merged, ...dailyLogs.filter((d) => d.id !== merged.id && d.authorId === currentUid)],
      restDayKeys,
    ).currentStreak;
    return merged;
  }, [
    dailyLogs,
    todayKey,
    currentUid,
    settings.displayName,
    workouts,
    todayWaterDone,
    todayFoodDone,
    todayWorkoutDone,
    hasRealWorkoutToday,
    todayWorkoutVolume,
    todayPosterReady,
    restDayKeys,
  ]);

  const missingAlertLabels = useMemo(() => {
    const items: string[] = [];
    if (!todayLog.workoutDone) items.push('Workout');
    if (!todayLog.foodDone) {
      const mealNames = missingMainMeals.map((m) => m.charAt(0).toUpperCase() + m.slice(1));
      items.push(mealNames.length > 0 ? mealNames.join(' & ') : 'Meals');
    }
    if (!todayLog.waterDone) {
      const left = Math.max(0, (settings.waterTargetMl ?? 3500) - todayIntakeRaw.waterMl);
      items.push(`${left.toLocaleString('en-US')} ml water`);
    }
    return items;
  }, [todayLog.workoutDone, todayLog.foodDone, todayLog.waterDone, missingMainMeals, settings.waterTargetMl, todayIntakeRaw.waterMl]);

  const myStreaks = useMemo(
    () =>
      computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        dailyLogs.filter((d) => d.authorId === currentUid),
        restDayKeys,
      ),
    [workouts, dailyLogs, currentUid, restDayKeys],
  );

  const cardioXpTotal = useMemo(
    () => computeTotalCardioXp(localCardioSessions, settings.stepTarget ?? 8000),
    [localCardioSessions, settings.stepTarget],
  );

  const ironRank = useMemo(
    () =>
      computeIronRank(
        workouts.filter((w) => w.authorId === currentUid),
        dailyLogs.filter((d) => d.authorId === currentUid),
        biometricsMap,
        reactions.filter((r) => r.authorId === currentUid),
        myStreaks.currentStreak,
        cardioXpTotal,
      ),
    [workouts, dailyLogs, biometricsMap, reactions, currentUid, myStreaks.currentStreak, cardioXpTotal],
  );

  const momentumCopy = useMemo(
    () =>
      getDailyMomentumCopy(
        todayLog.waterDone,
        todayLog.foodDone,
        todayLog.workoutDone,
        myStreaks.currentStreak,
        Math.max(0, (settings.waterTargetMl ?? 3500) - todayIntakeRaw.waterMl),
        missingMainMeals.map((m) => m.charAt(0).toUpperCase() + m.slice(1)),
      ),
    [
      todayLog.waterDone,
      todayLog.foodDone,
      todayLog.workoutDone,
      myStreaks.currentStreak,
      settings.waterTargetMl,
      todayIntakeRaw.waterMl,
      missingMainMeals,
    ],
  );

  const crewAlerts = useMemo<CrewAlertItem[]>(() => {
    const items: CrewAlertItem[] = [];
    for (const w of workouts) {
      if (w.prCount > 0) {
        items.push({
          id: `pr-${w.id}`,
          kind: 'pr',
          title: `${w.authorName} hit ${w.prCount} PR${w.prCount > 1 ? 's' : ''}`,
          subtitle: `${w.title} · ${formatShortVolume(w.totalVolume, settings.weightUnit)}`,
          authorName: w.authorName,
          createdAtMs: w.createdAtMs,
          targetId: w.authorId,
        });
      }
    }
    for (const l of filterExpiredPosters(dailyLogs)) {
      if (l.waterDone && l.foodDone && l.workoutDone) {
        items.push({
          id: `poster-${l.id}`,
          kind: 'poster',
          title: `${l.authorName} unlocked a daily poster`,
          subtitle: `${l.dateKey} · ${l.streakDay}d streak · ${formatShortVolume(l.totalVolume, settings.weightUnit)}`,
          authorName: l.authorName,
          createdAtMs: l.updatedAtMs,
          targetId: l.authorId,
        });
      }
    }
    for (const r of reactions) {
      if (r.kind === 'nudge' && r.targetId === `nudge-${todayKey}-${currentUid}` && r.authorId !== currentUid) {
        items.push({
          id: `rx-${r.id}`,
          kind: 'nudge',
          title: 'Teammate streak nudge',
          subtitle: 'Close your Water, Food & Workout rings before midnight!',
          authorName: 'Crew teammate',
          createdAtMs: r.createdAtMs,
          targetId: r.authorId,
        });
      } else if (r.kind === 'hype' && r.authorId !== currentUid) {
        items.push({
          id: `rx-${r.id}`,
          kind: 'hype',
          title: 'Crew hype reaction',
          subtitle: 'Someone hyped a milestone in the locker room.',
          authorName: 'Crew teammate',
          createdAtMs: r.createdAtMs,
          targetId: r.authorId,
        });
      }
    }
    for (const m of crewMembers) {
      if (isMemberAtGymNow(m) && m.gymCheckInAtMs) {
        items.push({
          id: `gym-${m.uid}-${m.gymCheckInAtMs}`,
          kind: 'gym',
          title: `${m.displayName} is at the gym`,
          subtitle: crew?.gym?.name ? `Live at ${crew.gym.name}` : 'Checked in live',
          authorName: m.displayName,
          createdAtMs: m.gymCheckInAtMs,
          targetId: m.uid,
        });
      }
    }
    for (const act of cardioActivities) {
      items.push({
        id: `cardio-${act.id}`,
        kind: 'cardio',
        title: `${act.authorName} logged a ${act.type}`,
        subtitle:
          act.approxSteps > 0
            ? `${formatDistanceKm(act.distanceMeters)} km · ${act.approxSteps.toLocaleString()} steps${act.caloriesBurned > 0 ? ` · ${act.caloriesBurned} kcal` : ''}`
            : `${formatDistanceKm(act.distanceMeters)} km · ${formatDurationClock(act.durationSec)}${act.paceSecPerKm > 0 ? ` · ${formatPace(act.paceSecPerKm)}/km` : ''}`,
        authorName: act.authorName,
        createdAtMs: act.createdAtMs,
        targetId: act.authorId,
      });
    }
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 25);
  }, [workouts, dailyLogs, reactions, crewMembers, crew?.gym?.name, cardioActivities, settings.weightUnit, todayKey, currentUid]);

  const unreadAlertCount = useMemo(
    () =>
      crewAlerts.filter(
        (a) => a.createdAtMs > lastSeenCrewAlertMs && a.targetId !== currentUid,
      ).length,
    [crewAlerts, lastSeenCrewAlertMs, currentUid],
  );

  const handleMarkAlertsRead = useCallback(() => {
    const now = Date.now();
    setLastSeenCrewAlertMs(now);
    try {
      localStorage.setItem(STORAGE_KEYS.lastSeenCrewAlertMs, String(now));
    } catch {
      // ignore
    }
  }, []);

  // Sync hidden meal-window reminders & live missed-meal foreground checks (never shows clock times in UI)
  const checkMissedMealToast = useCallback(() => {
    if (settings.mealWindowAlertsEnabled === false) return;
    const missed = getMissedMealSlotsForNow(
      todayNutrition.entries,
      Boolean(settings.snackAlertEnabled),
    );
    if (missed.length === 0) return;
    const firstMissed = missed[0];
    const storageKey = `ironcrew:mealToast:${todayKey}:${firstMissed}`;
    let shown = false;
    try {
      shown = localStorage.getItem(storageKey) === '1';
    } catch {
      shown = false;
    }
    if (!shown) {
      try {
        localStorage.setItem(storageKey, '1');
      } catch {
        // ignore
      }
      const sched = getMealSchedule(firstMissed);
      playMealReminderChime(Boolean(settings.restSoundMuted), settings.restSoundVolume ?? 0.85);
      triggerHaptic([90, 45, 90]);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({
        id: Date.now(),
        text: sched.title,
        tone: 'info',
        actionLabel: 'Log now',
        onAction: () => {
          setNutritionSheetTab('food');
          setNutritionSheetMealSlot(firstMissed);
          setNutritionSheetOpen(true);
        },
      });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 7000);
    }
  }, [
    todayNutrition.entries,
    settings.mealWindowAlertsEnabled,
    settings.snackAlertEnabled,
    settings.restSoundMuted,
    settings.restSoundVolume,
    todayKey,
  ]);

  useEffect(() => {
    const loggedSlots = Array.from(new Set(todayNutrition.entries.map((e) => e.meal)));
    scheduleMealWindowReminders(
      loggedSlots,
      settings.mealWindowAlertsEnabled !== false,
      Boolean(settings.snackAlertEnabled),
    ).catch(() => {});

    // Cancel any slot already logged immediately
    for (const slot of loggedSlots) {
      cancelMealWindowReminder(slot).catch(() => {});
    }

    checkMissedMealToast();
    const intervalId = window.setInterval(checkMissedMealToast, 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkMissedMealToast();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [
    todayNutrition.entries,
    settings.mealWindowAlertsEnabled,
    settings.snackAlertEnabled,
    checkMissedMealToast,
  ]);

  // Route taps on Android local notifications straight to the right screen or meal slot
  useEffect(() => {
    return registerNotificationTapListener(({ targetTab, mealSlot }) => {
      if (mealSlot) {
        setActiveTab('fuel');
        setNutritionSheetTab('food');
        setNutritionSheetMealSlot(mealSlot);
        setNutritionSheetOpen(true);
        return;
      }
      if (targetTab === 'train' || targetTab === 'fuel' || targetTab === 'audit' || targetTab === 'crew') {
        setActiveTab(targetTab);
      }
    });
  }, []);

  // Keep native evening pre-sleep audit reminder synced (auto-skips Sundays, auto-offs when all 3 done, +1 hr retry)
  useEffect(() => {
    const allDone = todayLog.waterDone && todayLog.foodDone && todayLog.workoutDone;
    scheduleEveningAuditReminder(
      settings.auditHour,
      settings.auditAlertEnabled !== false,
      allDone,
      missingAlertLabels,
    ).catch(() => {});
  }, [
    settings.auditHour,
    settings.auditAlertEnabled,
    todayLog.waterDone,
    todayLog.foodDone,
    todayLog.workoutDone,
    missingAlertLabels,
    todayKey,
  ]);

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

  const syncFoodGoalStatus = async (nextEntries: FoodLogEntry[]) => {
    const goalMet = getLoggedMainMeals(nextEntries).length === 3;
    const existing = dailyLogs.find((l) => l.dateKey === todayKey && l.authorId === currentUid);
    if (goalMet !== todayLog.foodDone || (existing && existing.foodDone !== goalMet)) {
      const updated: DailyLogRecord = {
        ...todayLog,
        waterDone: todayWaterDone,
        foodDone: goalMet,
        workoutDone: todayWorkoutDone,
        authorName: settings.displayName,
        expiresAtMs: Date.now() + EIGHT_DAYS_MS,
        updatedAtMs: Date.now(),
      };
      updated.posterReady = updated.waterDone && updated.foodDone && updated.workoutDone;
      const streaks = computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        [updated, ...dailyLogs.filter((d) => d.id !== updated.id && d.authorId === currentUid)],
        restDayKeys,
      );
      updated.streakDay = streaks.currentStreak;
      await persistDailyLog(updated);
      if (goalMet && !todayLog.foodDone) {
        triggerHaptic([30, 20, 40]);
        notify(
          updated.posterReady
            ? 'All 3 rings closed · +50 XP & Daily Poster unlocked!'
            : 'Food ring locked · All 3 main meals logged',
          'success',
        );
      }
    }
  };

  const handleChangeWater = async (deltaMl: number) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
    const nextMl = Math.max(0, todayIntakeRaw.waterMl + deltaMl);
    const target = settings.waterTargetMl ?? 3500;
    setDailyIntakeMap((prev) => ({
      ...prev,
      [todayKey]: { waterMl: nextMl, proteinG: 0 },
    }));
    triggerHaptic(10);
    const goalMet = nextMl >= target;
    const existing = dailyLogs.find((l) => l.dateKey === todayKey && l.authorId === currentUid);
    if (goalMet !== todayLog.waterDone || (existing && existing.waterDone !== goalMet)) {
      const updated: DailyLogRecord = {
        ...todayLog,
        waterDone: goalMet,
        foodDone: todayFoodDone,
        workoutDone: todayWorkoutDone,
        authorName: settings.displayName,
        expiresAtMs: Date.now() + EIGHT_DAYS_MS,
        updatedAtMs: Date.now(),
      };
      updated.posterReady = updated.waterDone && updated.foodDone && updated.workoutDone;
      const streaks = computeStreaks(
        workouts.filter((w) => w.authorId === currentUid),
        [updated, ...dailyLogs.filter((d) => d.id !== updated.id && d.authorId === currentUid)],
        restDayKeys,
      );
      updated.streakDay = streaks.currentStreak;
      await persistDailyLog(updated);
      if (goalMet && !todayLog.waterDone) {
        triggerHaptic([30, 20, 40]);
        notify(
          updated.posterReady
            ? 'All 3 rings closed · +50 XP & Daily Poster unlocked!'
            : 'Hydration ring locked · Target reached',
          'success',
        );
      }
    }
  };

  const openNutrition = (tab: NutritionSheetTab = 'food', mealSlot?: MealSlot) => {
    setNutritionSheetTab(tab);
    setNutritionSheetMealSlot(mealSlot);
    setNutritionSheetOpen(true);
  };

  const handleAddFoodEntry = async (entry: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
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
    await syncFoodGoalStatus(nextEntries);
  };

  const handleRemoveFoodEntry = async (entryId: string) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
    const removed = todayNutrition.entries.find((e) => e.id === entryId);
    const nextEntries = todayNutrition.entries.filter((e) => e.id !== entryId);
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: {
        ...todayNutrition,
        entries: nextEntries,
      },
    }));
    await syncFoodGoalStatus(nextEntries);

    if (removed) {
      notify(`Removed ${removed.name}`, 'info', {
        actionLabel: 'Undo',
        durationMs: 4200,
        onAction: () => {
          let restoredEntries: FoodLogEntry[] = [];
          setNutritionDays((prev) => {
            const cur = prev[todayKey] ?? { entries: [], supplementsDone: [] };
            if (cur.entries.some((e) => e.id === removed.id)) {
              restoredEntries = cur.entries;
              return prev;
            }
            restoredEntries = [removed, ...cur.entries].sort(
              (a, b) => b.loggedAtMs - a.loggedAtMs,
            );
            return {
              ...prev,
              [todayKey]: { ...cur, entries: restoredEntries },
            };
          });
          window.setTimeout(() => {
            void syncFoodGoalStatus(restoredEntries);
          }, 0);
        },
      });
    }
  };

  const handleCopyYesterdayMeals = async () => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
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
    await syncFoodGoalStatus(nextEntries);
    notify(`Copied ${cloned.length} items from yesterday`, 'success');
  };

  const handleCopyYesterdayMealSlot = async (slot: MealSlot) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
    const yEntries = (nutritionDays[yesterdayKey]?.entries ?? []).filter((e) => e.meal === slot);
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
    await syncFoodGoalStatus(nextEntries);
    notify(`Repeated yesterday's ${slot} (${cloned.length} items)`, 'success');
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
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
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
    await syncFoodGoalStatus(nextEntries);
  };

  const handleDeleteCombo = (comboId: string) => {
    setMealCombos((prev) => prev.filter((c) => c.id !== comboId));
  };

  const handleSaveRecipe = (recipe: SavedMealCombo) => {
    setMealCombos((prev) => [recipe, ...prev.filter((c) => c.id !== recipe.id)]);
    notify(`Saved recipe "${recipe.name}"`, 'success');
  };

  const handleLogRecipe = async (
    recipe: SavedMealCombo,
    meal: MealSlot,
    servingFactor: number,
  ) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
    const entriesToAdd = buildEntriesFromRecipe(recipe, meal, servingFactor).map((item, i) => ({
      ...item,
      id: `fd-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      loggedAtMs: Date.now(),
    }));
    const nextEntries = [...entriesToAdd, ...todayNutrition.entries];
    setNutritionDays((prev) => ({
      ...prev,
      [todayKey]: { ...todayNutrition, entries: nextEntries },
    }));
    await syncFoodGoalStatus(nextEntries);
    notify(`Logged ${servingFactor}× ${recipe.name} to ${meal}`, 'success');
  };

  const handleCacheBarcodeProduct = (entry: BarcodeCacheEntry) => {
    setBarcodeCache((prev) => ({ ...prev, [entry.barcode]: entry }));
  };

  const handleSaveMeasurement = (entry: BodyMeasurementEntry) => {
    setBodyMeasurements((prev) =>
      sortMeasurementsDesc([entry, ...prev.filter((e) => e.id !== entry.id)]),
    );
    notify(
      entry.computedBodyFatPct !== undefined
        ? `Saved tape check-in · ${entry.computedBodyFatPct}% est. BF`
        : 'Saved body tape check-in',
      'success',
    );
  };

  const handleDeleteMeasurement = (id: string) => {
    setBodyMeasurements((prev) => prev.filter((e) => e.id !== id));
    notify('Deleted measurement check-in', 'info');
  };

  const handleToggleSupplement = (suppId: string) => {
    if (isPastDayLocked(todayKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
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

  // Strictly on-device Health Connect & manual biometrics (HRV, steps, SpO2, sleep stages NEVER upload!)
  const handleUpdateTodayBiometrics = (patch: Partial<BiometricDayRecord>) => {
    setBiometricsMap((prev) => {
      const existing: BiometricDayRecord = prev[todayKey] ?? {
        dateKey: todayKey,
        source: 'manual',
        steps: 0,
        distanceMeters: 0,
        activeCalories: 0,
        restingHr: null,
        hrvMs: null,
        spo2Pct: null,
        sleepMinutes: 0,
        sleepQuality: null,
        recoveryScore: null,
        strainScore: null,
        syncedAtMs: Date.now(),
      };
      return {
        ...prev,
        [todayKey]: {
          ...existing,
          ...patch,
          dateKey: todayKey,
          syncedAtMs: Date.now(),
        },
      };
    });
  };

  const handleSyncHealthConnect = async () => {
    setSyncingHealth(true);
    try {
      const { records, grantedTypes } = await syncHealthConnectRange(7);
      if (records.length === 0) {
        notify('Connected, no wearable records found yet', 'info');
        return;
      }

      // Compute rolling 7-day baseline excluding today
      const past = records.filter((r) => r.dateKey !== todayKey);
      const rhrs = past.map((r) => r.restingHr).filter((v): v is number => typeof v === 'number' && v > 0);
      const hrvs = past.map((r) => r.hrvMs).filter((v): v is number => typeof v === 'number' && v > 0);
      const baselineRhr = rhrs.length > 0 ? Math.round(rhrs.reduce((a, b) => a + b, 0) / rhrs.length) : null;
      const baselineHrv = hrvs.length > 0 ? Math.round(hrvs.reduce((a, b) => a + b, 0) / hrvs.length) : null;

      const enriched: Record<string, BiometricDayRecord> = {};
      for (const r of records) {
        const dayVol = workouts
          .filter((w) => w.authorId === currentUid && w.dateKey === r.dateKey)
          .reduce((acc, w) => acc + w.totalVolume, 0);
        const recScore = computeEstimatedRecovery(r, baselineRhr, baselineHrv);
        const strainScore = computeEstimatedStrain(dayVol, r.activeCalories, r.steps);
        enriched[r.dateKey] = {
          ...r,
          recoveryScore: recScore > 0 ? recScore : null,
          strainScore,
        };
      }

      setBiometricsMap((prev) => ({ ...prev, ...enriched }));

      const todaySynced = enriched[todayKey];
      if (todaySynced) {
        // Sync only summary recovery/sleep/strain into today's daily log — HRV/steps/SpO2 stay strictly local
        await handleUpdateTodayMetrics({
          recoveryScore: todaySynced.recoveryScore ?? todayLog.recoveryScore,
          restingHr: todaySynced.restingHr ?? todayLog.restingHr,
          strain: todaySynced.strainScore ?? todayLog.strain,
          sleepHours:
            todaySynced.sleepMinutes > 0
              ? Math.round((todaySynced.sleepMinutes / 60) * 10) / 10
              : todayLog.sleepHours,
          sleepQuality: todaySynced.sleepQuality ?? todayLog.sleepQuality,
        });
      }
      notify(`Synced ${grantedTypes.length} Health Connect metrics privately`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Health Connect sync unavailable', 'warn');
    } finally {
      setSyncingHealth(false);
    }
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

    const nextRestDayKeys = restDayKeys.filter((k) => k !== todayKey);
    if (nextRestDayKeys.length !== restDayKeys.length) {
      setRestDayKeys(nextRestDayKeys);
    }

    // Update today's daily log strictly from verified completion state
    const nextLog: DailyLogRecord = {
      ...todayLog,
      waterDone: todayWaterDone,
      foodDone: todayFoodDone,
      workoutDone: true,
      totalVolume: todayWorkoutVolume + totalVolume,
      posterReady: todayWaterDone && todayFoodDone,
      expiresAtMs: Date.now() + EIGHT_DAYS_MS,
      updatedAtMs: Date.now(),
    };
    const streak = computeStreaks(
      nextWorkouts.filter((w) => w.authorId === currentUid),
      [nextLog, ...dailyLogs.filter((l) => l.id !== nextLog.id && l.authorId === currentUid)],
      nextRestDayKeys,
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
        defaultWeight: roundToGymWeight(ex.workingSets[0]?.weight ?? 0, settings.weightUnit),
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
    setSessionExercises(routineToSessionExercises(routine, settings.weightUnit));
    setSessionElapsedSec(0);
    setSessionRunning(true);
    setRestRemainingSec(null);
    notify(`Loaded ${routine.name}`, 'info');
  };

  const handleUpdateRoutine = async (updated: RoutineTemplate, saveAsCopy: boolean) => {
    if (saveAsCopy) {
      const copy: RoutineTemplate = {
        ...updated,
        id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        authorId: currentUid,
        authorName: settings.displayName,
        cloneCount: 0,
        updatedAtMs: Date.now(),
      };
      setRoutines((prev) => [copy, ...prev]);
      if (fbUser && crew) {
        try {
          await saveRoutineToCloud(crew.id, copy);
        } catch {
          // Keep local copy
        }
      }
      notify(`Saved editable copy "${copy.name}"`, 'success');
      return;
    }

    setRoutines((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    if (fbUser && crew && updated.authorId === currentUid) {
      try {
        await updateRoutineInCloud(crew.id, updated);
      } catch {
        // Keep local update if offline or starter template not yet in cloud
      }
    }
    notify(`Updated "${updated.name}"`, 'success');
  };

  const handleDeleteRoutine = async (routine: RoutineTemplate) => {
    setRoutines((prev) => prev.filter((r) => r.id !== routine.id));
    if (fbUser && crew && (routine.authorId === currentUid || crew.ownerId === fbUser.uid)) {
      try {
        await deleteRoutineFromCloud(crew.id, routine.id);
      } catch {
        // Keep local removal if offline or local-only starter template
      }
    }
    notify(`Deleted "${routine.name}"`, 'info');
  };

  const handleReact = async (targetId: string, kind: ReactionKind) => {
    const deterministicId = makeReactionId(targetId, currentUid, kind);
    const alreadyReacted = reactions.some(
      (r) =>
        r.id === deterministicId ||
        (r.targetId === targetId && r.authorId === currentUid && r.kind === kind),
    );

    if (alreadyReacted) {
      setReactions((prev) =>
        prev.filter(
          (r) =>
            !(
              r.id === deterministicId ||
              (r.targetId === targetId && r.authorId === currentUid && r.kind === kind)
            ),
        ),
      );
    } else {
      const optimistic: ReactionRecord = {
        id: deterministicId,
        authorId: currentUid,
        targetId,
        kind,
        createdAtMs: Date.now(),
      };
      setReactions((prev) => [optimistic, ...prev]);
    }

    if (fbUser && crew) {
      try {
        await toggleReactionInCloud(crew.id, fbUser.uid, targetId, kind, alreadyReacted);
      } catch {
        // Keep local optimistic state; offline queue will reconcile on reconnect
      }
    }
  };

  const handleNudgeMember = async (memberUid: string, memberName: string) => {
    const targetId = `nudge-${todayKey}-${memberUid}`;
    const already = reactions.some(
      (r) => r.targetId === targetId && r.authorId === currentUid && r.kind === 'nudge',
    );
    if (already) return;
    await handleReact(targetId, 'nudge');
    notify(`Sent a streak nudge to ${memberName}`, 'success');
  };

  const purgeLocalSeedRows = () => {
    setWorkouts((prev) => prev.filter((w) => w.authorId !== 'local-user' && w.authorId !== 'local-seed'));
    setDailyLogs((prev) => prev.filter((d) => d.authorId !== 'local-user' && d.authorId !== 'local-seed'));
  };

  const handleOpenAuthSheet = () => {
    setSignInNote(null);
    setSignInErrorKind(null);
    setSettingsOpen(false);
    setAuthModalOpen(true);
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setSignInNote(null);
    setSignInErrorKind(null);
    try {
      const outcome = await signInWithGoogleSmart();
      if (outcome.ok) {
        notify('Signed in with Google', 'success');
        setSignInNote(null);
        setSignInErrorKind(null);
        setAuthModalOpen(false);
        if (!onboardingOpen && (!settings.heightCm || !settings.weightKg) && !settings.bodyProfileSkipped) {
          setBodyProfileOpen(true);
        }
      } else {
        const msg = outcome.errorMessage || 'Google sign-in was closed or blocked';
        setSignInNote(msg);
        setSignInErrorKind(outcome.errorKind ?? 'unknown');
        notify(msg, 'warn');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleApplyBodyProfile = (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch };
    handleSaveSettings(next);
    notify('BMI & daily macro targets updated', 'success');
  };

  const handleSkipBodyProfile = () => {
    setSettings((prev) => ({ ...prev, bodyProfileSkipped: true }));
  };

  const handleSignOut = async () => {
    await signOutSmart();
    setCrew(null);
    setSignInNote(null);
    setSignInErrorKind(null);
    notify('Signed out · Continuing locally', 'info');
  };

  const markOnboardingDone = () => {
    try {
      localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
    } catch {
      // ignore
    }
    setOnboardingOpen(false);
  };

  const handleCompleteOnboarding = (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    setRestTotalSec(next.restSeconds);
    markOnboardingDone();
    notify('Welcome to IronCrew', 'success');
  };

  const handleCreateCrew = async (name: string) => {
    if (!fbUser) return;
    try {
      const rosterName =
        isPlaceholderDisplayName(settings.displayName) && fbUser.displayName
          ? fbUser.displayName.trim().slice(0, 48)
          : settings.displayName;
      const rosterInitial = (rosterName.trim()[0] || settings.avatarInitial || 'M').toUpperCase();
      const created = await createCrewInCloud(fbUser.uid, name, rosterName, rosterInitial);
      purgeLocalSeedRows();
      setCrew(created);
      const nextSettings = { ...settings, crewId: created.id, displayName: rosterName, avatarInitial: rosterInitial };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === fbUser.uid), dailyLogs, restDayKeys);
      await upsertUserProfile(fbUser.uid, nextSettings, s.currentStreak, s.bestStreak, s.monthlySessions);
      notify(`Created ${created.name} · Code ${created.inviteCode}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create crew', 'warn');
    }
  };

  const handleJoinCrew = async (code: string) => {
    if (!fbUser) return;
    try {
      const rosterName =
        isPlaceholderDisplayName(settings.displayName) && fbUser.displayName
          ? fbUser.displayName.trim().slice(0, 48)
          : settings.displayName;
      const rosterInitial = (rosterName.trim()[0] || settings.avatarInitial || 'M').toUpperCase();
      const joined = await joinCrewByCode(fbUser.uid, code, rosterName, rosterInitial);
      purgeLocalSeedRows();
      setCrew(joined);
      const nextSettings = { ...settings, crewId: joined.id, displayName: rosterName, avatarInitial: rosterInitial };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === fbUser.uid), dailyLogs, restDayKeys);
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
      setCrewMembers([]);
      setSettings((prev) => ({ ...prev, crewId: undefined }));
      notify('Left crew', 'info');
    } catch {
      notify('Could not leave crew', 'warn');
    }
  };

  const handleUpdateSoundPrefs = useCallback(
    (patch: { restSoundVolume?: number; restSoundMuted?: boolean }) => {
      setSettings((prev) => {
        const nextVol = patch.restSoundVolume ?? prev.restSoundVolume ?? 0.85;
        const nextMuted = patch.restSoundMuted ?? Boolean(prev.restSoundMuted);
        saveSoundPrefs(nextVol, nextMuted);
        return { ...prev, restSoundVolume: nextVol, restSoundMuted: nextMuted };
      });
    },
    [],
  );

  const handleSaveSettings = async (next: UserSettings) => {
    saveSoundPrefs(next.restSoundVolume ?? 0.85, Boolean(next.restSoundMuted));
    setSettings(next);
    setRestTotalSec(next.restSeconds);
    if (fbUser) {
      try {
        const s = computeStreaks(workouts.filter((w) => w.authorId === currentUid), dailyLogs, restDayKeys);
        await upsertUserProfile(fbUser.uid, next, s.currentStreak, s.bestStreak, s.monthlySessions);
        if (crew) {
          const rosterName =
            isPlaceholderDisplayName(next.displayName) && fbUser.displayName
              ? fbUser.displayName.trim().slice(0, 48)
              : next.displayName;
          const rosterInitial = (rosterName.trim()[0] || next.avatarInitial || 'M').toUpperCase();
          await upsertCrewMemberProfile(crew.id, fbUser.uid, rosterName, rosterInitial);
        }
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
      const joined = await joinCrewByCode(fbUser.uid, pendingInviteCode, settings.displayName, settings.avatarInitial);
      purgeLocalSeedRows();
      setCrew(joined);
      const nextSettings = { ...settings, crewId: joined.id };
      setSettings(nextSettings);
      const s = computeStreaks(workouts.filter((w) => w.authorId === fbUser.uid), dailyLogs, restDayKeys);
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

  const handleExportBackup = async (includePhotos: boolean) => {
    try {
      const exportedPhotos = includePhotos ? await getAllLocalPhotos() : undefined;
      const payload = {
        version: 3,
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
        biometricsMap,
        barcodeCache,
        bodyMeasurements,
        ...(includePhotos ? { photos: exportedPhotos } : {}),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ironcrew-backup-${todayKey}${includePhotos ? '-with-photos' : ''}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(
        `Exported backup v3 (${workouts.length} sessions${includePhotos ? `, ${exportedPhotos?.length ?? 0} photos` : ''})`,
        'success',
      );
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
        biometricsMap: Record<string, BiometricDayRecord>;
        barcodeCache: Record<string, BarcodeCacheEntry>;
        bodyMeasurements: BodyMeasurementEntry[];
        photos: TransformationPhoto[];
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
      if (parsed.nutritionDays && typeof parsed.nutritionDays === 'object') {
        setNutritionDays(parsed.nutritionDays);
      }
      if (Array.isArray(parsed.customFoods)) setCustomFoods(parsed.customFoods);
      if (Array.isArray(parsed.favoriteFoodIds)) setFavoriteFoodIds(parsed.favoriteFoodIds);
      if (Array.isArray(parsed.mealCombos)) setMealCombos(parsed.mealCombos);
      if (Array.isArray(parsed.customExercises)) setCustomExercises(parsed.customExercises);
      if (Array.isArray(parsed.customSupplements)) setCustomSupplements(parsed.customSupplements);
      if (Array.isArray(parsed.hiddenSupplementIds)) setHiddenSupplementIds(parsed.hiddenSupplementIds);
      if (parsed.biometricsMap && typeof parsed.biometricsMap === 'object') {
        setBiometricsMap(parsed.biometricsMap);
      }
      if (parsed.barcodeCache && typeof parsed.barcodeCache === 'object') {
        setBarcodeCache(parsed.barcodeCache);
      }
      if (Array.isArray(parsed.bodyMeasurements)) {
        setBodyMeasurements(sortMeasurementsDesc(parsed.bodyMeasurements));
      }
      let photoMsg = '';
      if (Array.isArray(parsed.photos) && parsed.photos.length > 0) {
        await replaceAllLocalPhotos(parsed.photos);
        const refreshed = await getAllLocalPhotos();
        setPhotos(refreshed);
        photoMsg = ` · ${parsed.photos.length} photos`;
      }
      notify(
        `Restored ${parsed.workouts.length} sessions · ${parsed.routines.length} routines${photoMsg}`,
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
    notify('Sample demo logs loaded (for testing only)', 'info');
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

  const handleDeleteWorkout = async (id: string) => {
    const target = workouts.find((w) => w.id === id);
    if (target && isPastDayLocked(target.dateKey)) {
      notify('Past days are locked after midnight', 'warn');
      return;
    }
    const nextWorkouts = workouts.filter((w) => w.id !== id);
    setWorkouts(nextWorkouts);

    if (target && target.authorId === currentUid && target.dateKey === todayKey) {
      const remainingToday = nextWorkouts.filter(
        (w) => w.authorId === currentUid && w.dateKey === todayKey,
      );
      const stillWorkedOut = remainingToday.length > 0;
      const keepRestDay = !stillWorkedOut && restDayKeys.includes(todayKey);
      const nextWorkoutDone = stillWorkedOut || keepRestDay;
      const nextVolume = remainingToday.reduce((acc, w) => acc + w.totalVolume, 0);
      const updatedLog: DailyLogRecord = {
        ...todayLog,
        waterDone: todayWaterDone,
        foodDone: todayFoodDone,
        workoutDone: nextWorkoutDone,
        totalVolume: nextVolume,
        posterReady: todayWaterDone && todayFoodDone && nextWorkoutDone,
        expiresAtMs: Date.now() + EIGHT_DAYS_MS,
        updatedAtMs: Date.now(),
      };
      updatedLog.streakDay = computeStreaks(
        nextWorkouts.filter((w) => w.authorId === currentUid),
        [updatedLog, ...dailyLogs.filter((l) => l.id !== updatedLog.id && l.authorId === currentUid)],
        restDayKeys,
      ).currentStreak;
      await persistDailyLog(updatedLog);
    }

    if (fbUser && crew) {
      try {
        await deleteWorkoutFromCloud(crew.id, id);
        notify('Session deleted locally & from crew', 'info');
        return;
      } catch {
        notify('Removed locally · Cloud delete will retry online', 'warn');
        return;
      }
    }
    notify('Session removed from local history', 'info');
  };

  const myIsAtGymNow = useMemo(() => {
    const me = crewMembers.find((m) => m.uid === currentUid);
    return me ? isMemberAtGymNow(me) : false;
  }, [crewMembers, currentUid]);

  const handleSaveGymPin = async (gym: CrewGymConfig) => {
    if (!crew || !fbUser) {
      throw new Error('Sign in and join a crew first to pin a shared gym.');
    }
    const saved = await updateCrewGymInCloud(crew.id, gym);
    setCrew((prev) => (prev ? { ...prev, gym: saved } : prev));
    notify(`Pinned ${saved.name}`, 'success');
  };

  const handleClearGymPin = async () => {
    if (!crew || !fbUser) return;
    await clearCrewGymInCloud(crew.id);
    setCrew((prev) => (prev ? { ...prev, gym: null } : prev));
    notify('Crew gym pin removed', 'info');
  };

  const handleSetGymPresence = async (atGym: boolean) => {
    if (!crew || !fbUser) {
      throw new Error('Sign in and join a crew to check in.');
    }
    const cleanName = settings.displayName || fbUser.displayName || 'Member';
    const initial = (settings.avatarInitial || cleanName[0] || 'M').toUpperCase();
    await updateGymPresenceInCloud(crew.id, fbUser.uid, cleanName, initial, atGym);
    notify(atGym ? 'Live at the gym!' : 'Checked out from gym', atGym ? 'success' : 'info');
  };

  const handleSaveLocalCardio = (session: LocalCardioSession) => {
    setLocalCardioSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)]);
  };

  const handleShareCardioToCrew = async (session: LocalCardioSession) => {
    if (!crew || !fbUser) {
      throw new Error('Join a crew first to flaunt your walk or run.');
    }
    const cloudRecord: CardioActivityRecord = {
      id: session.id,
      authorId: fbUser.uid,
      authorName: settings.displayName || fbUser.displayName || 'Member',
      type: session.type,
      dateKey: session.dateKey,
      distanceMeters: session.distanceMeters,
      durationSec: session.durationSec,
      paceSecPerKm: session.paceSecPerKm,
      approxSteps: session.approxSteps,
      caloriesBurned: session.caloriesBurned,
      note: session.note,
      startMs: session.startMs,
      endMs: session.endMs,
      createdAtMs: session.createdAtMs,
    };
    await saveCardioActivityToCloud(crew.id, cloudRecord);
    setLocalCardioSessions((prev) =>
      prev.map((s) => (s.id === session.id ? { ...s, sharedToCrew: true } : s)),
    );
    notify(`Shared ${formatDistanceKm(session.distanceMeters)} km ${session.type} to Crew Hub!`, 'success');
  };

  const handleDeleteCardioActivity = async (activityId: string) => {
    if (!crew || !fbUser) return;
    try {
      await deleteCardioActivityFromCloud(crew.id, activityId);
      setCardioActivities((prev) => prev.filter((a) => a.id !== activityId));
      notify('Removed activity post', 'info');
    } catch {
      notify('Could not delete post right now', 'warn');
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      {/* Top Bar Contract: 3 clean zones on desktop, compact 52px on mobile */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/92 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('train');
            }}
            className="text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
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
                    active ? 'text-emerald-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute -bottom-[17px] left-0 right-0 h-0.5 bg-emerald-cta" />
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
              onClick={() => {
                triggerHaptic(8);
                const nextTheme: 'dark' | 'light' = settings.theme === 'light' ? 'dark' : 'light';
                const next = { ...settings, theme: nextTheme };
                setSettings(next);
                try {
                  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(next));
                  localStorage.setItem('ironcrew_theme', nextTheme);
                } catch {
                  // ignore
                }
              }}
              aria-label={settings.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={settings.theme === 'light' ? 'Obsidian dark' : 'Porcelain light'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised transition-colors cursor-pointer"
            >
              {settings.theme === 'light' ? <Moon className="h-4 w-4 text-ink-soft" /> : <Sun className="h-4 w-4 text-amber-accent" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(true);
                if (isAdmin) refreshAdminBugs();
              }}
              aria-label="Open preferences"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <Settings className="h-4 w-4" />
              {isAdmin && openBugCount > 0 && (
                <span
                  aria-label={`${openBugCount} open bug reports`}
                  className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white shadow-sm tabular-nums"
                >
                  {openBugCount > 9 ? '9+' : openBugCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <UpdateBanner
        update={remoteUpdate}
        onOpenUpdate={() => setUpdateModalOpen(true)}
        onDismissUpdate={() => {
          if (remoteUpdate) {
            localStorage.setItem(STORAGE_KEYS.dismissedUpdate, remoteUpdate.version);
          }
          setRemoteUpdate(null);
        }}
        whatsNew={whatsNew}
        onDismissWhatsNew={() => {
          try {
            localStorage.setItem(STORAGE_KEYS.lastSeenVersionCode, String(APP_VERSION_CODE));
          } catch {
            // ignore
          }
          setWhatsNew(null);
        }}
      />

      {!onboardingOpen && (!settings.heightCm || !settings.weightKg) && !settings.bodyProfileSkipped && (
        <div className="border-b border-hairline bg-surface/90">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
            <p className="text-xs text-ink-soft">
              <span className="font-semibold text-ink">Personalize your targets:</span>{' '}
              Enter height &amp; weight to calculate BMI, ideal weight, calories, macros &amp; water.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSkipBodyProfile}
                className="min-h-[34px] rounded-lg px-2.5 text-[11px] font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => setBodyProfileOpen(true)}
                className="inline-flex min-h-[34px] items-center rounded-lg bg-emerald-cta px-3 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer whitespace-nowrap"
              >
                Calculate BMI
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main id="top" className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 md:pb-12 lg:px-8">
        {activeTab === 'train' && (
          <TrainView
            settings={settings}
            onOpenRunTracker={() => setRunTrackerOpen(true)}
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
                if (next) {
                  setRestRemainingSec(null);
                  cancelRestNotification().catch(() => {});
                }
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
            onUpdateRoutine={handleUpdateRoutine}
            onDeleteRoutine={handleDeleteRoutine}
            inCrew={Boolean(fbUser && crew)}
            isCrewOwner={Boolean(fbUser && crew && crew.ownerId === fbUser.uid)}
            restRemainingSec={restRemainingSec}
            restTotalSec={restTotalSec}
            onAdjustRest={(delta) =>
              setRestRemainingSec((prev) => {
                if (prev === null) return null;
                const next = Math.max(5, prev + delta);
                scheduleRestNotification(
                  next,
                  settings.restAlertEnabled !== false,
                  Boolean(settings.restSoundMuted),
                ).catch(() => {});
                return next;
              })
            }
            onDismissRest={() => {
              setRestRemainingSec(null);
              cancelRestNotification().catch(() => {});
            }}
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
              scheduleRestNotification(
                smartSec,
                settings.restAlertEnabled !== false,
                Boolean(settings.restSoundMuted),
              ).catch(() => {});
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
            isRestDayToday={isRestDayToday}
            hasRealWorkoutToday={hasRealWorkoutToday}
            onToggleRestDay={async () => {
              if (hasRealWorkoutToday) {
                notify('You already logged a workout today', 'info');
                return;
              }
              const nextEnabled = !isRestDayToday;
              const nextRestDayKeys = nextEnabled
                ? Array.from(new Set([...restDayKeys, todayKey]))
                : restDayKeys.filter((k) => k !== todayKey);
              setRestDayKeys(nextRestDayKeys);
              if (nextEnabled) {
                setSessionRunning(false);
                setRestRemainingSec(null);
                cancelRestNotification().catch(() => {});
              }
              const updatedLog: DailyLogRecord = {
                ...todayLog,
                waterDone: todayWaterDone,
                foodDone: todayFoodDone,
                workoutDone: nextEnabled,
                totalVolume: 0,
                posterReady: todayWaterDone && todayFoodDone && nextEnabled,
                expiresAtMs: Date.now() + EIGHT_DAYS_MS,
                updatedAtMs: Date.now(),
              };
              const s = computeStreaks(
                workouts.filter((w) => w.authorId === currentUid),
                [updatedLog, ...dailyLogs.filter((l) => l.id !== updatedLog.id && l.authorId === currentUid)],
                nextRestDayKeys,
              );
              updatedLog.streakDay = s.currentStreak;
              await persistDailyLog(updatedLog);
              if (fbUser) {
                upsertUserProfile(fbUser.uid, settings, s.currentStreak, s.bestStreak, s.monthlySessions).catch(() => {});
              }
              triggerHaptic(nextEnabled ? [25, 20, 35] : 15);
              notify(
                nextEnabled
                  ? 'Rest day logged · Streak protected — keep tracking water & food'
                  : 'Back to training mode',
                nextEnabled ? 'success' : 'info',
              );
            }}
          />
        )}

        {activeTab === 'fuel' && (
          <FuelView
            settings={settings}
            todayIntake={todayIntake}
            todayNutrition={todayNutrition}
            caloriesLogged={todayMealMacros.calories}
            carbsLogged={todayMealMacros.carbs}
            fatLogged={todayMealMacros.fat}
            missingMainMeals={missingMainMeals}
            yesterdayEntries={nutritionDays[yesterdayKey]?.entries ?? []}
            onChangeWater={handleChangeWater}
            onRemoveFoodEntry={handleRemoveFoodEntry}
            onRepeatYesterdaySlot={handleCopyYesterdayMealSlot}
            onOpenNutrition={openNutrition}
            onOpenBodyProfile={() => setBodyProfileOpen(true)}
            onOpenScanner={(mealSlot) => {
              if (mealSlot) setNutritionSheetMealSlot(mealSlot);
              setBarcodeOpen(true);
            }}
            onOpenRecipes={(mealSlot) => {
              if (mealSlot) setNutritionSheetMealSlot(mealSlot);
              setRecipeModalOpen(true);
            }}
          />
        )}

        {activeTab === 'crew' && (
          <CrewView
            settings={settings}
            userSignedIn={Boolean(fbUser)}
            onSignIn={handleOpenAuthSheet}
            crew={crew}
            crewMembers={crewMembers}
            onCreateCrew={handleCreateCrew}
            onJoinCrew={handleJoinCrew}
            onLeaveCrew={handleLeaveCrew}
            workouts={workouts}
            dailyLogs={dailyLogs}
            todayLog={todayLog}
            todayKey={todayKey}
            reactions={reactions}
            onReact={handleReact}
            onNudgeMember={handleNudgeMember}
            onOpenPoster={(log) => setPreviewPosterLog(log)}
            currentUid={currentUid}
            onNotify={notify}
            todayIntake={todayIntake}
            onChangeWater={handleChangeWater}
            caloriesLogged={todayMealMacros.calories}
            carbsLogged={todayMealMacros.carbs}
            fatLogged={todayMealMacros.fat}
            mealCount={todayMealCount}
            missingMainMeals={missingMainMeals}
            supplementsDoneCount={todayNutrition.supplementsDone.length}
            onOpenNutrition={openNutrition}
            onJumpToTrain={() => setActiveTab('train')}
            onJumpToFuel={() => setActiveTab('fuel')}
            ironRank={ironRank}
            momentumCopy={momentumCopy}
            crewAlerts={crewAlerts}
            unreadAlertCount={unreadAlertCount}
            onMarkAlertsRead={handleMarkAlertsRead}
            cardioActivities={cardioActivities}
            onOpenGymPin={() => setGymPinOpen(true)}
            onOpenRunTracker={() => setRunTrackerOpen(true)}
            onDeleteCardioActivity={handleDeleteCardioActivity}
            isAtGymNow={myIsAtGymNow}
          />
        )}

        {activeTab === 'audit' && (
          <AuditView
            settings={settings}
            todayLog={todayLog}
            dailyLogs={dailyLogs}
            workouts={workouts}
            currentUid={currentUid}
            biometricsMap={biometricsMap}
            syncingHealth={syncingHealth}
            onSyncHealthConnect={handleSyncHealthConnect}
            onUpdateTodayBiometrics={handleUpdateTodayBiometrics}
            onUpdateTodayMetrics={handleUpdateTodayMetrics}
            onJumpToTrain={() => setActiveTab('train')}
            onOpenBodyProfile={() => setBodyProfileOpen(true)}
            onNotify={notify}
            todayIntake={todayIntake}
            onChangeWater={handleChangeWater}
            caloriesLogged={todayMealMacros.calories}
            mealCount={todayMealCount}
            missingMainMeals={missingMainMeals}
            supplementsDoneCount={todayNutrition.supplementsDone.length}
            onOpenNutrition={openNutrition}
            localCardioSessions={localCardioSessions}
            onOpenRunTracker={() => setRunTrackerOpen(true)}
          />
        )}

        {activeTab === 'progress' && (
          <div className="space-y-4">
            <div className="mx-auto max-w-sm rounded-xl border border-hairline bg-canvas p-1 grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'strength', label: 'Strength' },
                  { id: 'transform', label: 'Transform' },
                ] as const
              ).map((sub) => {
                const active = progressSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setProgressSubTab(sub.id);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-surface-raised text-emerald-accent shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>

            {progressSubTab === 'strength' ? (
              <ProgressView
                settings={settings}
                workouts={workouts}
                dailyLogs={dailyLogs}
                currentUid={currentUid}
                todayKey={todayKey}
                onDeleteWorkout={handleDeleteWorkout}
                nutritionDays={nutritionDays}
                dailyIntakeMap={dailyIntakeMap}
                bodyMeasurements={bodyMeasurements}
                onLogMeasurement={() => {
                  setEditingMeasurement(null);
                  setMeasurementModalOpen(true);
                }}
                onEditMeasurement={(entry) => {
                  setEditingMeasurement(entry);
                  setMeasurementModalOpen(true);
                }}
                onDeleteMeasurement={handleDeleteMeasurement}
              />
            ) : (
              <TransformView
                settings={settings}
                photos={photos}
                onAddPhoto={handleAddPhoto}
                onDeletePhoto={handleDeletePhoto}
                onNotify={notify}
              />
            )}
          </div>
        )}
      </main>

      {/* Mobile Fixed Thumb Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-hairline bg-canvas/95 backdrop-blur-md md:hidden pb-safe"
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
                  active ? 'text-emerald-accent' : 'text-ink-muted'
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
        onUpdateSoundPrefs={handleUpdateSoundPrefs}
        userSignedIn={Boolean(fbUser)}
        userEmail={fbUser?.email}
        onSignIn={handleOpenAuthSheet}
        onSignOut={handleSignOut}
        onResetSampleData={handleResetSampleData}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onReplayGuide={() => {
          setSettingsOpen(false);
          setOnboardingOpen(true);
        }}
        onOpenBodyProfile={() => {
          setSettingsOpen(false);
          setBodyProfileOpen(true);
        }}
        onUpdateFound={(info) => {
          setRemoteUpdate(info);
          setSettingsOpen(false);
          setUpdateModalOpen(true);
        }}
        onOpenBugReport={() => {
          setSettingsOpen(false);
          setBugReportOpen(true);
        }}
        onOpenPromoReel={() => {
          setSettingsOpen(false);
          setPromoReelOpen(true);
        }}
        isAdmin={isAdmin}
        bugReports={adminBugReports}
        bugReportsLoading={adminBugsLoading}
        onRefreshBugReports={refreshAdminBugs}
        onBugReportsUpdated={setAdminBugReports}
        missingAlertLabels={missingAlertLabels}
        onNotify={notify}
      />

      <OnboardingExperience
        open={onboardingOpen && !pendingInviteCode}
        settings={settings}
        userSignedIn={Boolean(fbUser)}
        userEmail={fbUser?.email}
        signingIn={signingIn}
        signInNote={signInNote}
        onSignIn={handleSignIn}
        onComplete={handleCompleteOnboarding}
        onSkip={markOnboardingDone}
      />

      <SessionCompleteModal
        summary={sessionSummary}
        unit={settings.weightUnit}
        onClose={() => setSessionSummary(null)}
        onGoToCrew={() => setActiveTab('crew')}
        onScanFuel={() => setBarcodeOpen(true)}
        onLogMeasurements={() => {
          setEditingMeasurement(null);
          setMeasurementModalOpen(true);
        }}
      />

      <BarcodeScannerModal
        open={barcodeOpen}
        initialMealSlot={nutritionSheetMealSlot}
        barcodeCache={barcodeCache}
        customFoods={customFoods}
        onClose={() => setBarcodeOpen(false)}
        onCacheProduct={handleCacheBarcodeProduct}
        onLogFood={handleAddFoodEntry}
        onSaveCustomFood={handleAddCustomFood}
        onNotify={notify}
      />

      <RecipeBuilderModal
        open={recipeModalOpen}
        initialMealSlot={nutritionSheetMealSlot}
        mealCombos={mealCombos}
        customFoods={customFoods}
        onClose={() => setRecipeModalOpen(false)}
        onSaveRecipe={handleSaveRecipe}
        onDeleteRecipe={handleDeleteCombo}
        onLogRecipe={handleLogRecipe}
      />

      <MeasurementLogModal
        open={measurementModalOpen}
        settings={settings}
        previousEntry={sortMeasurementsDesc(bodyMeasurements)[0] ?? null}
        editingEntry={editingMeasurement}
        onClose={() => {
          setMeasurementModalOpen(false);
          setEditingMeasurement(null);
        }}
        onSave={handleSaveMeasurement}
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
        initialMealSlot={nutritionSheetMealSlot}
        onClose={() => setNutritionSheetOpen(false)}
        dateKey={todayKey}
        yesterdayKey={yesterdayKey}
        isDayLocked={isPastDayLocked(todayKey)}
        settings={settings}
        dayState={todayNutrition}
        allDays={nutritionDays}
        waterMl={todayIntakeRaw.waterMl}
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
        onOpenScanner={(meal) => {
          setNutritionSheetMealSlot(meal);
          setBarcodeOpen(true);
        }}
        onOpenRecipes={(meal) => {
          setNutritionSheetMealSlot(meal);
          setRecipeModalOpen(true);
        }}
      />

      <PosterPreviewModal
        log={previewPosterLog}
        crewName={crew?.name || 'IronCrew'}
        unit={settings.weightUnit}
        tierLabel={`${ironRank.tier} · ${ironRank.xp.toLocaleString('en-US')} XP`}
        workouts={workouts}
        onClose={() => setPreviewPosterLog(null)}
        onNotify={notify}
      />

      <UpdateModal
        update={remoteUpdate}
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        onNotify={notify}
      />

      <BodyProfileModal
        open={bodyProfileOpen}
        settings={settings}
        onApply={handleApplyBodyProfile}
        onSkip={handleSkipBodyProfile}
        onClose={() => setBodyProfileOpen(false)}
      />

      <AuthSheetModal
        open={authModalOpen}
        signingIn={signingIn}
        errorMessage={signInNote}
        errorKind={signInErrorKind}
        onConfirmSignIn={handleSignIn}
        onClose={() => setAuthModalOpen(false)}
        onNotify={notify}
      />

      <BugReportModal
        open={bugReportOpen}
        onClose={() => setBugReportOpen(false)}
        userSignedIn={Boolean(fbUser)}
        userUid={fbUser?.uid}
        authorName={fbUser?.displayName || settings.displayName || 'Member'}
        emailVerified={fbUser?.emailVerified}
        theme={settings.theme === 'light' ? 'light' : 'dark'}
        activeTab={activeTab}
        onSignIn={() => {
          setBugReportOpen(false);
          handleOpenAuthSheet();
        }}
        onNotify={notify}
      />

      <PromoReelModal
        open={promoReelOpen}
        onClose={() => setPromoReelOpen(false)}
        inviteCode={crew?.inviteCode}
        onNotify={notify}
      />

      <GymLocationModal
        open={gymPinOpen}
        onClose={() => setGymPinOpen(false)}
        crewName={crew?.name || 'IronCrew'}
        currentGym={crew?.gym}
        isAtGymNow={myIsAtGymNow}
        gymRadarEnabled={Boolean(settings.gymRadarEnabled)}
        onToggleRadar={(enabled) => {
          const next = { ...settings, gymRadarEnabled: enabled };
          setSettings(next);
          try {
            localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(next));
          } catch {
            // ignore
          }
          notify(
            enabled ? 'Gym Check-In Radar enabled' : 'Gym Check-In Radar paused',
            'info',
          );
        }}
        onSaveGym={handleSaveGymPin}
        onClearGym={handleClearGymPin}
        onSetPresence={handleSetGymPresence}
      />

      <RunTrackerModal
        open={runTrackerOpen}
        onClose={() => setRunTrackerOpen(false)}
        userUid={currentUid}
        userName={settings.displayName || fbUser?.displayName || 'Member'}
        weightKg={settings.weightKg}
        heightCm={settings.heightCm}
        stepTarget={settings.stepTarget ?? 8000}
        todayBio={biometricsMap[todayKey] ?? null}
        localSessions={localCardioSessions}
        crewGym={crew?.gym}
        hasCrew={Boolean(fbUser && crew)}
        onSyncHealthConnect={handleSyncHealthConnect}
        onSaveSession={handleSaveLocalCardio}
        onShareToCrew={handleShareCardioToCrew}
      />

      <Toast
        toast={toast}
        onDismiss={() => {
          if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
          setToast(null);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
