import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, Loader2, Share2, X } from 'lucide-react';
import type { DailyLogRecord, WorkoutRecord } from '../types';
import { formatShortVolume, getPosterSessionSummary, getTtlDaysRemaining } from '../lib/analytics';
import {
  downloadOrSharePoster,
  renderSummaryPosterBlob,
  savePosterToDevice,
} from '../lib/poster';
import { triggerHaptic } from '../lib/feedback';
import posterTextureImg from '../assets/images/ironcrew_poster_texture_1798554706057.jpg';

interface Props {
  log: DailyLogRecord | null;
  workouts?: WorkoutRecord[];
  crewName: string;
  unit: 'kg' | 'lb';
  tierLabel?: string;
  onClose: () => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

export const PosterPreviewModal: React.FC<Props> = ({
  log,
  workouts = [],
  crewName,
  unit,
  tierLabel,
  onClose,
  onNotify,
}) => {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sessionMeta = useMemo(
    () => (log ? getPosterSessionSummary(log, workouts) : null),
    [log, workouts],
  );

  useEffect(() => {
    if (!log) {
      setBlob(null);
      setPreviewUrl(null);
      setSavedPath(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let localUrl: string | null = null;
    setRendering(true);
    setSavedPath(null);
    setError(null);

    renderSummaryPosterBlob(log, crewName, unit, posterTextureImg, tierLabel, sessionMeta ?? undefined)
      .then((rendered) => {
        if (cancelled) return;
        localUrl = URL.createObjectURL(rendered);
        setBlob(rendered);
        setPreviewUrl(localUrl);
      })
      .catch(() => {
        if (!cancelled) setError('Could not render poster image.');
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [log, crewName, unit, tierLabel, sessionMeta]);

  if (!log) return null;

  const ttlDays = getTtlDaysRemaining(log.expiresAtMs);

  const handleSave = async () => {
    if (!blob) return;
    setSaving(true);
    try {
      const res = await savePosterToDevice(blob, log.dateKey);
      triggerHaptic(16);
      setSavedPath(res.location);
      onNotify(
        res.mode === 'saved' ? `Saved to ${res.location}` : 'Poster PNG downloaded',
        'success',
      );
    } catch {
      onNotify('Could not save poster to device storage', 'warn');
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    if (!blob) return;
    setSharing(true);
    try {
      const outcome = await downloadOrSharePoster(blob, log.dateKey);
      triggerHaptic(16);
      onNotify(outcome === 'shared' ? 'Summary poster shared' : 'Poster saved locally', 'success');
    } catch {
      onNotify('Could not share summary poster', 'warn');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Daily summary poster preview"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F121D]/45 dark:bg-black/85 p-3 sm:p-6 backdrop-blur-md"
    >
      <div className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-hairline bg-surface obsidian-card animate-sheet-in">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-ink truncate">
              {log.authorName} · {log.dateKey}
            </h2>
            {sessionMeta?.combinedLabel && (
              <p className="text-xs font-medium text-emerald-accent truncate">
                {sessionMeta.combinedLabel}
              </p>
            )}
            <p className="text-[11px] font-mono tabular-nums text-ink-muted">
              {formatShortVolume(log.totalVolume, unit)} working volume · {log.streakDay}d streak · TTL {ttlDays}d
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poster preview"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Rendered Poster PNG */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="relative mx-auto aspect-[3/4] w-full max-w-[330px] overflow-hidden rounded-2xl border border-hairline bg-canvas">
            {rendering && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-ink-muted">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-accent" />
                <span>Rendering poster...</span>
              </div>
            )}
            {error && !rendering && (
              <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-amber-accent">
                {error}
              </div>
            )}
            {previewUrl && !rendering && (
              <img
                src={previewUrl}
                alt={`IronCrew summary poster for ${log.dateKey}`}
                className="h-full w-full object-contain"
              />
            )}
          </div>

          {savedPath && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-accent/40 bg-emerald-accent/10 px-3.5 py-2.5 text-xs text-emerald-accent">
              <Check className="h-4 w-4 shrink-0" />
              <span className="break-all">Saved to {savedPath}</span>
            </div>
          )}
        </div>

        {/* Native Actions Footer */}
        <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-hairline bg-canvas/95 px-5 py-4 pb-safe sm:pb-4">
          <button
            type="button"
            disabled={!blob || saving}
            onClick={handleSave}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-raised disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-4 w-4 text-emerald-accent" />
            <span>{saving ? 'Saving...' : 'Save PNG'}</span>
          </button>
          <button
            type="button"
            disabled={!blob || sharing}
            onClick={handleShare}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-45 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            <span>{sharing ? 'Sharing...' : 'Share'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
