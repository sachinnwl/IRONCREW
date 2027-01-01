import React from 'react';
import { Award, CheckCircle2, Ruler, ScanBarcode, X } from 'lucide-react';
import { formatShortVolume, formatTimer } from '../lib/analytics';

interface SummaryData {
  title: string;
  totalVolume: number;
  workingSetsCount: number;
  prCount: number;
  durationSec: number;
  streakDays: number;
  backfilled: boolean;
}

interface Props {
  summary: SummaryData | null;
  unit: 'kg' | 'lb';
  onClose: () => void;
  onGoToCrew: () => void;
  onScanFuel?: () => void;
  onLogMeasurements?: () => void;
}

export const SessionCompleteModal: React.FC<Props> = ({
  summary,
  unit,
  onClose,
  onGoToCrew,
  onScanFuel,
  onLogMeasurements,
}) => {
  if (!summary) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-accent/15 text-emerald-accent">
            {summary.prCount > 0 ? <Award className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session summary"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 text-2xl font-bold tracking-tight text-ink">Session closed</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {summary.title}
          {summary.backfilled ? ' · Logged as backfill' : ''}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-hairline py-4">
          <div>
            <p className="text-xs text-ink-muted">Working volume</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">
              {formatShortVolume(summary.totalVolume, unit)}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">Duration</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">
              {formatTimer(summary.durationSec)}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">Personal records</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-accent">
              {summary.prCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">6-day streak</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-accent">
              {summary.streakDays}d
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToCrew();
            }}
            className="min-h-[46px] w-full rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
          >
            View crew &amp; daily poster
          </button>
          {(onScanFuel || onLogMeasurements) && (
            <div className="grid grid-cols-2 gap-2">
              {onScanFuel && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onScanFuel();
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent cursor-pointer"
                >
                  <ScanBarcode className="h-3.5 w-3.5 text-emerald-accent" />
                  <span>Scan Fuel</span>
                </button>
              )}
              {onLogMeasurements && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogMeasurements();
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:border-emerald-accent/50 hover:text-emerald-accent cursor-pointer"
                >
                  <Ruler className="h-3.5 w-3.5 text-emerald-accent" />
                  <span>Log Tape</span>
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl border border-hairline text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
