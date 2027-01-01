import React, { useMemo, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { BugReportRecord, BugReportStatus } from '../types';
import {
  BUG_CATEGORY_OPTIONS,
  BUG_STATUS_META,
  buildGitHubIssueUrl,
  deleteBugReport,
  updateBugReportStatus,
} from '../lib/bugReportService';
import { triggerHaptic } from '../lib/feedback';
import { openExternalUrl } from '../lib/nativeBridge';

interface Props {
  reports: BugReportRecord[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onUpdated: (next: BugReportRecord[]) => void;
  onNotify?: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

function formatAge(ms: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export const AdminBugInbox: React.FC<Props> = ({
  reports,
  loading,
  onRefresh,
  onUpdated,
  onNotify,
}) => {
  const [filter, setFilter] = useState<'active' | 'resolved'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const openCount = useMemo(
    () => reports.filter((r) => r.status === 'open' || r.status === 'in_progress').length,
    [reports],
  );

  const visible = useMemo(
    () =>
      reports.filter((r) =>
        filter === 'active'
          ? r.status === 'open' || r.status === 'in_progress'
          : r.status === 'fixed' || r.status === 'dismissed',
      ),
    [filter, reports],
  );

  const handleSetStatus = async (report: BugReportRecord, nextStatus: BugReportStatus) => {
    setBusyId(report.id);
    const note = noteDrafts[report.id] ?? report.adminNote;
    try {
      await updateBugReportStatus(report.id, nextStatus, note);
      triggerHaptic(10);
      onUpdated(
        reports.map((r) =>
          r.id === report.id
            ? {
                ...r,
                status: nextStatus,
                adminNote: typeof note === 'string' && note.trim() ? note.trim() : r.adminNote,
                updatedAtMs: Date.now(),
              }
            : r,
        ),
      );
      onNotify?.(`Marked as ${BUG_STATUS_META[nextStatus].label}`, 'success');
    } catch {
      onNotify?.('Could not update report status', 'warn');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reportId: string) => {
    setBusyId(reportId);
    try {
      await deleteBugReport(reportId);
      triggerHaptic(12);
      onUpdated(reports.filter((r) => r.id !== reportId));
      onNotify?.('Bug report deleted', 'info');
    } catch {
      onNotify?.('Could not delete report', 'warn');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-accent/35 bg-canvas p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-accent/12 text-emerald-accent">
            <Bug className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-ink truncate">Admin Bug Inbox</p>
              {openCount > 0 && (
                <span className="font-mono text-[10px] font-bold text-rose-500 border border-rose-500/40 bg-rose-500/10 rounded-full px-1.5 py-0.5 tabular-nums">
                  {openCount} open
                </span>
              )}
            </div>
            <p className="text-[11px] text-ink-muted">Visible only to you (verified admin)</p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => onRefresh()}
          aria-label="Refresh bug inbox"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-[11px] font-medium text-ink-soft hover:text-ink disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
      </div>

      {/* Filter Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-surface p-1">
        {(
          [
            { id: 'active', label: `Active (${openCount})` },
            { id: 'resolved', label: `Resolved (${reports.length - openCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[32px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-surface-raised text-emerald-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-hairline bg-surface px-4 py-5 text-center space-y-1">
          <CheckCircle2 className="mx-auto h-5 w-5 text-emerald-accent/80" />
          <p className="text-xs font-medium text-ink">
            {loading ? 'Checking inbox...' : filter === 'active' ? 'All clear — zero open bugs!' : 'No resolved reports yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-0.5">
          {visible.map((r) => {
            const catLabel = BUG_CATEGORY_OPTIONS.find((c) => c.id === r.category)?.label ?? r.category;
            const meta = BUG_STATUS_META[r.status];
            const isBusy = busyId === r.id;
            return (
              <div
                key={r.id}
                className="rounded-xl border border-hairline bg-surface p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink leading-snug break-words">{r.title}</p>
                    <p className="text-[10px] font-mono text-ink-muted mt-0.5">
                      {r.authorName} · {formatAge(r.createdAtMs)} · {catLabel} · {r.severity}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.tone}`}
                  >
                    {meta.label}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-ink-soft break-words">{r.description}</p>
                {r.steps && (
                  <p className="rounded-lg bg-canvas px-2.5 py-1.5 text-[11px] leading-snug text-ink-muted break-words">
                    Steps: {r.steps}
                  </p>
                )}

                <p className="font-mono text-[10px] text-ink-subtle">
                  v{r.appVersion} · {r.platform} · {r.theme} · {r.screenTab} tab
                </p>

                <input
                  type="text"
                  maxLength={400}
                  value={noteDrafts[r.id] ?? r.adminNote ?? ''}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                  }
                  placeholder="Optional note (e.g. Fixed in v1.4.4)"
                  className="w-full rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-[11px] text-ink placeholder:text-ink-subtle focus:border-emerald-accent/60 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {r.status !== 'in_progress' && r.status !== 'fixed' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSetStatus(r, 'in_progress')}
                      className="rounded-lg border border-amber-accent/40 bg-amber-accent/10 px-2.5 py-1 text-[11px] font-medium text-amber-accent hover:bg-amber-accent/15 disabled:opacity-50 cursor-pointer"
                    >
                      Working on it
                    </button>
                  )}
                  {r.status !== 'fixed' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSetStatus(r, 'fixed')}
                      className="rounded-lg border border-emerald-accent/40 bg-emerald-accent/10 px-2.5 py-1 text-[11px] font-medium text-emerald-accent hover:bg-emerald-accent/20 disabled:opacity-50 cursor-pointer"
                    >
                      Mark Fixed
                    </button>
                  )}
                  {r.status !== 'dismissed' && r.status !== 'fixed' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSetStatus(r, 'dismissed')}
                      className="rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink disabled:opacity-50 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      openExternalUrl(
                        buildGitHubIssueUrl({
                          category: r.category,
                          severity: r.severity,
                          title: r.title,
                          description: r.description,
                          steps: r.steps,
                          appVersion: r.appVersion,
                          platform: r.platform,
                          theme: r.theme,
                          screenTab: r.screenTab,
                          authorName: r.authorName,
                          reportId: r.id,
                        }),
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-soft hover:text-ink cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>GitHub</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(r.id)}
                    aria-label="Delete report"
                    className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-canvas text-ink-muted hover:border-rose-500/40 hover:text-rose-500 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
