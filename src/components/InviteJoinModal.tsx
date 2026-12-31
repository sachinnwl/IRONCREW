import React from 'react';
import { LogIn, UserPlus, Users, X } from 'lucide-react';

interface Props {
  inviteCode: string | null;
  userSignedIn: boolean;
  joining: boolean;
  error: string | null;
  onDismiss: () => void;
  onSignIn: () => void;
  onConfirmJoin: () => void;
}

export const InviteJoinModal: React.FC<Props> = ({
  inviteCode,
  userSignedIn,
  joining,
  error,
  onDismiss,
  onSignIn,
  onConfirmJoin,
}) => {
  if (!inviteCode) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-accent/15 text-emerald-accent">
            <Users className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss invite"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 text-xl font-bold text-ink">You’re invited to a crew</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Join your 5-member squad to sync PRs, leaderboards, routines, and hype reactions.
        </p>

        <div className="mt-4 rounded-xl border border-hairline bg-canvas px-4 py-3 text-center">
          <span className="text-xs text-ink-muted">Invite code</span>
          <p className="mt-0.5 font-mono text-2xl font-bold tracking-widest text-emerald-accent">
            {inviteCode}
          </p>
        </div>

        {error && (
          <p className="mt-3 text-xs text-amber-accent">{error}</p>
        )}

        <div className="mt-5 space-y-2">
          {!userSignedIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in with Google to join</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={joining}
              onClick={onConfirmJoin}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>{joining ? 'Joining crew...' : 'Join crew now'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[42px] w-full rounded-xl text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
};
