import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CheckCircle2,
  Crosshair,
  LogOut,
  MapPin,
  Radar,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { CrewGymConfig } from '../types';
import { haversineMeters } from '../lib/geoActivity';
import {
  attachFreeTileLayer,
  createGymPinIcon,
  createUserBlueDotIcon,
  isDocumentDark,
} from '../lib/freeMapTiles';
import { checkLocationPermission, getCurrentCoords } from '../lib/locationBridge';

const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 }; // India overview before GPS lock

interface GymLocationModalProps {
  open: boolean;
  onClose: () => void;
  crewName: string;
  currentGym: CrewGymConfig | null | undefined;
  isAtGymNow: boolean;
  gymRadarEnabled: boolean;
  onToggleRadar: (enabled: boolean) => void;
  onSaveGym: (gym: CrewGymConfig) => Promise<void>;
  onClearGym: () => Promise<void>;
  onSetPresence: (atGym: boolean) => Promise<void>;
}

export function GymLocationModal({
  open,
  onClose,
  crewName,
  currentGym,
  isAtGymNow,
  gymRadarEnabled,
  onToggleRadar,
  onSaveGym,
  onClearGym,
  onSetPresence,
}: GymLocationModalProps) {
  const [name, setName] = useState(currentGym?.name ?? '');
  const [pin, setPin] = useState<{ lat: number; lng: number }>(
    currentGym ? { lat: currentGym.lat, lng: currentGym.lng } : DEFAULT_CENTER,
  );
  const [radiusM, setRadiusM] = useState(currentGym?.radiusM ?? 120);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const tileCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(currentGym?.name ?? '');
    const initial = currentGym
      ? { lat: currentGym.lat, lng: currentGym.lng }
      : DEFAULT_CENTER;
    setPin(initial);
    setRadiusM(currentGym?.radiusM ?? 120);
    setErrorMsg(null);
  }, [open, currentGym]);

  // Initialize free Leaflet map when modal opens
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const initialCenter: [number, number] = currentGym
      ? [currentGym.lat, currentGym.lng]
      : [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: currentGym ? 16 : 5,
      zoomControl: true,
      attributionControl: true,
    });
    mapRef.current = map;

    const dark = isDocumentDark();
    tileCleanupRef.current = attachFreeTileLayer(map, dark).cleanup;

    const circle = L.circle(initialCenter, {
      radius: currentGym?.radiusM ?? 120,
      color: '#00E5A0',
      weight: 2,
      opacity: 0.9,
      fillColor: '#00E5A0',
      fillOpacity: 0.16,
      interactive: false,
    }).addTo(map);
    circleRef.current = circle;

    const marker = L.marker(initialCenter, {
      icon: createGymPinIcon(),
      draggable: true,
    }).addTo(map);
    pinMarkerRef.current = marker;

    const commitCoords = (lat: number, lng: number) => {
      setPin({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      });
    };

    map.on('click', (ev: L.LeafletMouseEvent) => {
      commitCoords(ev.latlng.lat, ev.latlng.lng);
    });
    marker.on('dragend', () => {
      const ll = marker.getLatLng();
      commitCoords(ll.lat, ll.lng);
    });

    // Ensure tiles fill container after sheet animation
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    // Watch theme changes live (dark <-> light)
    const observer = new MutationObserver(() => {
      if (!mapRef.current) return;
      tileCleanupRef.current?.();
      tileCleanupRef.current = attachFreeTileLayer(mapRef.current, isDocumentDark()).cleanup;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    // Silently snap to user location when no gym is pinned yet and permission is already granted
    if (!currentGym) {
      checkLocationPermission().then((perm) => {
        if (perm !== 'granted') return;
        getCurrentCoords({ highAccuracy: true, timeoutMs: 10_000, requestIfNeeded: false }).then((res) => {
          if (!res.ok || !mapRef.current) return;
          const coords = {
            lat: Number(res.coords.lat.toFixed(6)),
            lng: Number(res.coords.lng.toFixed(6)),
          };
          setUserPos(coords);
          setPin(coords);
          mapRef.current.flyTo([coords.lat, coords.lng], 16, { duration: 0.6 });
        });
      });
    }

    return () => {
      window.clearTimeout(resizeTimer);
      observer.disconnect();
      tileCleanupRef.current?.();
      tileCleanupRef.current = null;
      map.remove();
      mapRef.current = null;
      pinMarkerRef.current = null;
      circleRef.current = null;
      userMarkerRef.current = null;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync pin & geofence circle
  useEffect(() => {
    if (pinMarkerRef.current) {
      pinMarkerRef.current.setLatLng([pin.lat, pin.lng]);
    }
    if (circleRef.current) {
      circleRef.current.setLatLng([pin.lat, pin.lng]);
      circleRef.current.setRadius(radiusM);
    }
  }, [pin.lat, pin.lng, radiusM]);

  // Sync user blue dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos) return;
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker([userPos.lat, userPos.lng], {
        icon: createUserBlueDotIcon(),
        interactive: false,
      }).addTo(map);
    } else {
      userMarkerRef.current.setLatLng([userPos.lat, userPos.lng]);
    }
  }, [userPos]);

  const distanceToPin = useMemo(() => {
    if (!userPos) return null;
    return Math.round(haversineMeters(userPos, pin));
  }, [userPos, pin]);

  const insideRadius = distanceToPin !== null && distanceToPin <= radiusM;

  if (!open) return null;

  const handleUseCurrentLocation = async () => {
    setLocLoading(true);
    setErrorMsg(null);
    const res = await getCurrentCoords({
      highAccuracy: true,
      timeoutMs: 12_000,
      requestIfNeeded: true,
    });
    setLocLoading(false);
    if (res.ok) {
      const coords = {
        lat: Number(res.coords.lat.toFixed(6)),
        lng: Number(res.coords.lng.toFixed(6)),
      };
      setUserPos(coords);
      setPin(coords);
      if (mapRef.current) {
        mapRef.current.flyTo([coords.lat, coords.lng], 16, { duration: 0.7 });
      }
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter a gym name (at least 2 characters).');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveGym({
        name: cleanName,
        lat: pin.lat,
        lng: pin.lng,
        radiusM,
      });
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to save gym pin.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await onClearGym();
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to remove gym pin.');
    } finally {
      setSaving(false);
    }
  };

  const handlePresenceToggle = async (nextState: boolean) => {
    setPresenceBusy(true);
    setErrorMsg(null);
    try {
      await onSetPresence(nextState);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not update check-in status.');
    } finally {
      setPresenceBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:rounded-3xl animate-sheet-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-accent/12 text-emerald-accent">
              <MapPin className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-ink">
                Crew Gym Pin
              </h2>
              <p className="text-[11px] font-medium text-ink-muted">
                {crewName} · tap map or drag pin to set geofence
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gym pin modal"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted transition hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Interactive Free OpenStreetMap / ArcGIS Map */}
          <div className="relative h-[260px] w-full overflow-hidden rounded-2xl border border-hairline bg-canvas">
            <div ref={mapContainerRef} className="h-full w-full" />

            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locLoading}
              className="absolute bottom-8 right-3 z-[400] flex items-center gap-1.5 rounded-xl border border-hairline bg-surface/95 px-3 py-2 text-xs font-semibold text-ink shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              <Crosshair className={`h-3.5 w-3.5 text-emerald-accent ${locLoading ? 'animate-spin' : ''}`} />
              {locLoading ? 'Locating…' : 'Use my location'}
            </button>
          </div>

          {distanceToPin !== null && (
            <div className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs">
              <span className="text-ink-muted">Distance from pinned gym</span>
              <span
                className={`font-semibold tabular-nums ${
                  insideRadius ? 'text-emerald-accent' : 'text-ink'
                }`}
              >
                {distanceToPin >= 1000
                  ? `${(distanceToPin / 1000).toFixed(2)} km`
                  : `${distanceToPin} m`}
                {insideRadius ? ' · Inside zone' : ''}
              </span>
            </div>
          )}

          {/* Gym name + Radius */}
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Gym Name
              </label>
              <input
                type="text"
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Gold's Gym Bandra"
                className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink placeholder:text-ink-muted/60 focus:border-emerald-accent focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <span>Check-in Radius</span>
                <span className="text-emerald-accent tabular-nums">{radiusM} m</span>
              </div>
              <input
                type="range"
                min={50}
                max={300}
                step={10}
                value={radiusM}
                onChange={(e) => setRadiusM(Number(e.target.value))}
                className="w-full accent-emerald-cta"
              />
            </div>
          </div>

          {/* Opt-in Check-In Radar */}
          <div className="rounded-2xl border border-hairline bg-canvas p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Radar className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                <div>
                  <p className="text-xs font-semibold text-ink">Gym Check-In Radar</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                    When you open IronCrew inside the radius, your roster badge lights up as At the Gym and alerts teammates with sound.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={gymRadarEnabled}
                onClick={() => onToggleRadar(!gymRadarEnabled)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                  gymRadarEnabled ? 'bg-emerald-cta' : 'bg-hairline'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    gymRadarEnabled ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-accent" />
              <span>Privacy first: your live coordinates are never uploaded — only a 3-hour expiring status.</span>
            </div>
          </div>

          {/* Quick manual Check In / Leave Gym */}
          {currentGym && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">
                  {isAtGymNow ? 'You are live at the gym' : 'Quick Check-In'}
                </p>
                <p className="truncate text-[11px] text-ink-muted">
                  {isAtGymNow
                    ? 'Auto-clears after 3 hours or when you leave.'
                    : `Let ${crewName} know you arrived at ${currentGym.name}.`}
                </p>
              </div>
              {isAtGymNow ? (
                <button
                  type="button"
                  disabled={presenceBusy}
                  onClick={() => handlePresenceToggle(false)}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink transition active:scale-95 disabled:opacity-60 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave
                </button>
              ) : (
                <button
                  type="button"
                  disabled={presenceBusy}
                  onClick={() => handlePresenceToggle(true)}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-accent/12 px-3 py-2 text-xs font-semibold text-emerald-accent transition hover:bg-emerald-accent/20 active:scale-95 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Check in
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl border border-amber-accent/35 bg-amber-accent/10 px-3 py-2 text-xs font-medium text-amber-accent">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2.5 border-t border-hairline bg-surface px-5 py-3.5">
          {currentGym && (
            <button
              type="button"
              disabled={saving}
              onClick={handleClear}
              aria-label="Remove gym pin"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas text-rose-accent transition hover:bg-rose-accent/10 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-bold text-on-accent transition active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : currentGym ? 'Update Gym Pin' : 'Save Crew Gym Pin'}
          </button>
        </div>
      </div>
    </div>
  );
}
