import { useCallback, useEffect, useRef, useState } from 'react';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

const SOUND_VOLUME_KEY = 'ironcrew_sound_volume_v1';
const SOUND_MUTED_KEY = 'ironcrew_sound_muted_v1';

export function loadSavedSoundPrefs(): { volume?: number; muted?: boolean } {
  try {
    const rawVol = localStorage.getItem(SOUND_VOLUME_KEY);
    const rawMuted = localStorage.getItem(SOUND_MUTED_KEY);
    const parsedVol = rawVol !== null ? Number(rawVol) : NaN;
    return {
      volume:
        Number.isFinite(parsedVol) && parsedVol >= 0.15 && parsedVol <= 1
          ? Math.round(parsedVol * 100) / 100
          : undefined,
      muted: rawMuted === '1' ? true : rawMuted === '0' ? false : undefined,
    };
  } catch {
    return {};
  }
}

export function saveSoundPrefs(volume: number, muted?: boolean): void {
  try {
    const clamped = Math.max(0.15, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    localStorage.setItem(SOUND_VOLUME_KEY, String(Math.round(clamped * 100) / 100));
    if (typeof muted === 'boolean') {
      localStorage.setItem(SOUND_MUTED_KEY, muted ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
}

function playBellSequence(
  notes: { freq: number; start: number; dur: number }[],
  muted: boolean,
  volume: number = 0.85,
): void {
  if (muted) return;
  const level = Math.max(0.15, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, now);
    compressor.knee.setValueAtTime(16, now);
    compressor.ratio.setValueAtTime(6, now);
    compressor.attack.setValueAtTime(0.003, now);
    compressor.release.setValueAtTime(0.18, now);

    const master = ctx.createGain();
    master.gain.setValueAtTime(level * 0.96, now);
    compressor.connect(master);
    master.connect(ctx.destination);

    for (const n of notes) {
      const oscMain = ctx.createOscillator();
      const gainMain = ctx.createGain();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(n.freq, now + n.start);
      gainMain.gain.setValueAtTime(0.0001, now + n.start);
      gainMain.gain.exponentialRampToValueAtTime(0.72, now + n.start + 0.014);
      gainMain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      oscMain.connect(gainMain);
      gainMain.connect(compressor);
      oscMain.start(now + n.start);
      oscMain.stop(now + n.start + n.dur + 0.03);

      const oscHarm = ctx.createOscillator();
      const gainHarm = ctx.createGain();
      oscHarm.type = 'sine';
      oscHarm.frequency.setValueAtTime(n.freq * 2, now + n.start);
      gainHarm.gain.setValueAtTime(0.0001, now + n.start);
      gainHarm.gain.exponentialRampToValueAtTime(0.32, now + n.start + 0.012);
      gainHarm.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur * 0.85);
      oscHarm.connect(gainHarm);
      gainHarm.connect(compressor);
      oscHarm.start(now + n.start);
      oscHarm.stop(now + n.start + n.dur + 0.02);
    }
  } catch {
    // Audio playback blocked or unavailable
  }
}

/**
 * Plays a loud, crisp ascending chime with harmonic overtones and a limiter/compressor
 * so it cuts clearly through gym noise and matches standard mobile notification volume.
 */
export function playRestCompleteChime(muted: boolean, volume: number = 0.85): void {
  playBellSequence(
    [
      { freq: 659.25, start: 0.0, dur: 0.24 },
      { freq: 830.61, start: 0.14, dur: 0.26 },
      { freq: 987.77, start: 0.28, dur: 0.42 },
      { freq: 1318.51, start: 0.50, dur: 0.50 },
    ],
    muted,
    volume,
  );
}

/**
 * Plays an unmistakable double-pulse bell matching Android's bundled ironcrew_audit.wav.
 */
export function playAuditReminderChime(muted: boolean, volume: number = 0.85): void {
  playBellSequence(
    [
      { freq: 783.99, start: 0.0, dur: 0.28 },
      { freq: 1174.66, start: 0.14, dur: 0.40 },
      { freq: 783.99, start: 0.60, dur: 0.28 },
      { freq: 1174.66, start: 0.74, dur: 0.52 },
    ],
    muted,
    volume,
  );
}

/**
 * Plays a bright friendly chime matching Android's bundled ironcrew_meal.wav.
 */
export function playMealReminderChime(muted: boolean, volume: number = 0.85): void {
  playBellSequence(
    [
      { freq: 523.25, start: 0.0, dur: 0.28 },
      { freq: 783.99, start: 0.15, dur: 0.30 },
      { freq: 1046.5, start: 0.31, dur: 0.42 },
    ],
    muted,
    volume,
  );
}

export function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported devices
  }
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

export function useWakeLock(requested: boolean) {
  const [supported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'wakeLock' in navigator,
  );
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const release = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // ignore
      }
    }
    setActive(false);
  }, []);

  const acquire = useCallback(async () => {
    if (!supported) return;
    try {
      const nav = navigator as unknown as {
        wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        setActive(false);
        if (sentinelRef.current === sentinel) sentinelRef.current = null;
      });
    } catch {
      setActive(false);
    }
  }, [supported]);

  useEffect(() => {
    if (requested && supported) {
      acquire();
    } else {
      release();
    }
    return () => {
      release();
    };
  }, [requested, supported, acquire, release]);

  useEffect(() => {
    if (!requested || !supported) return;
    const onVis = () => {
      if (document.visibilityState === 'visible' && !sentinelRef.current) {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [requested, supported, acquire]);

  return { supported, active };
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand for older Android WebViews
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

