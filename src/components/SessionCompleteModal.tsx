import React from 'react';
import { Award, CheckCircle2, X } from 'lucide-react';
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
}

export const SessionCompleteModal: React.FC<Props> = ({
  summary,
  unit,
  onClose,
  onGoToCrew,
}) => {
  if (!summary) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#00E5A0]/15 text-[#00E5A0]">
            {summary.prCount > 0 ? <Award className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session summary"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 text-2xl font-bold tracking-tight text-[#F4F4F6]">Session closed</h2>
        <p className="mt-1 text-sm text-[#8E8EA0]">
          {summary.title}
          {summary.backfilled ? ' · Logged as backfill' : ''}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-[#232332] py-4">
          <div>
            <p className="text-xs text-[#8E8EA0]">Working volume</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#F4F4F6]">
              {formatShortVolume(summary.totalVolume, unit)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8EA0]">Duration</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#F4F4F6]">
              {formatTimer(summary.durationSec)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8EA0]">Personal records</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00E5A0]">
              {summary.prCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8EA0]">6-day streak</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00E5A0]">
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
            className="min-h-[46px] w-full rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] cursor-pointer"
          >
            View crew &amp; daily poster
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl border border-[#232332] text-sm font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
