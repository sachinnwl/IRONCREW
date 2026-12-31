import type {
  CrewMemberSummary,
  DailyLogRecord,
  RoutineTemplate,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { EXTENDED_EXERCISE_CATALOG } from './exerciseCatalog';
import { buildWarmupSets } from '../lib/analytics';

export const EXERCISE_CATALOG = EXTENDED_EXERCISE_CATALOG;

export const DEFAULT_SETTINGS: UserSettings = {
  displayName: 'You',
  avatarInitial: 'Y',
  trainingWindow: 'morning',
  windowStart: '06:00',
  windowEnd: '09:30',
  restSeconds: 90,
  auditHour: 20,
  weightUnit: 'kg',
  bodyUnit: 'cm',
  waterTargetMl: 3500,
  proteinTargetG: 150,
  calorieTarget: 2200,
  carbsTargetG: 240,
  fatTargetG: 70,
  restSoundMuted: false,
  restSoundVolume: 0.85,
  smartRestEnabled: true,
  stepTarget: 10000,
  restAlertEnabled: true,
  auditAlertEnabled: true,
  theme: 'dark',
};

export const STARTER_ROUTINES: RoutineTemplate[] = [
  {
    id: 'routine-push-power',
    authorId: 'local-seed',
    authorName: 'IronCrew',
    name: 'Push Power',
    focus: 'Chest · Shoulders · Triceps',
    cloneCount: 3,
    updatedAtMs: Date.now() - 86400000 * 2,
    exercises: [
      {
        exerciseId: 'barbell-bench',
        name: 'Barbell Bench Press',
        muscleGroup: 'Chest',
        warmupCount: 2,
        workingCount: 3,
        cooldownCount: 1,
        defaultWeight: 70,
        defaultReps: 8,
        supersetGroup: null,
      },
      {
        exerciseId: 'incline-db-press',
        name: 'Incline Dumbbell Press',
        muscleGroup: 'Chest',
        warmupCount: 1,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 25,
        defaultReps: 10,
        supersetGroup: null,
      },
      {
        exerciseId: 'lateral-raise',
        name: 'Cable Lateral Raise',
        muscleGroup: 'Shoulders',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 10,
        defaultReps: 14,
        supersetGroup: 1,
      },
      {
        exerciseId: 'rope-pushdown',
        name: 'Cable Tricep Pushdown',
        muscleGroup: 'Arms',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 1,
        defaultWeight: 22.5,
        defaultReps: 12,
        supersetGroup: 1,
      },
    ],
  },
  {
    id: 'routine-pull-hypertrophy',
    authorId: 'local-seed',
    authorName: 'IronCrew',
    name: 'Pull Density',
    focus: 'Back · Rear Delts · Biceps',
    cloneCount: 2,
    updatedAtMs: Date.now() - 86400000 * 4,
    exercises: [
      {
        exerciseId: 'barbell-row',
        name: 'Bent-Over Barbell Row',
        muscleGroup: 'Back',
        warmupCount: 2,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 65,
        defaultReps: 8,
        supersetGroup: null,
      },
      {
        exerciseId: 'lat-pulldown',
        name: 'Neutral-Grip Lat Pulldown',
        muscleGroup: 'Back',
        warmupCount: 1,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 55,
        defaultReps: 10,
        supersetGroup: null,
      },
      {
        exerciseId: 'face-pull',
        name: 'Rope Face Pull',
        muscleGroup: 'Shoulders',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 17.5,
        defaultReps: 15,
        supersetGroup: 1,
      },
      {
        exerciseId: 'ez-curl',
        name: 'EZ-Bar Bicep Curl',
        muscleGroup: 'Arms',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 1,
        defaultWeight: 30,
        defaultReps: 10,
        supersetGroup: 1,
      },
    ],
  },
  {
    id: 'routine-legs-strength',
    authorId: 'local-seed',
    authorName: 'IronCrew',
    name: 'Lower Foundation',
    focus: 'Quads · Hamstrings · Core',
    cloneCount: 1,
    updatedAtMs: Date.now() - 86400000 * 6,
    exercises: [
      {
        exerciseId: 'back-squat',
        name: 'Barbell Back Squat',
        muscleGroup: 'Legs',
        warmupCount: 2,
        workingCount: 4,
        cooldownCount: 0,
        defaultWeight: 90,
        defaultReps: 6,
        supersetGroup: null,
      },
      {
        exerciseId: 'rdl',
        name: 'Romanian Deadlift',
        muscleGroup: 'Legs',
        warmupCount: 1,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 75,
        defaultReps: 8,
        supersetGroup: null,
      },
      {
        exerciseId: 'leg-curl',
        name: 'Seated Hamstring Curl',
        muscleGroup: 'Legs',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 0,
        defaultWeight: 42.5,
        defaultReps: 12,
        supersetGroup: null,
      },
      {
        exerciseId: 'cable-crunch',
        name: 'Kneeling Cable Crunch',
        muscleGroup: 'Core',
        warmupCount: 0,
        workingCount: 3,
        cooldownCount: 1,
        defaultWeight: 35,
        defaultReps: 15,
        supersetGroup: null,
      },
    ],
  },
];

export function formatDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysAgoKey(daysAgo: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - daysAgo);
  return formatDateKey(dt);
}

export function getSeededWorkouts(uid: string, displayName: string): WorkoutRecord[] {
  const make = (
    idx: number,
    daysAgo: number,
    title: string,
    exList: { id: string; name: string; muscle: 'Chest' | 'Back' | 'Shoulders' | 'Legs' | 'Arms' | 'Core'; w: number; r: number; sets: number }[],
    prCount: number,
    backfilled = false,
  ): WorkoutRecord => {
    const exercises = exList.map((ex, i) => {
      const workingSets = Array.from({ length: ex.sets }, (_, s) => ({
        id: `seed-${idx}-${i}-w-${s}`,
        phase: 'working' as const,
        weight: ex.w,
        reps: ex.r,
        completed: true,
      }));
      const catalogMatch = EXERCISE_CATALOG.find((c) => c.id === ex.id);
      const warmupPlan = buildWarmupSets(ex.w, 1, 'kg', catalogMatch?.equipment);
      return {
        id: `seed-${idx}-ex-${i}`,
        exerciseId: ex.id,
        name: ex.name,
        muscleGroup: ex.muscle,
        warmupSets: warmupPlan.map((wu, wi) => ({
          id: `seed-${idx}-${i}-wu-${wi}`,
          phase: 'warmup' as const,
          weight: wu.weight,
          reps: wu.reps,
          completed: true,
        })),
        workingSets,
        cooldownSets: [],
      };
    });
    const totalVolume = exList.reduce((acc, ex) => acc + ex.w * ex.r * ex.sets, 0);
    const workingSetsCount = exList.reduce((acc, ex) => acc + ex.sets, 0);
    const bestE1rm = Math.max(
      0,
      ...exList.map((ex) => Math.round(ex.w * (1 + ex.r / 30) * 10) / 10),
    );
    return {
      id: `seed-workout-${idx}`,
      authorId: uid,
      authorName: displayName,
      title,
      dateKey: daysAgoKey(daysAgo),
      exercises,
      totalVolume,
      workingSetsCount,
      prCount,
      bestE1rm,
      durationSec: 2580 + idx * 140,
      backfilled,
      createdAtMs: Date.now() - daysAgo * 86400000,
    };
  };

  return [
    make(1, 14, 'Push Power', [
      { id: 'barbell-bench', name: 'Barbell Bench Press', muscle: 'Chest', w: 62.5, r: 8, sets: 3 },
      { id: 'ohp', name: 'Overhead Barbell Press', muscle: 'Shoulders', w: 40, r: 8, sets: 3 },
      { id: 'rope-pushdown', name: 'Cable Tricep Pushdown', muscle: 'Arms', w: 20, r: 12, sets: 3 },
    ], 1),
    make(2, 12, 'Pull Density', [
      { id: 'barbell-row', name: 'Bent-Over Barbell Row', muscle: 'Back', w: 57.5, r: 8, sets: 3 },
      { id: 'lat-pulldown', name: 'Neutral-Grip Lat Pulldown', muscle: 'Back', w: 50, r: 10, sets: 3 },
      { id: 'ez-curl', name: 'EZ-Bar Bicep Curl', muscle: 'Arms', w: 25, r: 10, sets: 3 },
    ], 0),
    make(3, 10, 'Lower Foundation', [
      { id: 'back-squat', name: 'Barbell Back Squat', muscle: 'Legs', w: 82.5, r: 6, sets: 4 },
      { id: 'rdl', name: 'Romanian Deadlift', muscle: 'Legs', w: 67.5, r: 8, sets: 3 },
      { id: 'cable-crunch', name: 'Kneeling Cable Crunch', muscle: 'Core', w: 30, r: 15, sets: 3 },
    ], 1),
    make(4, 7, 'Push Power', [
      { id: 'barbell-bench', name: 'Barbell Bench Press', muscle: 'Chest', w: 67.5, r: 8, sets: 3 },
      { id: 'ohp', name: 'Overhead Barbell Press', muscle: 'Shoulders', w: 42.5, r: 8, sets: 3 },
      { id: 'rope-pushdown', name: 'Cable Tricep Pushdown', muscle: 'Arms', w: 22.5, r: 12, sets: 3 },
    ], 1, true),
    make(5, 4, 'Pull Density', [
      { id: 'barbell-row', name: 'Bent-Over Barbell Row', muscle: 'Back', w: 62.5, r: 8, sets: 3 },
      { id: 'lat-pulldown', name: 'Neutral-Grip Lat Pulldown', muscle: 'Back', w: 55, r: 10, sets: 3 },
      { id: 'ez-curl', name: 'EZ-Bar Bicep Curl', muscle: 'Arms', w: 27.5, r: 10, sets: 3 },
    ], 1),
    make(6, 2, 'Lower Foundation', [
      { id: 'back-squat', name: 'Barbell Back Squat', muscle: 'Legs', w: 90, r: 6, sets: 4 },
      { id: 'rdl', name: 'Romanian Deadlift', muscle: 'Legs', w: 72.5, r: 8, sets: 3 },
      { id: 'cable-crunch', name: 'Kneeling Cable Crunch', muscle: 'Core', w: 35, r: 15, sets: 3 },
    ], 2),
    make(7, 1, 'Push Power', [
      { id: 'barbell-bench', name: 'Barbell Bench Press', muscle: 'Chest', w: 70, r: 8, sets: 3 },
      { id: 'incline-db-press', name: 'Incline Dumbbell Press', muscle: 'Chest', w: 26, r: 10, sets: 3 },
      { id: 'lateral-raise', name: 'Cable Lateral Raise', muscle: 'Shoulders', w: 10, r: 14, sets: 3 },
    ], 1),
  ];
}

export function getSeededDailyLogs(uid: string, displayName: string): DailyLogRecord[] {
  const TTL_MS = 8 * 24 * 60 * 60 * 1000;
  return [
    {
      id: `local-log-${daysAgoKey(2)}`,
      authorId: uid,
      authorName: displayName,
      dateKey: daysAgoKey(2),
      waterDone: true,
      foodDone: true,
      workoutDone: true,
      recoveryScore: 81,
      restingHr: 56,
      strain: 14.2,
      sleepHours: 7.4,
      sleepQuality: 84,
      totalVolume: 4480,
      streakDay: 4,
      posterReady: true,
      expiresAtMs: Date.now() - 2 * 86400000 + TTL_MS,
      updatedAtMs: Date.now() - 2 * 86400000,
    },
    {
      id: `local-log-${daysAgoKey(1)}`,
      authorId: uid,
      authorName: displayName,
      dateKey: daysAgoKey(1),
      waterDone: true,
      foodDone: true,
      workoutDone: true,
      recoveryScore: 86,
      restingHr: 54,
      strain: 15.6,
      sleepHours: 7.8,
      sleepQuality: 88,
      totalVolume: 3000,
      streakDay: 5,
      posterReady: true,
      expiresAtMs: Date.now() - 1 * 86400000 + TTL_MS,
      updatedAtMs: Date.now() - 1 * 86400000,
    },
  ];
}

export function buildEmptyCrewHint(currentUser: CrewMemberSummary): CrewMemberSummary[] {
  return [currentUser];
}
