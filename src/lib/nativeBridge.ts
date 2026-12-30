import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

const REST_NOTIFICATION_ID = 1001;
const AUDIT_NOTIFICATION_ID = 1002;
const REST_CHANNEL_ID = 'ironcrew-rest-alerts';
const AUDIT_CHANNEL_ID = 'ironcrew-daily-audit';

export const APP_VERSION = '1.2.2';
export const APP_VERSION_CODE = 10202;
export const CURRENT_RELEASE_NOTES: string[] = [
  'Realistic rounded warm-up ramps and cool-down weights (no more odd values like 9 kg or 18.5 kg, and 0 kg for bodyweight)',
  'Save workout modal now supports both creating a new routine and replacing any existing routine',
  'Directly editable numeric inputs for Sets, Reps, and Target weight inside the Routine Editor and smoother decimal weight typing during workouts',
  'Fixed starter Incline Dumbbell Press weight (25 kg), seeded warm-ups, and smart defaults when adding warm-up, cool-down, or isolation sets',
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
 * Re-applies dark system bar style (light/white icons on #0A0A0F obsidian background)
 * via both Capacitor 9 SystemBars and legacy StatusBar plugin so icons stay crisp
 * on Light Mode phones and after switching back from other apps.
 */
export async function applyDarkSystemBars(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await SystemBars.setStyle({ style: SystemBarsStyle.Dark });
  } catch {
    // ignore on older Capacitor shells
  }
  try {
    await StatusBar.setBackgroundColor({ color: '#0A0A0F' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // ignore on unsupported WebView versions
  }
}

/**
 * Configures obsidian edge-to-edge status/nav bars, hides splash cleanly, and prepares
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
  if (isNativeAndroid()) {
    try {
      await LocalNotifications.createChannel({
        id: REST_CHANNEL_ID,
        name: 'Rest Timer Alerts',
        description: 'Notifies when your smart rest countdown finishes',
        importance: 4,
        vibration: true,
        sound: 'default',
      });
      await LocalNotifications.createChannel({
        id: AUDIT_CHANNEL_ID,
        name: 'Evening Streak Audit',
        description: 'Gentle reminder to close your daily Water, Food, and Workout cycle',
        importance: 3,
        vibration: true,
      });
    } catch {
      // ignore channel errors on older OS versions
    }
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
          sound: muted ? undefined : 'default',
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

/**
 * Schedules the evening pre-sleep streak audit reminder for the next valid training day
 * (automatically skips Sundays).
 */
export async function scheduleEveningAuditReminder(
  auditHour: number,
  enabled: boolean,
  allDoneToday: boolean,
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: AUDIT_NOTIFICATION_ID }] });
    if (!enabled) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const target = new Date();
    target.setHours(Math.min(23, Math.max(12, auditHour)), 0, 0, 0);

    // Move to tomorrow if past today's audit hour or already completed
    if (target.getTime() <= Date.now() + 60_000 || allDoneToday) {
      target.setDate(target.getDate() + 1);
    }
    // Skip Sunday rest day
    if (target.getDay() === 0) {
      target.setDate(target.getDate() + 1);
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: AUDIT_NOTIFICATION_ID,
          title: 'Evening streak check',
          body: 'Finish Water, Food, and Workout to keep your 6-day cycle alive.',
          channelId: AUDIT_CHANNEL_ID,
          schedule: { at: target, allowWhileIdle: true },
        },
      ],
    });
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
        assets?: Array<{ name?: string; browser_download_url?: string }>;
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
          return {
            status: 'update',
            update: {
              version: cleanVer,
              versionCode: code,
              releaseUrl: apkAsset?.browser_download_url || rel.html_url || GITHUB_RELEASES_PAGE_URL,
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
