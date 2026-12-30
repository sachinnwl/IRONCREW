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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#00E5A0]/15 text-[#00E5A0]">
            <Users className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss invite"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 text-xl font-bold text-[#F4F4F6]">You’re invited to a crew</h2>
        <p className="mt-1 text-sm text-[#8E8EA0]">
          Join your 5-member squad to sync PRs, leaderboards, routines, and hype reactions.
        </p>

        <div className="mt-4 rounded-xl border border-[#232332] bg-[#0A0A0F] px-4 py-3 text-center">
          <span className="text-xs text-[#8E8EA0]">Invite code</span>
          <p className="mt-0.5 font-mono text-2xl font-bold tracking-widest text-[#00E5A0]">
            {inviteCode}
          </p>
        </div>

        {error && (
          <p className="mt-3 text-xs text-[#F59E0B]">{error}</p>
        )}

        <div className="mt-5 space-y-2">
          {!userSignedIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in with Google to join</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={joining}
              onClick={onConfirmJoin}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>{joining ? 'Joining crew...' : 'Join crew now'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[42px] w-full rounded-xl text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
};
