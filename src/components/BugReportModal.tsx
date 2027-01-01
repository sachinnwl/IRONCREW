import React, { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Copy,
  ExternalLink,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { BugReportCategory, BugReportSeverity } from '../types';
import {
  BUG_CATEGORY_OPTIONS,
  BUG_SEVERITY_OPTIONS,
  buildBugSummaryText,
  buildGitHubIssueUrl,
  detectBugPlatform,
  submitBugReportToCloud,
} from '../lib/bugReportService';
import { copyTextSafe, triggerHaptic } from '../lib/feedback';
import { APP_VERSION, openExternalUrl } from '../lib/nativeBridge';

interface Props {
  open: boolean;
  onClose: () => void;
  userSignedIn: boolean;
  userUid?: string | null;
  authorName: string;
  emailVerified?: boolean;
  theme: 'dark' | 'light';
  activeTab: string;
  onSignIn: () => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

export const BugReportModal: React.FC<Props> = ({
  open,
  onClose,
  userSignedIn,
  userUid,
  authorName,
  emailVerified,
  theme,
  activeTab,
  onSignIn,
  onNotify,
}) => {
  const [category, setCategory] = useState<BugReportCategory>('ui');
  const [severity, setSeverity] = useState<BugReportSeverity>('annoying');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const platform = detectBugPlatform();

  useEffect(() => {
    if (open) {
      setError(null);
      setSubmittedId(null);
      setCopied(false);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const canSendToCloud = Boolean(userSignedIn && userUid && emailVerified !== false);
  const titleValid = title.trim().length >= 3 && title.trim().length <= 80;
  const descValid = description.trim().length >= 10 && description.trim().length <= 1000;
  const formReady = titleValid && descValid;

  const draft = {
    category,
    severity,
    title: title.trim() || 'Bug report',
    description: description.trim() || 'Describe what happened here.',
    steps: steps.trim() || undefined,
    appVersion: APP_VERSION,
    platform,
    theme,
    screenTab: activeTab,
    authorName,
    reportId: submittedId ?? undefined,
  };

  const handleResetAndClose = () => {
    if (submittedId) {
      setTitle('');
      setDescription('');
      setSteps('');
      setSubmittedId(null);
    }
    onClose();
  };

  const handleOpenGitHub = async () => {
    triggerHaptic(12);
    const url = buildGitHubIssueUrl(draft);
    await openExternalUrl(url);
    onNotify('Opening pre-filled GitHub issue', 'info');
  };

  const handleCopySummary = async () => {
    triggerHaptic(10);
    const ok = await copyTextSafe(buildBugSummaryText(draft));
    if (ok) {
      setCopied(true);
      onNotify('Bug summary copied', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify('Could not copy summary', 'warn');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!titleValid) {
      setError('Please enter a short title (at least 3 characters).');
      return;
    }
    if (!descValid) {
      setError('Please describe the bug in at least 10 characters.');
      return;
    }
    if (!canSendToCloud || !userUid) {
      await handleOpenGitHub();
      return;
    }

    setSubmitting(true);
    try {
      const id = await submitBugReportToCloud({
        uid: userUid,
        authorName,
        category,
        severity,
        title,
        description,
        steps,
        appVersion: APP_VERSION,
        platform,
        theme,
        screenTab: activeTab,
      });
      triggerHaptic(18);
      setSubmittedId(id);
      onNotify('Bug report sent to Sachin', 'success');
    } catch {
      setError('Could not save to cloud inbox right now. Use the GitHub button below so nothing is lost.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report a bug"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={handleResetAndClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-hairline bg-surface shadow-2xl animate-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-hairline bg-surface/95 backdrop-blur-md px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-emerald-accent">
              <Bug className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">Report a Bug</h2>
              <p className="text-[11px] text-ink-muted">Goes straight to Sachin · Free forever</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close bug report"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 pb-safe">
          {submittedId ? (
            <div className="space-y-5 py-2 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-accent/40 bg-emerald-accent/12 text-emerald-accent">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold tracking-tight text-ink">Got it — thanks!</h3>
                <p className="text-sm leading-relaxed text-ink-soft">
                  Your report is logged in Sachin&apos;s private Bug Inbox. Want him to get an instant email ping too?
                </p>
                <p className="font-mono text-[11px] text-ink-muted">Ref: {submittedId}</p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleOpenGitHub}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Also notify Sachin on GitHub</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-emerald-accent" />
                    <span>{copied ? 'Copied!' : 'Copy summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink-soft hover:text-ink cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Category */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-ink-soft">Area</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {BUG_CATEGORY_OPTIONS.map((opt) => {
                    const active = category === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setCategory(opt.id);
                        }}
                        className={`min-h-[38px] rounded-xl border px-2 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-accent/60 bg-emerald-accent/12 text-emerald-accent'
                            : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Severity */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-ink-soft">How bad is it?</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {BUG_SEVERITY_OPTIONS.map((opt) => {
                    const active = severity === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setSeverity(opt.id);
                        }}
                        className={`rounded-xl border px-2 py-2 text-center transition-colors cursor-pointer ${
                          active
                            ? opt.id === 'blocking'
                              ? 'border-rose-500/50 bg-rose-500/10 text-rose-500'
                              : opt.id === 'annoying'
                                ? 'border-amber-accent/50 bg-amber-accent/10 text-amber-accent'
                                : 'border-emerald-accent/50 bg-emerald-accent/10 text-emerald-accent'
                            : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[10px] opacity-80">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="bug-title" className="text-xs font-medium text-ink-soft">
                    Short title
                  </label>
                  <span className="font-mono text-[10px] text-ink-muted">{title.length}/80</span>
                </div>
                <input
                  id="bug-title"
                  type="text"
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Rest chime muted after screen lock"
                  className="w-full min-h-[44px] rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-emerald-accent/60 focus:outline-none"
                />
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="bug-desc" className="text-xs font-medium text-ink-soft">
                    What happened?
                  </label>
                  <span className="font-mono text-[10px] text-ink-muted">
                    {description.length}/1000
                  </span>
                </div>
                <textarea
                  id="bug-desc"
                  rows={3}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell me what you tapped and what went wrong..."
                  className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-emerald-accent/60 focus:outline-none resize-none"
                />
              </div>

              {/* Steps (optional) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="bug-steps" className="text-xs font-medium text-ink-soft">
                    Steps to repeat <span className="text-ink-muted">(optional)</span>
                  </label>
                  <span className="font-mono text-[10px] text-ink-muted">{steps.length}/600</span>
                </div>
                <textarea
                  id="bug-steps"
                  rows={2}
                  maxLength={600}
                  value={steps}
                  onChange={(e) => setSteps(e.target.value)}
                  placeholder="1. Open Fuel tab  2. Tap ..."
                  className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-emerald-accent/60 focus:outline-none resize-none"
                />
              </div>

              {/* Read-only Safe Diagnostics */}
              <div className="flex items-start gap-2.5 rounded-xl border border-hairline bg-canvas/80 px-3 py-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-mono text-[11px] text-ink-soft">
                    v{APP_VERSION} · {platform} · {theme} · {activeTab} tab
                  </p>
                  <p className="text-[11px] leading-snug text-ink-muted">
                    Only this technical tag is attached. Body stats, meals, photos, and emails stay private.
                  </p>
                </div>
              </div>

              {!canSendToCloud && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-accent/35 bg-amber-accent/10 px-3 py-2.5 text-xs text-ink-soft">
                  <span>Sign in to send directly to the Bug Inbox, or open straight on GitHub.</span>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="shrink-0 font-semibold text-emerald-accent hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </div>
              )}

              {error && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                  {error}
                </p>
              )}

              {/* Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-60 cursor-pointer"
                >
                  {canSendToCloud ? <Send className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
                  <span>
                    {submitting
                      ? 'Sending report...'
                      : canSendToCloud
                        ? 'Send Bug Report'
                        : 'Open Pre-filled GitHub Issue'}
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!formReady}
                    onClick={handleOpenGitHub}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised disabled:opacity-45 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-emerald-accent" />
                    <span>GitHub Issue</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-surface-raised cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-emerald-accent" />
                    <span>{copied ? 'Copied!' : 'Copy details'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
