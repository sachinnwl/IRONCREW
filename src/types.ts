export type AppTab = 'train' | 'fuel' | 'crew' | 'audit' | 'progress';

export type MuscleGroup =
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Legs'
  | 'Arms'
  | 'Core';

export type SetPhase = 'warmup' | 'working' | 'cooldown';

export interface ExerciseSet {
  id: string;
  phase: SetPhase;
  weight: number;
  reps: number;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  supersetGroup?: number | null;
  warmupSets: ExerciseSet[];
  workingSets: ExerciseSet[];
  cooldownSets: ExerciseSet[];
}

export interface WorkoutRecord {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  dateKey: string;
  exercises: SessionExercise[];
  totalVolume: number;
  workingSetsCount: number;
  prCount: number;
  bestE1rm: number;
  durationSec: number;
  backfilled: boolean;
  createdAtMs: number;
}

export interface RoutineExerciseSpec {
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  warmupCount: number;
  workingCount: number;
  cooldownCount: number;
  defaultWeight: number;
  defaultReps: number;
  supersetGroup?: number | null;
}

export interface RoutineTemplate {
  id: string;
  authorId: string;
  authorName: string;
  name: string;
  focus: string;
  exercises: RoutineExerciseSpec[];
  cloneCount: number;
  updatedAtMs: number;
}

export interface CrewGymConfig {
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  updatedAtMs?: number;
}

export interface CrewInfo {
  id: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  memberIds: string[];
  gym?: CrewGymConfig | null;
}

export interface CrewMemberProfile {
  uid: string;
  displayName: string;
  avatarInitial: string;
  joinedAtMs: number;
  updatedAtMs: number;
  atGym?: boolean;
  gymCheckInAtMs?: number;
}

export type CardioActivityType = 'walk' | 'run';

export interface GeoPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracy?: number;
}

export interface CardioActivityRecord {
  id: string;
  authorId: string;
  authorName: string;
  type: CardioActivityType;
  dateKey: string;
  distanceMeters: number;
  durationSec: number;
  paceSecPerKm: number;
  approxSteps: number;
  caloriesBurned: number;
  note?: string;
  startMs: number;
  endMs: number;
  createdAtMs: number;
}

export interface LocalCardioSession extends CardioActivityRecord {
  route: GeoPoint[];
  sharedToCrew?: boolean;
  xpAwarded?: number;
}

export interface DailyLogRecord {
  id: string;
  authorId: string;
  authorName: string;
  dateKey: string;
  waterDone: boolean;
  foodDone: boolean;
  workoutDone: boolean;
  recoveryScore: number;
  restingHr: number;
  strain: number;
  sleepHours: number;
  sleepQuality: number;
  totalVolume: number;
  streakDay: number;
  posterReady: boolean;
  expiresAtMs: number;
  updatedAtMs: number;
}

export type ReactionKind = 'fistbump' | 'fire' | 'hype' | 'nudge';

export interface ReactionRecord {
  id: string;
  authorId: string;
  targetId: string;
  kind: ReactionKind;
  createdAtMs: number;
}

export type MovementPattern =
  | 'push'
  | 'pull'
  | 'hinge'
  | 'squat'
  | 'carry'
  | 'core'
  | 'mobility'
  | 'cardio';

export interface UserSettings {
  displayName: string;
  avatarInitial: string;
  trainingWindow: 'morning' | 'evening';
  windowStart: string; // HH:MM
  windowEnd: string;   // HH:MM
  restSeconds: number;
  auditHour: number;
  weightUnit: 'kg' | 'lb';
  bodyUnit: 'cm' | 'in';
  crewId?: string;
  waterTargetMl?: number;
  proteinTargetG?: number;
  calorieTarget?: number;
  carbsTargetG?: number;
  fatTargetG?: number;
  restSoundMuted?: boolean;
  smartRestEnabled?: boolean;
  stepTarget?: number;
  restAlertEnabled?: boolean;
  auditAlertEnabled?: boolean;
  restSoundVolume?: number; // 0.2 to 1.0 (default 0.85)
  heightCm?: number;
  weightKg?: number;
  age?: number;
  sex?: 'male' | 'female' | 'other';
  activityLevel?: 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete';
  fitnessGoal?: 'lose' | 'maintain' | 'gain';
  buildTarget?: 'standard' | 'athletic';
  goalWeightKg?: number;
  bodyProfileSkipped?: boolean;
  theme?: 'dark' | 'light';
  gymRadarEnabled?: boolean;
  mealWindowAlertsEnabled?: boolean;
  snackAlertEnabled?: boolean;
}

export type PhotoMilestone = 'Weekly' | 'Monthly' | 'Semi-Annual' | 'Annual';

export interface BodyMetrics {
  bicep: number;
  chest: number;
  waist: number;
  tummy: number;
  thighs: number;
  bodyweight?: number;
}

export interface TransformationPhoto {
  id: string;
  dateKey: string;
  milestone: PhotoMilestone;
  pose: string;
  note: string;
  dataUrl: string;
  metrics: BodyMetrics;
  unit: 'cm' | 'in';
  createdAtMs: number;
}

export interface ExerciseCatalogItem {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: string;
  swaps: string[];
  secondaryMuscles?: string[];
  movementPattern?: MovementPattern;
  mechanics?: 'compound' | 'isolation';
  restSeconds?: number;
  cue?: string;
  aliases?: string[];
  isCustom?: boolean;
}

export interface CrewMemberSummary {
  uid: string;
  name: string;
  initial: string;
  prCount: number;
  volume: number;
  consistency: number;
  streak: number;
  isCurrentUser: boolean;
}

export type FoodCategory =
  | 'Homemade'
  | 'Maharashtrian'
  | 'South Indian'
  | 'Punjabi'
  | 'Street'
  | 'Brands'
  | 'Restaurant'
  | 'Drinks'
  | 'Fruits'
  | 'Desserts'
  | 'Packaged'
  | 'Basics';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export interface FoodItem {
  id: string;
  name: string;
  category: FoodCategory;
  servingLabel: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  aliases?: string[];
  barcode?: string;
  isCustom?: boolean;
}

export interface FoodLogEntry {
  id: string;
  foodId: string;
  name: string;
  category: FoodCategory;
  meal: MealSlot;
  servingLabel: string;
  multiplier: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  loggedAtMs: number;
}

export interface SavedMealCombo {
  id: string;
  name: string;
  items: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>[];
  servings?: number;
  totalWeightG?: number;
  prepNote?: string;
  updatedAtMs?: number;
}

export interface BarcodeCacheEntry {
  barcode: string;
  name: string;
  brand?: string;
  servingLabel: string;
  servingSizeG?: number;
  per100g: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  perServing?: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  source: 'openfoodfacts' | 'manual';
  cachedAtMs: number;
}

export interface BodyMeasurementEntry {
  id: string;
  dateKey: string;
  unit: 'cm' | 'in';
  weightKg?: number;
  neck?: number;
  chest?: number;
  waist?: number;
  tummy?: number;
  hips?: number;
  bicep?: number;
  thighs?: number;
  computedBodyFatPct?: number;
  leanMassKg?: number;
  fatMassKg?: number;
  note?: string;
  createdAtMs: number;
}

export interface SupplementItem {
  id: string;
  name: string;
  category: 'protein' | 'recovery';
  note: string;
  isCreatine?: boolean;
  isCustom?: boolean;
}

export interface NutritionDayState {
  entries: FoodLogEntry[];
  supplementsDone: string[];
}

export interface SleepStagesBreakdown {
  deepMin: number;
  remMin: number;
  lightMin: number;
  awakeMin: number;
}

/**
 * Strictly on-device wearable biometrics record synced from Android Health Connect
 * (or entered manually). Never uploaded to Firestore or shown on social posters.
 */
export interface BiometricDayRecord {
  dateKey: string;
  source: 'health-connect' | 'manual';
  steps: number;
  distanceMeters: number;
  activeCalories: number;
  restingHr: number | null;
  hrvMs: number | null;
  spo2Pct: number | null;
  sleepMinutes: number;
  napMinutes?: number;
  sleepQuality: number | null;
  sleepStages?: SleepStagesBreakdown;
  recoveryScore: number | null;
  strainScore: number | null;
  syncedAtMs: number;
  syncedFields?: string[];
  manualFields?: string[];
}

export type IronRankTierName = 'Bronze' | 'Silver' | 'Gold' | 'Obsidian' | 'Apex';

export interface IronRankSummary {
  xp: number;
  tier: IronRankTierName;
  nextTier: IronRankTierName | null;
  tierFloorXp: number;
  nextTierXp: number;
  progressPct: number;
  shieldsEarned: number;
  cycleProgressDays: number;
  xpBreakdown: {
    workouts: number;
    prs: number;
    perfectDays: number;
    syncs: number;
    crewSupport: number;
    cardio?: number;
  };
}

export interface CrewAlertItem {
  id: string;
  kind: 'pr' | 'poster' | 'hype' | 'nudge' | 'milestone' | 'gym' | 'cardio';
  title: string;
  subtitle: string;
  authorName: string;
  createdAtMs: number;
  targetId?: string;
}

export interface CrewChallengeSummary {
  weekStartKey: string;
  totalSessions: number;
  sessionGoal: number;
  totalVolume: number;
  volumeGoal: number;
  perfectDays: number;
  perfectDayGoal: number;
  volumeCrownUid: string | null;
  prCrownUid: string | null;
  streakCrownUid: string | null;
}

export type BugReportCategory = 'crash' | 'ui' | 'workout' | 'fuel' | 'crew' | 'other';
export type BugReportSeverity = 'minor' | 'annoying' | 'blocking';
export type BugReportStatus = 'open' | 'in_progress' | 'fixed' | 'dismissed';

export interface BugReportRecord {
  id: string;
  authorId: string;
  authorName: string;
  category: BugReportCategory;
  severity: BugReportSeverity;
  title: string;
  description: string;
  steps?: string;
  appVersion: string;
  platform: 'android' | 'web' | 'pwa';
  theme: 'dark' | 'light';
  screenTab: string;
  status: BugReportStatus;
  adminNote?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

