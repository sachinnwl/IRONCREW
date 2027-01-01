import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  FREE_VOICEOVER_SCRIPT,
  loadPromoAssets,
  PROMO_DURATION_SEC,
  PROMO_HEIGHT,
  PROMO_SCENES,
  PROMO_WIDTH,
  PromoBeatEngine,
  renderPromoFrame,
  type PromoAssetMap,
} from '../lib/promoEngine';
import { copyTextSafe, triggerHaptic } from '../lib/feedback';

interface Props {
  open: boolean;
  onClose: () => void;
  inviteCode?: string;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

export const PromoReelModal: React.FC<Props> = ({
  open,
  onClose,
  inviteCode,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<PromoAssetMap>({});
  const beatRef = useRef<PromoBeatEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef(0);
  const timeSecRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const [assetsReady, setAssetsReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showInvite, setShowInvite] = useState(Boolean(inviteCode));
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [scriptCopied, setScriptCopied] = useState(false);

  const drawAt = useCallback(
    (sec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderPromoFrame(ctx, sec, assetsRef.current, {
        showInviteCode: showInvite,
        inviteCode,
      });
    },
    [inviteCode, showInvite],
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    beatRef.current?.stopScheduler();
  }, []);

  const stopRecorder = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    setExporting(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopLoop();
      stopRecorder();
      beatRef.current?.dispose();
      beatRef.current = null;
      setPlaying(false);
      return;
    }

    let cancelled = false;
    setShowInvite(Boolean(inviteCode));
    timeSecRef.current = 0;
    setCurrentSec(0);
    beatRef.current = new PromoBeatEngine();
    loadPromoAssets().then((loaded) => {
      if (cancelled) return;
      assetsRef.current = loaded;
      setAssetsReady(true);
      drawAt(0);
    });

    return () => {
      cancelled = true;
      stopLoop();
      stopRecorder();
      beatRef.current?.dispose();
      beatRef.current = null;
    };
  }, [open, inviteCode, drawAt, stopLoop, stopRecorder]);

  useEffect(() => {
    if (open && assetsReady) {
      drawAt(timeSecRef.current);
    }
  }, [open, assetsReady, showInvite, drawAt]);

  useEffect(() => {
    beatRef.current?.setMuted(muted);
  }, [muted]);

  const startPlayback = useCallback(
    (fromSec: number, onFinish?: () => void) => {
      stopLoop();
      timeSecRef.current = fromSec;
      setCurrentSec(fromSec);
      playStartWallRef.current = performance.now() - fromSec * 1000;
      setPlaying(true);
      beatRef.current?.setMuted(muted);
      beatRef.current?.start(fromSec);

      const tick = () => {
        const elapsed = (performance.now() - playStartWallRef.current) / 1000;
        if (elapsed >= PROMO_DURATION_SEC) {
          timeSecRef.current = PROMO_DURATION_SEC;
          setCurrentSec(PROMO_DURATION_SEC);
          drawAt(PROMO_DURATION_SEC);
          stopLoop();
          setPlaying(false);
          onFinish?.();
          return;
        }
        timeSecRef.current = elapsed;
        setCurrentSec(elapsed);
        drawAt(elapsed);
        if (onFinish) {
          setExportPct(Math.min(99, Math.round((elapsed / PROMO_DURATION_SEC) * 100)));
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [drawAt, muted, stopLoop],
  );

  if (!open) return null;

  const activeScene =
    PROMO_SCENES.find((s) => currentSec >= s.startSec && currentSec < s.endSec) ??
    PROMO_SCENES[PROMO_SCENES.length - 1];

  const handleTogglePlay = () => {
    triggerHaptic(8);
    if (exporting) return;
    if (playing) {
      stopLoop();
      setPlaying(false);
    } else {
      const startFrom = timeSecRef.current >= PROMO_DURATION_SEC - 0.15 ? 0 : timeSecRef.current;
      startPlayback(startFrom);
    }
  };

  const handleJumpScene = (startSec: number) => {
    triggerHaptic(6);
    if (exporting) return;
    if (playing) {
      startPlayback(startSec);
    } else {
      timeSecRef.current = startSec;
      setCurrentSec(startSec);
      drawAt(startSec);
    }
  };

  const handleCopyScript = async () => {
    triggerHaptic(10);
    const ok = await copyTextSafe(FREE_VOICEOVER_SCRIPT);
    if (ok) {
      setScriptCopied(true);
      onNotify('Voiceover script copied for CapCut', 'success');
      window.setTimeout(() => setScriptCopied(false), 1800);
    } else {
      onNotify('Could not copy script', 'warn');
    }
  };

  const handleExportVideo = () => {
    const canvas = canvasRef.current;
    if (!canvas || exporting) return;

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      onNotify('Open IronCrew in Chrome to export the 9:16 video file.', 'warn');
      return;
    }

    triggerHaptic(14);
    setMuted(false);
    setExporting(true);
    setExportPct(0);

    try {
      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      const audioStream = beatRef.current?.getMediaStream();
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combined = new MediaStream(tracks);

      const candidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      const recorder = mimeType
        ? new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 3_500_000 })
        : new MediaRecorder(combined);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || mimeType || 'video/webm';
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `IronCrew-2027-Promo.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setExporting(false);
        setExportPct(100);
        onNotify(`Saved IronCrew-2027-Promo.${ext}`, 'success');
      };

      recorderRef.current = recorder;
      recorder.start(250);

      startPlayback(0, () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
        recorderRef.current = null;
      });
    } catch {
      setExporting(false);
      onNotify('Video export not supported in this WebView — try opening in Chrome.', 'warn');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="IronCrew 9:16 Promo Reel Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[94vh] overflow-y-auto rounded-3xl border border-hairline bg-surface shadow-2xl animate-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas text-emerald-accent">
              <Film className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-ink truncate">
                2027 Promo Reel (9:16)
              </h2>
              <p className="text-[11px] font-mono text-ink-muted">
                100% Free · On-device beat &amp; export
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close promo studio"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* 9:16 Canvas Preview */}
          <div className="relative mx-auto w-full max-w-[270px] aspect-[9/16] overflow-hidden rounded-2xl border border-hairline bg-black shadow-lg">
            <canvas
              ref={canvasRef}
              width={PROMO_WIDTH}
              height={PROMO_HEIGHT}
              className="h-full w-full block"
              onClick={handleTogglePlay}
            />
            {!assetsReady && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/75 text-xs font-mono text-ink-muted">
                Loading cinema assets...
              </div>
            )}
            {assetsReady && !playing && !exporting && (
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label="Play promo reel"
                className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition-colors cursor-pointer"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-accent/70 bg-black/70 text-emerald-accent shadow-lg">
                  <Play className="h-6 w-6 translate-x-0.5" />
                </span>
              </button>
            )}
            {exporting && (
              <div className="absolute inset-x-3 bottom-3 rounded-xl border border-emerald-accent/50 bg-black/85 px-3 py-2 text-center space-y-1">
                <p className="font-mono text-[11px] font-semibold text-emerald-accent">
                  Rendering 9:16 reel · {exportPct}%
                </p>
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-emerald-cta transition-all duration-150"
                    style={{ width: `${exportPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Playback Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={exporting}
                onClick={handleTogglePlay}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-50 cursor-pointer"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleJumpScene(0)}
                aria-label="Restart reel"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute beat' : 'Mute beat'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-ink cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-accent" />}
              </button>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {currentSec.toFixed(1)}s / {PROMO_DURATION_SEC}s
            </span>
          </div>

          {/* Scene Jump Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {PROMO_SCENES.map((s) => {
              const active = activeScene.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={exporting}
                  onClick={() => handleJumpScene(s.startSec)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                      : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {s.num} {s.label}
                </button>
              );
            })}
          </div>

          {/* Invite code toggle */}
          {inviteCode && (
            <label className="flex items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink-soft cursor-pointer">
              <span>Show crew invite code ({inviteCode}) in finale</span>
              <input
                type="checkbox"
                checked={showInvite}
                onChange={(e) => setShowInvite(e.target.checked)}
                className="h-4 w-4 accent-[#00E5A0]"
              />
            </label>
          )}

          {/* Export & Free Voiceover Script */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={!assetsReady || exporting}
              onClick={handleExportVideo}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? `Recording reel... ${exportPct}%` : 'Export 9:16 Video (Free)'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 text-emerald-accent" />
              <span>{scriptCopied ? 'Script copied!' : 'Copy voiceover script for CapCut (Free)'}</span>
            </button>
          </div>
          <p className="text-center text-[10px] leading-snug text-ink-muted">
            Tip: Export saves a 9:16 video with the built-in 124 BPM beat. Drop it into CapCut (free) with the copied script if you want an extra narrator voice!
          </p>
        </div>
      </div>
    </div>
  );
};
