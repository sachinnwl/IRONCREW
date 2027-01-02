import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { MealSlot } from '../types';
import {
  MEAL_REMINDER_SCHEDULES,
  getMealSchedule,
  getNextMealTriggerDate,
} from './mealWindows';

const REST_NOTIFICATION_ID = 1001;
const AUDIT_NOTIFICATION_ID = 1002;
const AUDIT_RETRY_NOTIFICATION_ID = 1003;

// Android permanently locks channel importance & sound once created — bump to -v3/-v2 so
// existing installs immediately switch off the old silent `sound: 'default'` channels and
// get real bundled res/raw/ironcrew_*.wav loud notification audio without reinstalling.
const LEGACY_CHANNEL_IDS = [
  'ironcrew-rest-alerts',
  'ironcrew-daily-audit',
  'ironcrew-crew-alerts',
  'ironcrew-rest-alerts-v2',
  'ironcrew-daily-audit-v2',
  'ironcrew-crew-alerts-v2',
  'ironcrew-meals-v1',
];
const REST_CHANNEL_ID = 'ironcrew-rest-alerts-v3';
const AUDIT_CHANNEL_ID = 'ironcrew-daily-audit-v3';
const CREW_CHANNEL_ID = 'ironcrew-crew-alerts-v3';
const MEAL_CHANNEL_ID = 'ironcrew-meals-v2';

const SOUND_REST = 'ironcrew_rest.wav';
const SOUND_AUDIT = 'ironcrew_audit.wav';
const SOUND_CREW = 'ironcrew_crew.wav';
const SOUND_MEAL = 'ironcrew_meal.wav';

export const APP_VERSION = '1.5.1';
export const APP_VERSION_CODE = 10501;
export const CURRENT_RELEASE_NOTES: string[] = [
  'Fixed silent Android notifications with real loud bundled sounds for Rest Timer, Evening Audit, Meals & Crew Alerts',
  'Notification volume & mute preferences now persist instantly when dragged — never lost on close or cloud sync',
  'Smarter time-aware missed meal reminders with live background checks, notification tap deep-linking & inline Fuel prompt',
  'Includes redesigned Fuel Hero ring, swipeable Today’s Meals deck, barcode scanner, recipes & body tape measurements',
];

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Applies matching Android/iOS status & navigation bar icon contrast for the active
 * IronCrew theme:
 * - 'dark'  (Obsidian Dark #0A0A0F)  → white/light icons (Style.Dark)
 * - 'light' (Porcelain Light #F3F4F8) → dark charcoal icons (Style.Light)
 */
export async function applySystemBarsForTheme(theme: 'dark' | 'light'): Promise<void> {
  if (!isNativePlatform()) return;
  const isLight = theme === 'light';
  try {
    await SystemBars.setStyle({
      style: isLight ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
    });
  } catch {
    // ignore on older Capacitor shells
  }
  try {
    await StatusBar.setBackgroundColor({ color: isLight ? '#F3F4F8' : '#0A0A0F' });
    await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark });
  } catch {
    // ignore on unsupported WebView versions
  }
}

export async function applyDarkSystemBars(): Promise<void> {
  const saved = (() => {
    try {
      return localStorage.getItem('ironcrew_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  })();
  await applySystemBarsForTheme(saved);
}

let channelsReady = false;

export async function ensureNotificationChannels(force = false): Promise<void> {
  if (!isNativeAndroid()) return;
  if (channelsReady && !force) return;
  try {
    for (const oldId of LEGACY_CHANNEL_IDS) {
      await LocalNotifications.deleteChannel({ id: oldId }).catch(() => {});
    }
    await LocalNotifications.createChannel({
      id: REST_CHANNEL_ID,
      name: 'Rest Timer Alerts (Loud)',
      description: 'High-priority alert with loud bell chime & vibration when your rest countdown finishes',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#00E5A0',
      sound: SOUND_REST,
    });
    await LocalNotifications.createChannel({
      id: AUDIT_CHANNEL_ID,
      name: 'Evening Streak Audit (Loud)',
      description: 'Loud double-bell reminder to close your daily Water, Food, and Workout cycle',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#F59E0B',
      sound: SOUND_AUDIT,
    });
    await LocalNotifications.createChannel({
      id: CREW_CHANNEL_ID,
      name: 'Crew PRs & Nudges (Loud)',
      description: 'Live alerts with chime when teammates hit PRs, arrive at the gym, post walks/runs, or send streak nudges',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#00E5A0',
      sound: SOUND_CREW,
    });
    await LocalNotifications.createChannel({
      id: MEAL_CHANNEL_ID,
      name: 'Meal Logging Reminders',
      description: 'Clear chime alert when a meal slot was missed today',
      importance: 4,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#F59E0B',
      sound: SOUND_MEAL,
    });
    channelsReady = true;
  } catch {
    // ignore channel errors on older OS versions
  }
}

/**
 * Configures theme-matched edge-to-edge status/nav bars, hides splash cleanly, and prepares
 * Android notification channels. Safe no-op on web browsers.
 */
export async function initNativeShell(): Promise<void> {
  if (!isNativePlatform()) return;
  await applyDarkSystemBars();
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // ignore
  }
  await ensureNotificationChannels(true);
}

/**
 * Opens an external URL (direct APK downloads, GitHub Releases, docs) reliably in Chrome /
 * Android system browser using `@capacitor/browser`. Avoids silent WebView `<a target="_blank">`
 * failures that bounce users back to the home screen.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!url) return false;
  if (isNativePlatform()) {
    try {
      await Browser.open({ url, presentationStyle: 'popover' });
      return true;
    } catch {
      try {
        window.location.href = url;
        return true;
      } catch {
        return false;
      }
    }
  }
  try {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.location.href = url;
    }
    return true;
  } catch {
    return false;
  }
}

export async function getNotificationPermissionStatus(): Promise<'granted' | 'denied' | 'prompt' | 'web'> {
  if (!isNativePlatform()) return 'web';
  try {
    const res = await LocalNotifications.checkPermissions();
    if (res.display === 'granted') return 'granted';
    if (res.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    const res = await LocalNotifications.requestPermissions();
    return res.display === 'granted';
  } catch {
    return false;
  }
}

/**
 * Schedules a single native OS notification when a smart rest timer finishes.
 * Cancels any previously scheduled rest notification so stale alerts never fire.
 */
export async function scheduleRestNotification(
  durationSec: number,
  enabled: boolean,
  muted: boolean,
): Promise<void> {
  if (!isNativePlatform() || !enabled || durationSec < 5) return;
  try {
    await ensureNotificationChannels();
    await cancelRestNotification();
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_NOTIFICATION_ID,
          title: 'Rest complete',
          body: 'Next working set ready — lock in.',
          channelId: REST_CHANNEL_ID,
          sound: muted ? undefined : SOUND_REST,
          extra: { targetTab: 'train' },
          schedule: { at: new Date(Date.now() + durationSec * 1000), allowWhileIdle: true },
        },
      ],
    });
  } catch {
    // non-fatal on web or denied permissions
  }
}

export async function cancelRestNotification(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIFICATION_ID }] });
  } catch {
    // ignore
  }
}

function formatMissingAuditBody(missingLabels?: string[]): string {
  const clean = (missingLabels ?? []).map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) {
    return 'Finish Water, Food, and Workout to keep your 6-day cycle alive.';
  }
  if (clean.length === 1) {
    return `Still open today: ${clean[0]}. Log it before midnight to keep your streak alive.`;
  }
  const last = clean[clean.length - 1];
  return `Still open today: ${clean.slice(0, -1).join(', ')} & ${last}. Close your rings to protect your streak.`;
}

function nextTrainingDayAt(hour: number, skipToday: boolean): Date {
  const clamped = Math.min(22, Math.max(12, hour));
  const target = new Date();
  target.setHours(clamped, 0, 0, 0);
  if (skipToday || target.getTime() <= Date.now() + 60_000) {
    target.setDate(target.getDate() + 1);
  }
  // Skip Sunday rest day
  if (target.getDay() === 0) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

/**
 * Schedules the evening pre-sleep streak audit reminder at `auditHour:00` plus a 1-hour
 * follow-up retry at `(auditHour + 1):00`. Automatically skips Sundays and immediately
 * cancels both alerts for today the moment Water, Food, and Workout are all completed.
 */
export async function scheduleEveningAuditReminder(
  auditHour: number,
  enabled: boolean,
  allDoneToday: boolean,
  missingLabels?: string[],
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await ensureNotificationChannels();
    await LocalNotifications.cancel({
      notifications: [{ id: AUDIT_NOTIFICATION_ID }, { id: AUDIT_RETRY_NOTIFICATION_ID }],
    });
    if (!enabled) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const clampedHour = Math.min(22, Math.max(12, auditHour));
    const retryHour = Math.min(23, clampedHour + 1);
    const now = Date.now();
    const isSundayToday = new Date().getDay() === 0;

    if (allDoneToday || isSundayToday) {
      // Quiet for the rest of today — schedule clean reminder for the next training day
      const tomorrowTarget = nextTrainingDayAt(clampedHour, true);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: AUDIT_NOTIFICATION_ID,
            title: 'Evening streak check',
            body: 'Finish Water, Food, and Workout to keep your 6-day cycle alive.',
            channelId: AUDIT_CHANNEL_ID,
            sound: SOUND_AUDIT,
            extra: { targetTab: 'audit' },
            schedule: { at: tomorrowTarget, allowWhileIdle: true },
          },
        ],
      });
      return;
    }

    const bodyText = formatMissingAuditBody(missingLabels);
    const primaryToday = new Date();
    primaryToday.setHours(clampedHour, 0, 0, 0);
    const retryToday = new Date();
    retryToday.setHours(retryHour, 0, 0, 0);

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId: string;
      sound: string;
      extra?: Record<string, string>;
      schedule: { at: Date; allowWhileIdle: boolean };
    }> = [];

    if (primaryToday.getTime() > now + 60_000) {
      notifications.push({
        id: AUDIT_NOTIFICATION_ID,
        title: 'Evening streak check',
        body: bodyText,
        channelId: AUDIT_CHANNEL_ID,
        sound: SOUND_AUDIT,
        extra: { targetTab: 'audit' },
        schedule: { at: primaryToday, allowWhileIdle: true },
      });
    }

    if (retryHour > clampedHour && retryToday.getTime() > now + 60_000) {
      notifications.push({
        id: AUDIT_RETRY_NOTIFICATION_ID,
        title: 'Last call — protect your streak',
        body: bodyText,
        channelId: AUDIT_CHANNEL_ID,
        sound: SOUND_AUDIT,
        extra: { targetTab: 'audit' },
        schedule: { at: retryToday, allowWhileIdle: true },
      });
    }

    // If both today's primary & retry have already passed, queue the next training day
    if (notifications.length === 0) {
      notifications.push({
        id: AUDIT_NOTIFICATION_ID,
        title: 'Evening streak check',
        body: 'Finish Water, Food, and Workout to keep your 6-day cycle alive.',
        channelId: AUDIT_CHANNEL_ID,
        sound: SOUND_AUDIT,
        extra: { targetTab: 'audit' },
        schedule: { at: nextTrainingDayAt(clampedHour, true), allowWhileIdle: true },
      });
    }

    await LocalNotifications.schedule({ notifications });
  } catch {
    // ignore
  }
}

/**
 * Fires a live test streak-audit notification in ~2 seconds so users can verify Android OS delivery & loud sound.
 */
export async function sendTestStreakAlert(
  missingLabels?: string[],
): Promise<'scheduled' | 'denied' | 'web'> {
  if (!isNativePlatform()) return 'web';
  try {
    await ensureNotificationChannels(true);
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      perm = await LocalNotifications.requestPermissions();
    }
    if (perm.display !== 'granted') return 'denied';
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 1999,
          title: 'IronCrew · Streak Alert Test',
          body: formatMissingAuditBody(missingLabels),
          channelId: AUDIT_CHANNEL_ID,
          sound: SOUND_AUDIT,
          extra: { targetTab: 'audit' },
          schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true },
        },
      ],
    });
    return 'scheduled';
  } catch {
    return 'denied';
  }
}

function stableNotificationId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 2000 + (Math.abs(hash) % 7000);
}

/**
 * Fires a native Android notification when live crew data receives a new teammate PR,
 * unlocked daily poster, or streak nudge.
 */
export async function sendCrewAlertNotification(
  idKey: string,
  title: string,
  body: string,
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await ensureNotificationChannels();
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: stableNotificationId(idKey),
          title,
          body,
          channelId: CREW_CHANNEL_ID,
          sound: SOUND_CREW,
          extra: { targetTab: 'crew' },
          schedule: { at: new Date(Date.now() + 400), allowWhileIdle: true },
        },
      ],
    });
  } catch {
    // ignore
  }
}

/**
 * Schedules hidden meal-window missed-food alerts (IDs 1101–1104).
 * Meals already logged today are pushed to tomorrow so the user is never nagged.
 */
export async function scheduleMealWindowReminders(
  loggedSlots: MealSlot[],
  enabled: boolean,
  includeSnacks = false,
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await ensureNotificationChannels();
    await LocalNotifications.cancel({
      notifications: MEAL_REMINDER_SCHEDULES.map((m) => ({ id: m.notificationId })),
    });
    if (!enabled) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const logged = new Set<MealSlot>(loggedSlots);
    const now = new Date();
    const notifications = MEAL_REMINDER_SCHEDULES.filter((m) => !(m.optional && !includeSnacks)).map(
      (schedule) => {
        const at = getNextMealTriggerDate(schedule, now);
        // If already logged today and trigger is still later today, push to tomorrow
        if (logged.has(schedule.slot) && at.toDateString() === now.toDateString()) {
          at.setDate(at.getDate() + 1);
        }
        return {
          id: schedule.notificationId,
          title: schedule.title,
          body: schedule.body,
          channelId: MEAL_CHANNEL_ID,
          sound: SOUND_MEAL,
          extra: { mealSlot: schedule.slot, targetTab: 'fuel' },
          schedule: { at, allowWhileIdle: true },
        };
      },
    );

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // ignore
  }
}

/**
 * Listens for Android notification taps and routes directly to the relevant tab or meal slot.
 */
export function registerNotificationTapListener(
  onTap: (payload: { targetTab?: string; mealSlot?: MealSlot }) => void,
): () => void {
  if (!isNativePlatform()) return () => {};
  let removed = false;
  let handleRef: { remove: () => Promise<void> } | null = null;
  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = (event?.notification?.extra ?? {}) as {
      targetTab?: string;
      mealSlot?: MealSlot;
    };
    onTap(extra);
  })
    .then((h) => {
      if (removed) h.remove().catch(() => {});
      else handleRef = h;
    })
    .catch(() => {});
  return () => {
    removed = true;
    handleRef?.remove().catch(() => {});
  };
}

export async function cancelMealWindowReminder(slot: MealSlot): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const schedule = getMealSchedule(slot);
    await LocalNotifications.cancel({ notifications: [{ id: schedule.notificationId }] });
  } catch {
    // ignore
  }
}

export function registerHardwareBackButton(onBack: () => boolean): () => void {
  if (!isNativePlatform()) return () => {};
  let removed = false;
  let handleRef: { remove: () => Promise<void> } | null = null;
  CapApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      CapApp.exitApp().catch(() => {});
    }
  })
    .then((h) => {
      if (removed) h.remove().catch(() => {});
      else handleRef = h;
    })
    .catch(() => {});
  return () => {
    removed = true;
    handleRef?.remove().catch(() => {});
  };
}

export function registerAppResumeListener(onResume: () => void): () => void {
  if (!isNativePlatform()) return () => {};
  let removed = false;
  let handleRef: { remove: () => Promise<void> } | null = null;
  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) onResume();
  })
    .then((h) => {
      if (removed) h.remove().catch(() => {});
      else handleRef = h;
    })
    .catch(() => {});
  return () => {
    removed = true;
    handleRef?.remove().catch(() => {});
  };
}

export interface RemoteVersionInfo {
  version: string;
  versionCode: number;
  releaseUrl: string;
  releasesPageUrl?: string;
  assetName?: string;
  assetSizeBytes?: number;
  notes: string;
  highlights?: string[];
}

export type UpdateCheckResult =
  | { status: 'update'; update: RemoteVersionInfo }
  | { status: 'up-to-date' }
  | { status: 'offline' }
  | { status: 'unconfigured' }
  | { status: 'error' };

const GITHUB_RAW_VERSION_URL =
  'https://raw.githubusercontent.com/sachinnwl/IRONCREW/main/public/version.json';
const GITHUB_RELEASES_LATEST_URL =
  'https://api.github.com/repos/sachinnwl/IRONCREW/releases/latest';
const GITHUB_RELEASES_PAGE_URL =
  'https://github.com/sachinnwl/IRONCREW/releases/latest';

function parseVersionCode(version: string): number {
  const parts = version
    .replace(/^v/i, '')
    .split('.')
    .map((p) => Number.parseInt(p, 10));
  if (parts.length === 0 || Number.isNaN(parts[0])) return 0;
  const [major = 0, minor = 0, patch = 0] = parts;
  return major * 10000 + minor * 100 + patch;
}

/**
 * Checks the public GitHub Releases API (prefers direct APK download link + exact published
 * release tag) and raw `public/version.json` on `main` (zero API rate limits, zero keys,
 * 100% free forever).
 */
export async function checkForApkUpdateDetailed(): Promise<UpdateCheckResult> {
  if (!navigator.onLine) return { status: 'offline' };
  let sawNotFound = false;

  // 1. Check published GitHub Release first so the user only sees an update once the APK is actually built & attached.
  try {
    const res = await fetch(`${GITHUB_RELEASES_LATEST_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) {
      sawNotFound = true;
    } else if (res.ok) {
      const rel = (await res.json()) as {
        tag_name?: string;
        html_url?: string;
        body?: string;
        assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
      };
      if (typeof rel.tag_name === 'string') {
        const cleanVer = rel.tag_name.replace(/^v/i, '');
        const code = parseVersionCode(cleanVer);
        if (code > APP_VERSION_CODE) {
          const apkAsset = (rel.assets ?? []).find(
            (a) =>
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.apk') &&
              typeof a.browser_download_url === 'string',
          );
          const cleanBody =
            typeof rel.body === 'string' && rel.body.trim()
              ? rel.body.split('\n\n**Install / Update')[0].trim().slice(0, 320)
              : 'Latest IronCrew Android APK release.';
          const pageUrl = rel.html_url || GITHUB_RELEASES_PAGE_URL;
          return {
            status: 'update',
            update: {
              version: cleanVer,
              versionCode: code,
              releaseUrl: apkAsset?.browser_download_url || pageUrl,
              releasesPageUrl: pageUrl,
              assetName: apkAsset?.name,
              assetSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : undefined,
              notes: cleanBody,
            },
          };
        }
        return { status: 'up-to-date' };
      }
    }
  } catch {
    // Fall through to raw version.json if GitHub API is rate-limited
  }

  // 2. Fallback: raw version.json from the public repo (no API rate limit)
  try {
    const res = await fetch(`${GITHUB_RAW_VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.status === 404) {
      sawNotFound = true;
    } else if (res.ok) {
      const data = (await res.json()) as Partial<RemoteVersionInfo>;
      if (typeof data.versionCode === 'number' && typeof data.version === 'string') {
        if (data.versionCode > APP_VERSION_CODE) {
          return {
            status: 'update',
            update: {
              version: data.version,
              versionCode: data.versionCode,
              releaseUrl:
                typeof data.releaseUrl === 'string' && data.releaseUrl
                  ? data.releaseUrl
                  : GITHUB_RELEASES_PAGE_URL,
              notes:
                typeof data.notes === 'string'
                  ? data.notes
                  : 'Performance & reliability improvements.',
              highlights: Array.isArray(data.highlights)
                ? data.highlights.filter((h): h is string => typeof h === 'string')
                : undefined,
            },
          };
        }
        return { status: 'up-to-date' };
      }
    }
  } catch {
    // ignore
  }

  if (sawNotFound) return { status: 'unconfigured' };
  return { status: 'error' };
}

/**
 * Automatic launch check: notifies only when a newer APK build is published and running natively.
 */
export async function checkForApkUpdate(): Promise<RemoteVersionInfo | null> {
  if (!isNativeAndroid()) return null;
  const result = await checkForApkUpdateDetailed();
  return result.status === 'update' ? result.update : null;
}
