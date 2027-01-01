import { Geolocation } from '@capacitor/geolocation';
import { isNativeAndroid } from './nativeBridge';

export type LocationErrorKind = 'denied' | 'disabled' | 'timeout' | 'unavailable';

export interface ResolvedCoords {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

export interface LocationResult {
  ok: true;
  coords: ResolvedCoords;
}

export interface LocationFailure {
  ok: false;
  kind: LocationErrorKind;
  message: string;
}

function classifyError(err: unknown): LocationFailure {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? Number((err as { code?: unknown }).code)
      : NaN;
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : String(err ?? '');
  const lower = rawMsg.toLowerCase();

  if (
    code === 1 ||
    lower.includes('denied') ||
    lower.includes('permission') ||
    lower.includes('not authorized')
  ) {
    return {
      ok: false,
      kind: 'denied',
      message: isNativeAndroid()
        ? 'Location access is turned off for IronCrew. Tap Allow / Enable Location in Android settings.'
        : 'Location permission was blocked. Allow location access in your browser to sync your map.',
    };
  }

  if (
    lower.includes('disabled') ||
    lower.includes('not enabled') ||
    lower.includes('location services')
  ) {
    return {
      ok: false,
      kind: 'disabled',
      message: 'Device GPS / Location services are turned off. Turn on Location from Quick Settings and retry.',
    };
  }

  if (code === 3 || lower.includes('timeout')) {
    return {
      ok: false,
      kind: 'timeout',
      message: 'GPS lock timed out. Step near a window or outdoors and tap the locate button again.',
    };
  }

  return {
    ok: false,
    kind: 'unavailable',
    message: 'Could not read GPS right now. Check that Location is turned on and tap Retry.',
  };
}

/**
 * Checks location permission status without showing a system dialog.
 */
export async function checkLocationPermission(): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> {
  try {
    if (isNativeAndroid()) {
      const status = await Geolocation.checkPermissions();
      if (status.location === 'granted' || status.coarseLocation === 'granted') {
        return 'granted';
      }
      if (status.location === 'denied' && status.coarseLocation === 'denied') {
        return 'denied';
      }
      return 'prompt';
    }
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      const p = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (p.state === 'granted' || p.state === 'prompt' || p.state === 'denied') {
        return p.state;
      }
    }
  } catch {
    // ignore and let prompt happen naturally
  }
  return 'unknown';
}

/**
 * Explicitly prompts for Android runtime location permission via Capacitor Geolocation
 * (proper system dialog + Fused Location Provider). No-op on web where browser prompts automatically.
 */
export async function ensureLocationPermission(): Promise<{ granted: boolean; failure?: LocationFailure }> {
  if (!isNativeAndroid()) {
    return { granted: true };
  }
  try {
    const current = await Geolocation.checkPermissions();
    if (current.location === 'granted' || current.coarseLocation === 'granted') {
      return { granted: true };
    }
    const requested = await Geolocation.requestPermissions({
      permissions: ['location', 'coarseLocation'],
    });
    if (requested.location === 'granted' || requested.coarseLocation === 'granted') {
      return { granted: true };
    }
    return {
      granted: false,
      failure: classifyError('permission denied'),
    };
  } catch (err) {
    return { granted: false, failure: classifyError(err) };
  }
}

/**
 * Fetches a single fresh GPS coordinate using native Android Fused Location when available,
 * with clean fallback to browser Geolocation on web.
 */
export async function getCurrentCoords(options?: {
  highAccuracy?: boolean;
  timeoutMs?: number;
  requestIfNeeded?: boolean;
}): Promise<LocationResult | LocationFailure> {
  const highAccuracy = options?.highAccuracy ?? true;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const requestIfNeeded = options?.requestIfNeeded ?? true;

  if (isNativeAndroid()) {
    if (requestIfNeeded) {
      const perm = await ensureLocationPermission();
      if (!perm.granted && perm.failure) {
        return perm.failure;
      }
    } else {
      const status = await checkLocationPermission();
      if (status !== 'granted') {
        return {
          ok: false,
          kind: status === 'denied' ? 'denied' : 'unavailable',
          message: 'Tap Locate to share your GPS position.',
        };
      }
    }

    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: 10_000,
      });
      return {
        ok: true,
        coords: {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy ?? 0),
          timestamp: pos.timestamp || Date.now(),
        },
      };
    } catch (firstErr) {
      // If high-accuracy timed out indoors, try one quick balanced fallback fix
      if (highAccuracy) {
        try {
          const fallback = await Geolocation.getCurrentPosition({
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 60_000,
          });
          return {
            ok: true,
            coords: {
              lat: fallback.coords.latitude,
              lng: fallback.coords.longitude,
              accuracy: Math.round(fallback.coords.accuracy ?? 0),
              timestamp: fallback.timestamp || Date.now(),
            },
          };
        } catch {
          return classifyError(firstErr);
        }
      }
      return classifyError(firstErr);
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      ok: false,
      kind: 'unavailable',
      message: 'GPS location is unavailable on this browser or device.',
    };
  }

  return new Promise<LocationResult | LocationFailure>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          coords: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy ?? 0),
            timestamp: pos.timestamp || Date.now(),
          },
        });
      },
      (err) => resolve(classifyError(err)),
      { enableHighAccuracy: highAccuracy, timeout: timeoutMs, maximumAge: 10_000 },
    );
  });
}

/**
 * Starts continuous GPS tracking and returns a cleanup function that cleanly clears
 * either the native Capacitor watch ID or the browser watchPosition ID.
 */
export async function startLocationWatch(
  onCoords: (coords: ResolvedCoords) => void,
  onError: (failure: LocationFailure) => void,
): Promise<() => void> {
  if (isNativeAndroid()) {
    const perm = await ensureLocationPermission();
    if (!perm.granted) {
      onError(perm.failure ?? classifyError('permission denied'));
      return () => {};
    }

    let cancelled = false;
    let watchId: string | null = null;
    try {
      watchId = await Geolocation.watchPosition(
        {
          enableHighAccuracy: true,
          timeout: 15_000,
          maximumAge: 1000,
        },
        (pos, err) => {
          if (cancelled) return;
          if (err) {
            onError(classifyError(err));
            return;
          }
          if (!pos) return;
          onCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy ?? 0),
            timestamp: pos.timestamp || Date.now(),
          });
        },
      );
      if (cancelled && watchId) {
        void Geolocation.clearWatch({ id: watchId }).catch(() => {});
      }
    } catch (err) {
      onError(classifyError(err));
    }

    return () => {
      cancelled = true;
      if (watchId) {
        void Geolocation.clearWatch({ id: watchId }).catch(() => {});
        watchId = null;
      }
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError({
      ok: false,
      kind: 'unavailable',
      message: 'GPS location is unavailable on this browser or device.',
    });
    return () => {};
  }

  const browserId = navigator.geolocation.watchPosition(
    (pos) => {
      onCoords({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy ?? 0),
        timestamp: pos.timestamp || Date.now(),
      });
    },
    (err) => onError(classifyError(err)),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 1000 },
  );

  return () => {
    try {
      navigator.geolocation.clearWatch(browserId);
    } catch {
      // ignore
    }
  };
}
