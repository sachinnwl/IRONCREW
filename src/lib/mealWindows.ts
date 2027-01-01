import type { FoodLogEntry, MealSlot } from '../types';

export interface MealReminderSchedule {
  slot: MealSlot;
  label: string;
  notificationId: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
  optional?: boolean;
}

/**
 * Internal meal reminder schedule paired with smart default slot logic.
 * Kept strictly internal — time windows are never rendered in the UI.
 */
export const MEAL_REMINDER_SCHEDULES: MealReminderSchedule[] = [
  {
    slot: 'breakfast',
    label: 'Breakfast',
    notificationId: 1101,
    hour: 11,
    minute: 5,
    title: 'Missed Breakfast?',
    body: 'Tap to log your morning fuel and keep your macros accurate.',
  },
  {
    slot: 'lunch',
    label: 'Lunch',
    notificationId: 1102,
    hour: 16,
    minute: 5,
    title: 'Missed Lunch?',
    body: 'Quick-log your afternoon meal so today stays on target.',
  },
  {
    slot: 'snacks',
    label: 'Snacks',
    notificationId: 1103,
    hour: 19,
    minute: 5,
    title: 'Missed Snacks?',
    body: 'Log any tea-time snack or shake if you had one today.',
    optional: true,
  },
  {
    slot: 'dinner',
    label: 'Dinner',
    notificationId: 1104,
    hour: 21,
    minute: 30,
    title: 'Missed Dinner?',
    body: 'Tap to log dinner before your daily audit wraps up.',
  },
];

/**
 * Smart default meal slot based on current local time.
 * Internal cutoffs stay hidden from the interface.
 */
export function getDefaultMealSlot(now: Date = new Date()): MealSlot {
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 19) return 'snacks';
  return 'dinner';
}

export function getMealSchedule(slot: MealSlot): MealReminderSchedule {
  return (
    MEAL_REMINDER_SCHEDULES.find((item) => item.slot === slot) ??
    MEAL_REMINDER_SCHEDULES[0]
  );
}

/**
 * Returns meal slots whose internal reminder moment has already passed today
 * and have zero logged entries so far.
 */
export function getMissedMealSlotsForNow(
  entries: FoodLogEntry[],
  includeSnacks = false,
  now: Date = new Date(),
): MealSlot[] {
  const logged = new Set<MealSlot>(entries.map((entry) => entry.meal));
  const minutesNow = now.getHours() * 60 + now.getMinutes();

  return MEAL_REMINDER_SCHEDULES.filter((schedule) => {
    if (schedule.optional && !includeSnacks) return false;
    if (logged.has(schedule.slot)) return false;
    const triggerMinutes = schedule.hour * 60 + schedule.minute;
    return minutesNow >= triggerMinutes;
  }).map((schedule) => schedule.slot);
}

/**
 * Returns the next upcoming trigger Date for a meal reminder slot.
 * If today's trigger has passed, returns tomorrow's trigger Date.
 */
export function getNextMealTriggerDate(
  schedule: MealReminderSchedule,
  now: Date = new Date(),
): Date {
  const candidate = new Date(now);
  candidate.setHours(schedule.hour, schedule.minute, 0, 0);
  if (candidate.getTime() <= now.getTime() + 15_000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}
