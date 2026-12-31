import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Loader2,
  LogIn,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { SignInErrorKind } from '../lib/nativeAuth';

interface Props {
  open: boolean;
  signingIn: boolean;
  errorMessage: string | null;
  errorKind: SignInErrorKind | null;
  onConfirmSignIn: () => Promise<void> | void;
  onClose: () => void;
  onNotify?: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

export const AuthSheetModal: React.FC<Props> = ({
  open,
  signingIn,
  errorMessage,
  errorKind,
  onConfirmSignIn,
  onClose,
  onNotify,
}) => {
  const [copiedPkg, setCopiedPkg] = useState(false);

  if (!open) return null;

  const handleCopyPkg = async () => {
    const text = 'app.ironcrew.tracker';
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedPkg(true);
      onNotify?.('Copied package name app.ironcrew.tracker', 'success');
      window.setTimeout(() => setCopiedPkg(false), 1800);
    } else {
      onNotify?.('Could not copy', 'warn');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#00E5A0]">Crew cloud sync</p>
            <h2 id="auth-modal-title" className="text-xl font-bold tracking-tight text-[#F4F4F6]">
              Sign in with Google
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in sheet"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="mt-4 space-y-2.5 text-xs text-[#C8C8D4]">
          <li className="flex items-center gap-2.5">
            <Users className="h-4 w-4 shrink-0 text-[#00E5A0]" />
            <span>Join your 5-member crew leaderboard, rivalries &amp; hype alerts</span>
          </li>
          <li className="flex items-center gap-2.5">
            <Cloud className="h-4 w-4 shrink-0 text-[#00E5A0]" />
            <span>Sync completed workouts, routines &amp; daily summary posters</span>
          </li>
          <li className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#00E5A0]" />
            <span>Food logs, body weight, BMI &amp; transformation photos stay private on your phone</span>
          </li>
        </ul>

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 text-xs leading-relaxed text-[#F59E0B] space-y-2">
            <div className="flex items-start gap-2">
              {errorKind === 'offline' && <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{errorMessage}</span>
            </div>
            {errorKind === 'sha1-setup' && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0A0A0F]/60 px-2.5 py-2 text-[11px] text-[#F4F4F6]">
                <span className="font-mono truncate">app.ironcrew.tracker</span>
                <button
                  type="button"
                  onClick={handleCopyPkg}
                  className="inline-flex items-center gap-1 text-[#00E5A0] hover:underline shrink-0 cursor-pointer"
                >
                  {copiedPkg ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedPkg ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={signingIn}
            onClick={onConfirmSignIn}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] px-4 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.98] disabled:opacity-70 transition-all cursor-pointer"
          >
            {signingIn ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Waiting for Google...</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                <span>{errorMessage ? 'Retry Google sign-in' : 'Continue with Google'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] w-full rounded-xl text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
          >
            Continue offline for now
          </button>

          <p className="pt-1 text-center text-[10px] font-mono tracking-wide text-[#52526B]">
            IronCrew · Made by Sachin Nawale
          </p>
        </div>
      </div>
    </div>
  );
};
