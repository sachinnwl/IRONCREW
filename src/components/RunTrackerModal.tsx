import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Activity,
  Award,
  Flame,
  Footprints,
  LocateFixed,
  Pause,
  Play,
  RefreshCw,
  Share2,
  ShieldCheck,
  Square,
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
} from '../lib/healthConnect';
import {
  attachFreeTileLayer,
  createRunnerPulseIcon,
  createStartPinIcon,
  isDocumentDark,
} from '../lib/freeMapTiles';
import { isNativeAndroid } from '../lib/nativeBridge';

const DEFAULT_CENTER: [number, number] = [19.076, 72.8777];

type TrackerPhase = 'ready' | 'tracking' | 'paused' | 'summary';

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
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [followUser, setFollowUser] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hcAvailable, setHcAvailable] = useState<boolean | null>(null);
  const [hcSyncing, setHcSyncing] = useState(false);
  const [startMs, setStartMs] = useState<number>(0);
  const [completedSession, setCompletedSession] = useState<LocalCardioSession | null>(null);
  const [note, setNote] = useState('');
  const [sharing, setSharing] = useState(false);
  const [sharedDone, setSharedDone] = useState(false);

  const watchIdRef = useRef<number | null>(null);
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
  const gymCircleRef = useRef<L.Circle | null>(null);
  const tileCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) return;
    checkHealthConnectAvailability()
      .then((res) => setHcAvailable(res.available))
      .catch(() => setHcAvailable(false));
  }, [open]);

  // Mount free Leaflet map
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const initialCenter: [number, number] = crewGym
      ? [crewGym.lat, crewGym.lng]
      : DEFAULT_CENTER;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });
    mapRef.current = map;

    tileCleanupRef.current = attachFreeTileLayer(map, isDocumentDark()).cleanup;

    glowPolyRef.current = L.polyline([], {
      color: '#00E5A0',
      weight: 10,
      opacity: 0.25,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    corePolyRef.current = L.polyline([], {
      color: '#00E5A0',
      weight: 4.5,
      opacity: 0.96,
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

  const stopSensors = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopSensors();
    }
    return () => stopSensors();
  }, [open]);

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

  const beginWatching = () => {
    if (!navigator.geolocation) {
      setErrorMsg('GPS location is unavailable on this browser or device.');
      return;
    }
    setErrorMsg(null);
    void requestWakeLock();
    if (tickRef.current === null) {
      tickRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const next: GeoPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          timestamp: pos.timestamp || Date.now(),
          accuracy: pos.coords.accuracy,
        };
        setAccuracyM(Math.round(pos.coords.accuracy));
        const verdict = filterGpsPoint(lastAcceptedRef.current, next, modeRef.current);
        if (verdict.accepted) {
          lastAcceptedRef.current = next;
          setPoints((prev) => [...prev, next]);
          if (verdict.deltaMeters > 0) {
            setDistanceMeters((prev) => prev + verdict.deltaMeters);
          }
        }
      },
      (err) => {
        setErrorMsg(
          err.code === 1
            ? 'Location permission denied. Enable location access to track distance and pace.'
            : 'Searching for GPS signal — step outside for best accuracy.',
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 1000,
      },
    );
  };

  const handleStart = () => {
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
    setSharedDone(false);
    setNote('');
    setFollowUser(true);
    setStartMs(Date.now());
    lastAcceptedRef.current = null;
    setPhase('tracking');
    beginWatching();
  };

  const handlePause = () => {
    stopSensors();
    setPhase('paused');
  };

  const handleResume = () => {
    setPhase('tracking');
    beginWatching();
  };

  const handleFinish = () => {
    stopSensors();
    const endMs = Date.now();
    const safeStart = startMs || endMs - elapsedSec * 1000;
    const dateKey = formatDateKey(new Date(endMs));
    const metrics = estimateCardioMetrics(distanceMeters, elapsedSec, mode, weightKg, heightCm);

    const prevTotals = computeDeduplicatedDailyTotals(dateKey, todayBio, localSessions);
    const alreadyHitBefore = prevTotals.steps >= stepTarget;

    const draft: LocalCardioSession = {
      id: `cardio-${endMs}-${Math.random().toString(36).slice(2, 8)}`,
      authorId: userUid,
      authorName: userName,
      type: mode,
      dateKey,
      distanceMeters: Math.round(distanceMeters),
      durationSec: Math.max(1, elapsedSec),
      paceSecPerKm: metrics.paceSecPerKm,
      approxSteps: metrics.approxSteps,
      caloriesBurned: metrics.caloriesBurned,
      startMs: safeStart,
      endMs,
      createdAtMs: endMs,
      route: points.slice(-500),
      sharedToCrew: false,
    };

    const nextTotals = computeDeduplicatedDailyTotals(dateKey, todayBio, [...localSessions, draft]);
    const hitNow = nextTotals.steps >= stepTarget;
    const xp = computeSessionRewardXp(draft, hitNow, alreadyHitBefore);
    draft.xpAwarded = xp.totalXp;

    onSaveSession(draft);
    setCompletedSession(draft);
    setPhase('summary');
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas pt-safe pb-safe">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-hairline bg-surface/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-accent/12 text-emerald-accent">
            <Footprints className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight text-ink">
              {phase === 'summary'
                ? `${mode === 'run' ? 'Run' : 'Walk'} Complete`
                : mode === 'run'
                  ? 'Outdoor Run'
                  : 'Outdoor Walk'}
            </h2>
            <p className="text-[11px] font-medium text-ink-muted">
              {phase === 'tracking'
                ? accuracyM !== null
                  ? `GPS Locked · ±${accuracyM} m`
                  : 'Locking GPS…'
                : phase === 'paused'
                  ? 'Paused'
                  : 'Live GPS Route & Step Sync'}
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
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted transition hover:text-ink cursor-pointer"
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
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      Sync Google Fit / Health Connect
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                      {isNativeAndroid()
                        ? hcAvailable
                          ? 'For all-day step accuracy, keep Google Fit linked to Health Connect. Manual GPS walks never double-count.'
                          : 'Install or enable Health Connect to pull Google Fit steps automatically alongside GPS tracks.'
                        : 'On Android APK, connect Google Fit via Health Connect for all-day step sync. Here you can track live walks & runs with GPS.'}
                    </p>
                  </div>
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

          {/* Free OpenStreetMap / ArcGIS Live Route Viewport */}
          <div className="relative h-[270px] w-full overflow-hidden rounded-3xl border border-hairline bg-surface shadow-inner sm:h-[310px]">
            <div ref={mapContainerRef} className="h-full w-full" />

            {isRunning && !followUser && (
              <button
                type="button"
                onClick={() => setFollowUser(true)}
                className="absolute bottom-8 right-3 z-[400] flex items-center gap-1.5 rounded-xl border border-hairline bg-surface/95 px-3 py-2 text-xs font-semibold text-ink shadow-lg backdrop-blur-md cursor-pointer"
              >
                <LocateFixed className="h-3.5 w-3.5 text-emerald-accent" />
                Re-center
              </button>
            )}
          </div>

          {/* Ready State: Mode Switcher + Consent */}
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

              {!consentGiven && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-accent/25 bg-emerald-accent/10 px-3.5 py-3 text-[11px] leading-relaxed text-ink">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                  <span>
                    Tapping Start asks for foreground GPS access solely to measure your distance, pace, steps, and route on-device. Raw GPS paths are never uploaded to the cloud.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleStart}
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

                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-hairline pt-4 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Pace
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-ink tabular-nums">
                      {formatPace(liveMetrics.paceSecPerKm)}
                      <span className="ml-0.5 text-[10px] font-medium text-ink-muted">/km</span>
                    </p>
                  </div>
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
                      Steps
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-emerald-accent tabular-nums">
                      {liveMetrics.approxSteps.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Burn
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-amber-accent tabular-nums">
                      {liveMetrics.caloriesBurned}
                      <span className="ml-0.5 text-[10px] font-medium text-ink-muted">kcal</span>
                    </p>
                  </div>
                </div>
              </div>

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
                  onClick={handleFinish}
                  className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-sm font-bold text-white transition active:scale-[0.98] cursor-pointer"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Finish
                </button>
              </div>
            </>
          )}

          {/* Completion Reward & Crew Flaunt */}
          {phase === 'summary' && completedSession && rewardBreakdown && (
            <div className="space-y-4">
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
                    <p className="font-mono text-lg font-black text-emerald-accent tabular-nums">
                      {completedSession.approxSteps.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-semibold uppercase text-ink-muted">steps</p>
                  </div>
                  <div className="rounded-xl bg-canvas py-2.5">
                    <p className="font-mono text-lg font-black text-amber-accent tabular-nums">
                      {completedSession.caloriesBurned}
                    </p>
                    <p className="text-[10px] font-semibold uppercase text-ink-muted">kcal</p>
                  </div>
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

              <button
                type="button"
                onClick={onClose}
                className="flex h-11 w-full items-center justify-center rounded-xl border border-hairline bg-surface text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                Done
              </button>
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
