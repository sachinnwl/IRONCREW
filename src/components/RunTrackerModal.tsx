import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Activity,
  Award,
  Crosshair,
  Flame,
  Footprints,
  LocateFixed,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BiometricDayRecord,
  CardioActivityType,
  CrewGymConfig,
  GeoPoint,
  LocalCardioSession,
} from '../types';
import { formatDateKey } from '../data/exercises';
import {
  computeDeduplicatedDailyTotals,
  computeSessionRewardXp,
  estimateCardioMetrics,
  filterGpsPoint,
  formatDistanceKm,
  formatDurationClock,
  formatPace,
} from '../lib/geoActivity';
import {
  checkHealthConnectAvailability,
  openHealthConnectSettingsSafely,
  queryHealthConnectWindow,
} from '../lib/healthConnect';
import {
  attachFreeTileLayer,
  createRunnerPulseIcon,
  createStartPinIcon,
  createUserBlueDotIcon,
  isDocumentDark,
} from '../lib/freeMapTiles';
import {
  checkLocationPermission,
  ensureLocationPermission,
  getCurrentCoords,
  startLocationWatch,
  type ResolvedCoords,
} from '../lib/locationBridge';
import { isNativeAndroid } from '../lib/nativeBridge';

const DEFAULT_FALLBACK_CENTER: [number, number] = [20.5937, 78.9629]; // India overview until GPS locks

type TrackerPhase = 'ready' | 'tracking' | 'paused' | 'summary';
type GpsState = 'idle' | 'locating' | 'locked' | 'denied' | 'error';

interface RunTrackerModalProps {
  open: boolean;
  onClose: () => void;
  userUid: string;
  userName: string;
  weightKg?: number;
  heightCm?: number;
  stepTarget: number;
  todayBio: BiometricDayRecord | null;
  localSessions: LocalCardioSession[];
  crewGym?: CrewGymConfig | null;
  hasCrew: boolean;
  onSyncHealthConnect: () => Promise<void>;
  onSaveSession: (session: LocalCardioSession) => void;
  onShareToCrew: (session: LocalCardioSession) => Promise<void>;
}

export function RunTrackerModal({
  open,
  onClose,
  userUid,
  userName,
  weightKg = 72,
  heightCm,
  stepTarget,
  todayBio,
  localSessions,
  crewGym,
  hasCrew,
  onSyncHealthConnect,
  onSaveSession,
  onShareToCrew,
}: RunTrackerModalProps) {
  const [mode, setMode] = useState<CardioActivityType>('walk');
  const [phase, setPhase] = useState<TrackerPhase>('ready');
  const [consentGiven, setConsentGiven] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ironcrew:gpsConsent') === '1';
    } catch {
      return false;
    }
  });
  const [points, setPoints] = useState<GeoPoint[]>([]);
  const [currentLoc, setCurrentLoc] = useState<ResolvedCoords | null>(null);
  const [gpsState, setGpsState] = useState<GpsState>('idle');
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [followUser, setFollowUser] = useState(true);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hcAvailable, setHcAvailable] = useState<boolean | null>(null);
  const [hcSyncing, setHcSyncing] = useState(false);
  const [hcWindowSyncing, setHcWindowSyncing] = useState(false);
  const [hcWindowVerified, setHcWindowVerified] = useState(false);
  const [startMs, setStartMs] = useState<number>(0);
  const [completedSession, setCompletedSession] = useState<LocalCardioSession | null>(null);
  const [note, setNote] = useState('');
  const [sharing, setSharing] = useState(false);
  const [sharedDone, setSharedDone] = useState(false);

  const watchCleanupRef = useRef<(() => void) | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const lastAcceptedRef = useRef<GeoPoint | null>(null);
  const tickRef = useRef<number | null>(null);
  const modeRef = useRef<CardioActivityType>(mode);
  modeRef.current = mode;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const glowPolyRef = useRef<L.Polyline | null>(null);
  const corePolyRef = useRef<L.Polyline | null>(null);
  const startMarkerRef = useRef<L.Marker | null>(null);
  const runnerMarkerRef = useRef<L.Marker | null>(null);
  const previewDotRef = useRef<L.Marker | null>(null);
  const gymCircleRef = useRef<L.Circle | null>(null);
  const tileCleanupRef = useRef<(() => void) | null>(null);

  const stopSensors = useCallback(() => {
    if (watchCleanupRef.current) {
      watchCleanupRef.current();
      watchCleanupRef.current = null;
    }
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const syncMyLocation = useCallback(async (requestPermission: boolean) => {
    setGpsState('locating');
    if (requestPermission) {
      setErrorMsg(null);
    }
    const res = await getCurrentCoords({
      highAccuracy: true,
      timeoutMs: 12_000,
      requestIfNeeded: requestPermission,
    });
    if (res.ok) {
      setCurrentLoc(res.coords);
      setAccuracyM(res.coords.accuracy);
      setGpsState('locked');
      setErrorMsg(null);
      setFollowUser(true);
      try {
        localStorage.setItem('ironcrew:lastCoords', JSON.stringify({ lat: res.coords.lat, lng: res.coords.lng }));
      } catch {
        // ignore storage quota
      }
      if (mapRef.current) {
        mapRef.current.flyTo([res.coords.lat, res.coords.lng], 16, { duration: 0.65 });
      }
    } else {
      if (res.kind === 'denied') {
        setGpsState('denied');
      } else {
        setGpsState('error');
      }
      if (requestPermission) {
        setErrorMsg(res.message);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    checkHealthConnectAvailability()
      .then((res) => setHcAvailable(res.available))
      .catch(() => setHcAvailable(false));
  }, [open]);

  // Mount free Leaflet map with clean muted light/dark styling
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    let savedCoords: { lat: number; lng: number } | null = null;
    try {
      const raw = localStorage.getItem('ironcrew:lastCoords');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Number.isFinite(parsed?.lat) && Number.isFinite(parsed?.lng)) {
          savedCoords = { lat: parsed.lat, lng: parsed.lng };
        }
      }
    } catch {
      savedCoords = null;
    }

    const initialCenter: [number, number] = savedCoords
      ? [savedCoords.lat, savedCoords.lng]
      : crewGym
        ? [crewGym.lat, crewGym.lng]
        : DEFAULT_FALLBACK_CENTER;
    const initialZoom = savedCoords || crewGym ? 15 : 5;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      attributionControl: true,
    });
    mapRef.current = map;

    tileCleanupRef.current = attachFreeTileLayer(map, isDocumentDark()).cleanup;

    glowPolyRef.current = L.polyline([], {
      color: '#00E5A0',
      weight: 10,
      opacity: 0.28,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    corePolyRef.current = L.polyline([], {
      color: '#00CC8E',
      weight: 4.5,
      opacity: 0.98,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    map.on('dragstart', () => {
      setFollowUser(false);
    });

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    // Theme switch live sync
    const observer = new MutationObserver(() => {
      if (!mapRef.current) return;
      tileCleanupRef.current?.();
      tileCleanupRef.current = attachFreeTileLayer(mapRef.current, isDocumentDark()).cleanup;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    // Silently auto-sync location if permission is already granted
    checkLocationPermission().then((perm) => {
      if (perm === 'granted') {
        void syncMyLocation(false);
      } else if (perm === 'denied') {
        setGpsState('denied');
      }
    });

    return () => {
      window.clearTimeout(resizeTimer);
      observer.disconnect();
      tileCleanupRef.current?.();
      tileCleanupRef.current = null;
      map.remove();
      mapRef.current = null;
      glowPolyRef.current = null;
      corePolyRef.current = null;
      startMarkerRef.current = null;
      runnerMarkerRef.current = null;
      previewDotRef.current = null;
      gymCircleRef.current = null;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync optional Crew Gym geofence circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!crewGym) {
      if (gymCircleRef.current) {
        map.removeLayer(gymCircleRef.current);
        gymCircleRef.current = null;
      }
      return;
    }
    if (!gymCircleRef.current) {
      gymCircleRef.current = L.circle([crewGym.lat, crewGym.lng], {
        radius: crewGym.radiusM,
        color: '#10B981',
        weight: 1.5,
        opacity: 0.7,
        fillColor: '#10B981',
        fillOpacity: 0.1,
        interactive: false,
      }).addTo(map);
    } else {
      gymCircleRef.current.setLatLng([crewGym.lat, crewGym.lng]);
      gymCircleRef.current.setRadius(crewGym.radiusM);
    }
  }, [crewGym, open]);

  // Sync blue dot preview before a route starts
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (points.length === 0 && currentLoc) {
      if (!previewDotRef.current) {
        previewDotRef.current = L.marker([currentLoc.lat, currentLoc.lng], {
          icon: createUserBlueDotIcon(),
          interactive: false,
        }).addTo(map);
      } else {
        previewDotRef.current.setLatLng([currentLoc.lat, currentLoc.lng]);
      }
    } else if (previewDotRef.current) {
      map.removeLayer(previewDotRef.current);
      previewDotRef.current = null;
    }
  }, [currentLoc, points.length]);

  // Sync live route polyline, start pin, and pulsing runner marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const latLngs: [number, number][] = points.map((p) => [p.lat, p.lng]);
    glowPolyRef.current?.setLatLngs(latLngs);
    corePolyRef.current?.setLatLngs(latLngs);

    if (latLngs.length > 0) {
      if (!startMarkerRef.current) {
        startMarkerRef.current = L.marker(latLngs[0], {
          icon: createStartPinIcon(),
          interactive: false,
        }).addTo(map);
      } else {
        startMarkerRef.current.setLatLng(latLngs[0]);
      }

      const latest = latLngs[latLngs.length - 1];
      if (!runnerMarkerRef.current) {
        runnerMarkerRef.current = L.marker(latest, {
          icon: createRunnerPulseIcon(phase === 'tracking'),
          interactive: false,
        }).addTo(map);
      } else {
        runnerMarkerRef.current.setLatLng(latest);
        runnerMarkerRef.current.setIcon(createRunnerPulseIcon(phase === 'tracking'));
      }

      if (phase === 'summary' && latLngs.length >= 2) {
        const bounds = L.latLngBounds(latLngs);
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 17 });
      } else if (followUser && phase === 'tracking') {
        map.panTo(latest, { animate: true, duration: 0.45 });
        if (map.getZoom() < 15) {
          map.setZoom(16);
        }
      }
    } else {
      if (startMarkerRef.current) {
        map.removeLayer(startMarkerRef.current);
        startMarkerRef.current = null;
      }
      if (runnerMarkerRef.current) {
        map.removeLayer(runnerMarkerRef.current);
        runnerMarkerRef.current = null;
      }
    }
  }, [points, followUser, phase]);

  useEffect(() => {
    if (!open) {
      stopSensors();
      setConfirmFinish(false);
    }
    return () => stopSensors();
  }, [open, stopSensors]);

  const requestWakeLock = async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Safe no-op if unsupported
    }
  };

  const beginWatching = async () => {
    stopSensors();
    setErrorMsg(null);
    setGpsState('locating');
    void requestWakeLock();
    if (tickRef.current === null) {
      tickRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    }

    const cleanup = await startLocationWatch(
      (coords) => {
        setCurrentLoc(coords);
        setAccuracyM(coords.accuracy);
        setGpsState('locked');
        setErrorMsg(null);
        const next: GeoPoint = {
          lat: coords.lat,
          lng: coords.lng,
          timestamp: coords.timestamp,
          accuracy: coords.accuracy,
        };
        const verdict = filterGpsPoint(lastAcceptedRef.current, next, modeRef.current);
        if (verdict.accepted) {
          lastAcceptedRef.current = next;
          setPoints((prev) => [...prev, next]);
          if (verdict.deltaMeters > 0) {
            setDistanceMeters((prev) => prev + verdict.deltaMeters);
          }
        }
      },
      (failure) => {
        setGpsState(failure.kind === 'denied' ? 'denied' : 'error');
        setErrorMsg(failure.message);
      },
    );
    watchCleanupRef.current = cleanup;
  };

  const resetToReady = () => {
    stopSensors();
    setPoints([]);
    setDistanceMeters(0);
    setElapsedSec(0);
    setCompletedSession(null);
    setConfirmFinish(false);
    setSharedDone(false);
    setNote('');
    setErrorMsg(null);
    setHcWindowVerified(false);
    setHcWindowSyncing(false);
    setFollowUser(true);
    lastAcceptedRef.current = null;
    setPhase('ready');
    if (currentLoc && mapRef.current) {
      mapRef.current.flyTo([currentLoc.lat, currentLoc.lng], 16, { duration: 0.5 });
    }
  };

  const handleStart = async () => {
    setErrorMsg(null);
    const perm = await ensureLocationPermission();
    if (!perm.granted) {
      setGpsState('denied');
      setErrorMsg(
        perm.failure?.message ??
          'Location access is required to track your walk or run. Allow permission and try again.',
      );
      return;
    }

    if (!consentGiven) {
      try {
        localStorage.setItem('ironcrew:gpsConsent', '1');
      } catch {
        // ignore
      }
      setConsentGiven(true);
    }

    setPoints([]);
    setDistanceMeters(0);
    setElapsedSec(0);
    setCompletedSession(null);
    setConfirmFinish(false);
    setSharedDone(false);
    setNote('');
    setHcWindowVerified(false);
    setHcWindowSyncing(false);
    setFollowUser(true);
    setStartMs(Date.now());
    lastAcceptedRef.current = null;
    setPhase('tracking');

    // Immediately grab a quick initial position so the map centers on the user right away
    void syncMyLocation(true);
    void beginWatching();
  };

  const handlePause = () => {
    stopSensors();
    setConfirmFinish(false);
    setPhase('paused');
  };

  const handleResume = () => {
    setConfirmFinish(false);
    setPhase('tracking');
    void beginWatching();
  };

  const syncVerifiedWindowStats = useCallback(
    async (session: LocalCardioSession, showNotice: boolean) => {
      if (!isNativeAndroid()) return;
      setHcWindowSyncing(true);
      if (showNotice) setErrorMsg(null);
      try {
        // Sync today's totals first so bioRecord.syncedAtMs covers this window (prevents double counting)
        await onSyncHealthConnect().catch(() => {});
        const verified = await queryHealthConnectWindow(session.startMs, session.endMs);
        if (verified && (verified.steps > 0 || verified.activeCalories > 0)) {
          const updated: LocalCardioSession = {
            ...session,
            approxSteps: verified.steps,
            caloriesBurned: verified.activeCalories,
          };
          setCompletedSession(updated);
          setHcWindowVerified(true);
          onSaveSession(updated);
        } else if (showNotice) {
          setErrorMsg(
            'No new steps synced for this window yet. Open Google Fit or your watch app to finish syncing, then tap Sync Verified Steps again.',
          );
        }
      } catch (e) {
        if (showNotice) {
          setErrorMsg(e instanceof Error ? e.message : 'Health Connect sync failed.');
        }
      } finally {
        setHcWindowSyncing(false);
      }
    },
    [onSaveSession, onSyncHealthConnect],
  );

  const handleConfirmFinish = () => {
    stopSensors();
    setConfirmFinish(false);
    const endMs = Date.now();
    const safeStart = startMs || endMs - elapsedSec * 1000;
    const dateKey = formatDateKey(new Date(endMs));
    const metrics = estimateCardioMetrics(distanceMeters, elapsedSec, mode, weightKg, heightCm);
    const hasRealEffort = distanceMeters >= 100 || elapsedSec >= 300;

    const prevTotals = computeDeduplicatedDailyTotals(dateKey, todayBio, localSessions);
    const alreadyHitBefore = prevTotals.steps >= stepTarget;

    // Never invent fake steps or calorie burns from noisy phone GPS.
    // Verified steps & active burn are pulled strictly from Health Connect / Google Fit.
    const draft: LocalCardioSession = {
      id: `cardio-${endMs}-${Math.random().toString(36).slice(2, 8)}`,
      authorId: userUid,
      authorName: userName,
      type: mode,
      dateKey,
      distanceMeters: Math.round(distanceMeters),
      durationSec: Math.max(1, elapsedSec),
      paceSecPerKm: metrics.paceSecPerKm,
      approxSteps: 0,
      caloriesBurned: 0,
      startMs: safeStart,
      endMs,
      createdAtMs: endMs,
      route: points.slice(-500),
      sharedToCrew: false,
    };

    if (hasRealEffort) {
      const nextTotals = computeDeduplicatedDailyTotals(dateKey, todayBio, [...localSessions, draft]);
      const hitNow = nextTotals.steps >= stepTarget;
      const xp = computeSessionRewardXp(draft, hitNow, alreadyHitBefore);
      draft.xpAwarded = xp.totalXp;
      onSaveSession(draft);
    } else {
      draft.xpAwarded = 0;
    }

    setHcWindowVerified(false);
    setCompletedSession(draft);
    setPhase('summary');

    if (hasRealEffort && isNativeAndroid()) {
      void syncVerifiedWindowStats(draft, false);
    }
  };

  const handleShare = async () => {
    if (!completedSession || sharing || sharedDone) return;
    setSharing(true);
    setErrorMsg(null);
    try {
      const payload: LocalCardioSession = {
        ...completedSession,
        note: note.trim().slice(0, 140) || undefined,
      };
      await onShareToCrew(payload);
      setSharedDone(true);
      setCompletedSession({ ...payload, sharedToCrew: true });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not post to Crew Hub.');
    } finally {
      setSharing(false);
    }
  };

  const handleHcSync = async () => {
    setHcSyncing(true);
    setErrorMsg(null);
    try {
      await onSyncHealthConnect();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Health Connect sync failed.');
    } finally {
      setHcSyncing(false);
    }
  };

  const liveMetrics = useMemo(
    () => estimateCardioMetrics(distanceMeters, elapsedSec, mode, weightKg, heightCm),
    [distanceMeters, elapsedSec, mode, weightKg, heightCm],
  );

  const rewardBreakdown = useMemo(() => {
    if (!completedSession) return null;
    const hasRealEffort = completedSession.distanceMeters >= 100 || completedSession.durationSec >= 300;
    const prevTotals = computeDeduplicatedDailyTotals(
      completedSession.dateKey,
      todayBio,
      localSessions.filter((s) => s.id !== completedSession.id),
    );
    const nextTotals = computeDeduplicatedDailyTotals(
      completedSession.dateKey,
      todayBio,
      localSessions,
    );
    return {
      hasRealEffort,
      xp: computeSessionRewardXp(
        completedSession,
        nextTotals.steps >= stepTarget,
        prevTotals.steps >= stepTarget,
      ),
      daySteps: nextTotals.steps,
      hitTarget: nextTotals.steps >= stepTarget,
    };
  }, [completedSession, todayBio, localSessions, stepTarget]);

  if (!open) return null;

  const isRunning = phase === 'tracking' || phase === 'paused';

  const statusText =
    gpsState === 'locating'
      ? 'Syncing GPS…'
      : gpsState === 'locked' && accuracyM !== null
        ? `GPS Locked · ±${accuracyM} m`
        : gpsState === 'denied'
          ? 'Location permission needed'
          : gpsState === 'error'
            ? 'Tap Locate to retry GPS'
            : phase === 'paused'
              ? 'Paused'
              : 'Ready to sync GPS';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas pt-safe pb-safe">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-hairline bg-surface/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-accent/12 text-emerald-accent">
            <Footprints className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold tracking-tight text-ink">
              {phase === 'summary'
                ? rewardBreakdown?.hasRealEffort
                  ? `${mode === 'run' ? 'Run' : 'Walk'} Complete`
                  : `No Movement Recorded`
                : mode === 'run'
                  ? 'Outdoor Run'
                  : 'Outdoor Walk'}
            </h2>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {phase === 'summary' ? 'Live GPS Route & Step Sync' : statusText}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isRunning) handlePause();
            onClose();
          }}
          aria-label="Close run tracker"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted transition hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 pb-8 pt-4">
        <div className="mx-auto max-w-lg space-y-4">
          {/* Health Connect / Google Fit Guidance Banner (ready phase) */}
          {phase === 'ready' && (
            <div className="rounded-2xl border border-hairline bg-surface p-3.5">
              <div className="flex items-start gap-2.5">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Pair with Google Fit or your watch for exact steps
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                    {isNativeAndroid()
                      ? hcAvailable
                        ? 'For accurate steps & calories, start a Walk/Run in Google Fit or your watch/band at the same time. IronCrew maps your route and syncs verified numbers from Health Connect automatically.'
                        : 'Install or enable Health Connect so Google Fit or your watch supplies verified steps & calories alongside your GPS route.'
                      : 'On Android APK, pair Google Fit or your watch via Health Connect for exact steps & calories. Here IronCrew maps your outdoor distance and pace cleanly.'}
                  </p>
                </div>
              </div>
              {isNativeAndroid() && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={hcSyncing}
                    onClick={handleHcSync}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-accent/12 px-3 py-1.5 text-[11px] font-semibold text-emerald-accent transition hover:bg-emerald-accent/20 active:scale-95 disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${hcSyncing ? 'animate-spin' : ''}`} />
                    {hcSyncing ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openHealthConnectSettingsSafely()}
                    className="rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-[11px] font-semibold text-ink-muted transition hover:text-ink cursor-pointer"
                  >
                    Open Health Connect
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Clean Styled OpenStreetMap / ArcGIS Live Route Viewport */}
          <div className="relative h-[270px] w-full overflow-hidden rounded-3xl border border-hairline bg-surface shadow-inner sm:h-[310px]">
            <div ref={mapContainerRef} className="h-full w-full" />

            {/* Top-right compact GPS lock chip */}
            {phase !== 'summary' && (
              <div
                className={`pointer-events-none absolute right-3 top-3 z-[400] flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold shadow-sm backdrop-blur-md ${
                  gpsState === 'locked'
                    ? 'border-emerald-accent/45 bg-surface/92 text-emerald-accent'
                    : gpsState === 'denied' || gpsState === 'error'
                      ? 'border-amber-accent/45 bg-surface/92 text-amber-accent'
                      : 'border-hairline bg-surface/92 text-ink-muted'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    gpsState === 'locked'
                      ? 'bg-emerald-cta'
                      : gpsState === 'locating'
                        ? 'animate-pulse bg-emerald-cta'
                        : gpsState === 'denied' || gpsState === 'error'
                          ? 'bg-amber-accent'
                          : 'bg-ink-ghost'
                  }`}
                />
                <span>
                  {gpsState === 'locked'
                    ? accuracyM !== null
                      ? `±${accuracyM} m`
                      : 'Locked'
                    : gpsState === 'locating'
                      ? 'Syncing…'
                      : gpsState === 'denied'
                        ? 'No GPS access'
                        : 'GPS ready'}
                </span>
              </div>
            )}

            {/* Always-available My Location / Re-center button */}
            {phase !== 'summary' && (
              <button
                type="button"
                onClick={() => void syncMyLocation(true)}
                disabled={gpsState === 'locating'}
                className="absolute bottom-8 right-3 z-[400] flex items-center gap-1.5 rounded-xl border border-hairline bg-surface/95 px-3 py-2 text-xs font-semibold text-ink shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-70 cursor-pointer"
              >
                {isRunning && !followUser ? (
                  <LocateFixed className="h-3.5 w-3.5 text-emerald-accent" />
                ) : (
                  <Crosshair
                    className={`h-3.5 w-3.5 text-emerald-accent ${
                      gpsState === 'locating' ? 'animate-spin' : ''
                    }`}
                  />
                )}
                <span>
                  {gpsState === 'locating'
                    ? 'Locating…'
                    : isRunning && !followUser
                      ? 'Re-center'
                      : 'My location'}
                </span>
              </button>
            )}
          </div>

          {/* Ready State: Mode Switcher + Consent + Start */}
          {phase === 'ready' && (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-hairline bg-surface p-1.5">
                {(['walk', 'run'] as CardioActivityType[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setMode(item)}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition cursor-pointer ${
                      mode === item
                        ? 'bg-emerald-cta text-on-accent shadow'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Footprints className="h-4 w-4" />
                    {item === 'walk' ? 'Walk' : 'Run'}
                  </button>
                ))}
              </div>

              {gpsState === 'denied' && (
                <div className="flex flex-col gap-2 rounded-2xl border border-amber-accent/35 bg-amber-accent/10 px-3.5 py-3 text-xs text-ink">
                  <p className="font-semibold text-amber-accent">Location permission required</p>
                  <p className="text-[11px] leading-relaxed text-ink-muted">
                    {isNativeAndroid()
                      ? 'Grant Location access to IronCrew (or enable "While using the app" in Android Settings → Apps → IronCrew → Permissions) so your map syncs to your live spot.'
                      : 'Allow location access in your browser prompt to sync the map to your live position.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void syncMyLocation(true)}
                    className="self-start rounded-xl bg-emerald-cta px-3 py-1.5 text-[11px] font-bold text-on-accent cursor-pointer"
                  >
                    Enable Location
                  </button>
                </div>
              )}

              {!consentGiven && gpsState !== 'denied' && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-accent/25 bg-emerald-accent/10 px-3.5 py-3 text-[11px] leading-relaxed text-ink">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                  <span>
                    Tapping Start requests foreground GPS access solely to map your route, distance, and pace on-device. Verified steps &amp; calories come from Health Connect — raw GPS paths stay private.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleStart()}
                className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-cta text-base font-extrabold tracking-tight text-on-accent shadow-lg transition active:scale-[0.98] cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" />
                Start {mode === 'run' ? 'Run' : 'Walk'}
              </button>
            </>
          )}

          {/* Active NRC-Style HUD */}
          {isRunning && (
            <>
              <div className="rounded-3xl border border-hairline bg-surface p-5 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-muted">
                  Distance
                </p>
                <div className="mt-1 flex items-baseline justify-center gap-1.5">
                  <span className="font-mono text-6xl font-black tracking-tight text-ink tabular-nums">
                    {formatDistanceKm(distanceMeters)}
                  </span>
                  <span className="text-base font-bold text-emerald-accent">km</span>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3 border-t border-hairline pt-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Time
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-ink tabular-nums">
                      {formatDurationClock(elapsedSec)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Avg Pace
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-ink tabular-nums">
                      {distanceMeters >= 100 ? formatPace(liveMetrics.paceSecPerKm) : '--:--'}
                      <span className="ml-0.5 text-[10px] font-medium text-ink-muted">/km</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Speed
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-emerald-accent tabular-nums">
                      {distanceMeters >= 100 ? liveMetrics.speedKmh.toFixed(1) : '0.0'}
                      <span className="ml-0.5 text-[10px] font-medium text-ink-muted">km/h</span>
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-[10px] font-medium text-ink-muted">
                  Steps &amp; calories sync directly from Google Fit / Health Connect (no fake GPS guessing).
                </p>
              </div>

              {confirmFinish ? (
                <div className="rounded-2xl border border-rose-accent/40 bg-surface p-4 space-y-3">
                  <div className="text-center">
                    <p className="text-sm font-bold text-ink">
                      {distanceMeters >= 100 || elapsedSec >= 300
                        ? `Finish this ${mode === 'run' ? 'run' : 'walk'}?`
                        : `Under 100 m recorded`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {distanceMeters >= 100 || elapsedSec >= 300
                        ? 'Your route distance & time will be saved, and verified steps will sync from Health Connect.'
                        : 'Keep moving outdoors to log real distance, or discard & restart cleanly.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmFinish(false)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-bold text-ink cursor-pointer"
                    >
                      Keep going
                    </button>
                    {distanceMeters >= 100 || elapsedSec >= 300 ? (
                      <button
                        type="button"
                        onClick={handleConfirmFinish}
                        className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-cta text-xs font-bold text-on-accent cursor-pointer"
                      >
                        Finish &amp; Save
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={resetToReady}
                        className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-rose-accent text-xs font-bold text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Discard &amp; Reset
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  {phase === 'tracking' ? (
                    <button
                      type="button"
                      onClick={handlePause}
                      className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface text-sm font-bold text-ink transition active:scale-[0.98] cursor-pointer"
                    >
                      <Pause className="h-5 w-5" />
                      Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResume}
                      className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-cta text-sm font-bold text-on-accent transition active:scale-[0.98] cursor-pointer"
                    >
                      <Play className="h-5 w-5 fill-current" />
                      Resume
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmFinish(true)}
                    className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-accent text-sm font-bold text-white transition active:scale-[0.98] cursor-pointer"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    Finish
                  </button>
                </div>
              )}
            </>
          )}

          {/* Completion Reward & Crew Flaunt */}
          {phase === 'summary' && completedSession && rewardBreakdown && (
            <div className="space-y-4">
              {rewardBreakdown.hasRealEffort ? (
                <>
                  <div className="rounded-3xl border border-emerald-accent/30 bg-surface p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Award className="h-5 w-5 text-emerald-accent" />
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-accent">
                          Reward Unlocked
                        </span>
                      </div>
                      <span className="rounded-lg bg-emerald-accent/12 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-accent tabular-nums">
                        +{rewardBreakdown.xp.totalXp} XP
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-canvas py-2.5">
                        <p className="font-mono text-lg font-black text-ink tabular-nums">
                          {formatDistanceKm(completedSession.distanceMeters)}
                        </p>
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">km</p>
                      </div>
                      <div className="rounded-xl bg-canvas py-2.5">
                        <p className="font-mono text-lg font-black text-ink tabular-nums">
                          {formatDurationClock(completedSession.durationSec)}
                        </p>
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">time</p>
                      </div>
                      <div className="rounded-xl bg-canvas py-2.5">
                        <p className="font-mono text-lg font-black text-emerald-accent tabular-nums">
                          {completedSession.distanceMeters >= 100
                            ? formatPace(completedSession.paceSecPerKm)
                            : '--:--'}
                        </p>
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">/km</p>
                      </div>
                    </div>

                    {/* Verified Steps & Calories from Google Fit / Health Connect */}
                    <div className="mt-3 rounded-2xl border border-hairline bg-canvas/70 px-3.5 py-2.5">
                      {completedSession.approxSteps > 0 || completedSession.caloriesBurned > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3 text-xs tabular-nums">
                            <span className="font-bold text-emerald-accent">
                              {completedSession.approxSteps.toLocaleString()} steps
                            </span>
                            {completedSession.caloriesBurned > 0 && (
                              <span className="font-bold text-amber-accent">
                                {completedSession.caloriesBurned} kcal
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-ink-muted">
                            {hcWindowVerified ? 'Verified · Health Connect' : 'Health Connect'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-ink-muted">
                            {hcWindowSyncing
                              ? 'Checking Health Connect for verified steps…'
                              : isNativeAndroid()
                                ? 'Steps & burn sync from Google Fit / watch'
                                : 'Steps sync automatically on Android APK'}
                          </span>
                          {isNativeAndroid() && (
                            <button
                              type="button"
                              disabled={hcWindowSyncing}
                              onClick={() => void syncVerifiedWindowStats(completedSession, true)}
                              className="flex items-center gap-1 rounded-lg bg-emerald-accent/12 px-2.5 py-1 text-[10px] font-bold text-emerald-accent transition hover:bg-emerald-accent/20 disabled:opacity-60 cursor-pointer"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${hcWindowSyncing ? 'animate-spin' : ''}`}
                              />
                              {hcWindowSyncing ? 'Syncing…' : 'Sync Verified Steps'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                      <span>Base +{rewardBreakdown.xp.baseXp} XP</span>
                      <span>Distance +{rewardBreakdown.xp.distanceXp} XP</span>
                      {rewardBreakdown.xp.targetBonusXp > 0 && (
                        <span className="flex items-center gap-1 font-semibold text-emerald-accent">
                          <Flame className="h-3 w-3" />
                          Daily Goal +{rewardBreakdown.xp.targetBonusXp} XP
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-[11px] text-ink-muted">
                      Today&apos;s synced total:{' '}
                      <strong className="font-semibold text-ink tabular-nums">
                        {rewardBreakdown.daySteps.toLocaleString()} / {stepTarget.toLocaleString()} steps
                      </strong>{' '}
                      {rewardBreakdown.hitTarget ? '— Daily Stride complete!' : ''}
                    </p>
                  </div>

                  {hasCrew && (
                    <div className="space-y-2.5 rounded-2xl border border-hairline bg-surface p-4">
                      <input
                        type="text"
                        maxLength={140}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Add a caption (e.g. Evening loop — beat yesterday's pace)"
                        className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs font-medium text-ink placeholder:text-ink-muted/60 focus:border-emerald-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={sharing || sharedDone}
                        onClick={handleShare}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-bold text-on-accent transition active:scale-[0.98] disabled:opacity-70 cursor-pointer"
                      >
                        <Share2 className="h-4 w-4" />
                        {sharedDone
                          ? 'Posted to Crew Hub!'
                          : sharing
                            ? 'Posting…'
                            : 'Flaunt to Crew Hub'}
                      </button>
                      <p className="text-center text-[10px] text-ink-muted">
                        Shares summary stats only — your route map stays private on-device.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-3xl border border-hairline bg-surface p-5 text-center space-y-2">
                  <p className="text-sm font-bold text-ink">No GPS movement was saved</p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Sessions under 100 m and 5 min aren&apos;t logged or awarded XP. Check that Location is enabled, step outdoors, and start again.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={resetToReady}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-accent/40 bg-emerald-accent/12 text-xs font-bold text-emerald-accent transition hover:bg-emerald-accent/20 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Start New
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-11 items-center justify-center rounded-xl border border-hairline bg-surface text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl border border-amber-accent/35 bg-amber-accent/10 px-3 py-2 text-xs font-medium text-amber-accent">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
