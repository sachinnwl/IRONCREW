import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

const REST_NOTIFICATION_ID = 1001;
const AUDIT_NOTIFICATION_ID = 1002;
const REST_CHANNEL_ID = 'ironcrew-rest-alerts';
const AUDIT_CHANNEL_ID = 'ironcrew-daily-audit';

export const APP_VERSION = '1.0.0';
export const APP_VERSION_CODE = 1;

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
 * Configures obsidian edge-to-edge status bar, hides splash cleanly, and prepares
 * Android notification channels. Safe no-op on web browsers.
 */
export async function initNativeShell(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await StatusBar.setBackgroundColor({ color: '#0A0A0F' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // ignore on unsupported WebView versions
  }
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
}

/**
 * Checks Firebase-hosted version.json (safe even when the GitHub repository is private).
 * Returns update info only when a newer APK build is published and running natively.
 */
export async function checkForApkUpdate(): Promise<RemoteVersionInfo | null> {
  if (!isNativeAndroid() || !navigator.onLine) return null;
  try {
    const url = 'https://arcane-reality-b3zd3.web.app/version.json';
    const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RemoteVersionInfo>;
    if (
      typeof data.versionCode === 'number' &&
      data.versionCode > APP_VERSION_CODE &&
      typeof data.version === 'string' &&
      typeof data.releaseUrl === 'string'
    ) {
      return {
        version: data.version,
        versionCode: data.versionCode,
        releaseUrl: data.releaseUrl,
        notes: typeof data.notes === 'string' ? data.notes : 'Performance & reliability improvements.',
      };
    }
    return null;
  } catch {
    return null;
  }
}
