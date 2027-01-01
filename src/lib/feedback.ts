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

/**
 * Plays a loud, crisp three-note ascending chime with harmonic overtones and a limiter/compressor
 * so it cuts clearly through gym noise and matches standard mobile notification volume.
 */
export function playRestCompleteChime(muted: boolean, volume: number = 0.85): void {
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
    master.gain.setValueAtTime(level * 0.92, now);
    compressor.connect(master);
    master.connect(ctx.destination);

    // Three-tone bright alert (E5 -> G#5 -> B5) with subtle second-strike pulse
    const notes = [
      { freq: 659.25, start: 0.0, dur: 0.24 },
      { freq: 830.61, start: 0.14, dur: 0.26 },
      { freq: 987.77, start: 0.28, dur: 0.42 },
      { freq: 1318.51, start: 0.54, dur: 0.45 },
    ];

    for (const n of notes) {
      // Fundamental triangle wave for crisp phone-speaker punch
      const oscMain = ctx.createOscillator();
      const gainMain = ctx.createGain();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(n.freq, now + n.start);
      gainMain.gain.setValueAtTime(0.0001, now + n.start);
      gainMain.gain.exponentialRampToValueAtTime(0.68, now + n.start + 0.015);
      gainMain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      oscMain.connect(gainMain);
      gainMain.connect(compressor);
      oscMain.start(now + n.start);
      oscMain.stop(now + n.start + n.dur + 0.03);

      // Clean sine harmonic one octave up for mobile bell clarity
      const oscHarm = ctx.createOscillator();
      const gainHarm = ctx.createGain();
      oscHarm.type = 'sine';
      oscHarm.frequency.setValueAtTime(n.freq * 2, now + n.start);
      gainHarm.gain.setValueAtTime(0.0001, now + n.start);
      gainHarm.gain.exponentialRampToValueAtTime(0.28, now + n.start + 0.012);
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

