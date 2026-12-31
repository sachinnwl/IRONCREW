import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  isNativeAndroid,
  openExternalUrl,
  type RemoteVersionInfo,
} from '../lib/nativeBridge';

interface Props {
  update: RemoteVersionInfo | null;
  open: boolean;
  onClose: () => void;
  onNotify?: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

function formatBytes(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export const UpdateModal: React.FC<Props> = ({ update, open, onClose, onNotify }) => {
  const [launching, setLaunching] = useState(false);
  const [copied, setCopied] = useState(false);
  const [startedDownload, setStartedDownload] = useState(false);

  if (!open || !update) return null;

  const sizeLabel = formatBytes(update.assetSizeBytes);
  const releasesPage = update.releasesPageUrl || update.releaseUrl;
  const isDirectApk = /\.apk(\?|$)/i.test(update.releaseUrl);
  const native = isNativeAndroid();

  const handleOpen = async (url: string, label: string) => {
    setLaunching(true);
    try {
      const ok = await openExternalUrl(url);
      if (ok) {
        setStartedDownload(true);
        onNotify?.(
          native
            ? 'Opening download in browser — tap the downloaded APK to install'
            : `Opened ${label}`,
          'success',
        );
      } else {
        onNotify?.('Could not open browser — copy the link below instead', 'warn');
      }
    } finally {
      setLaunching(false);
    }
  };

  const handleCopy = async () => {
    const text = update.releaseUrl;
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
      setCopied(true);
      onNotify?.('Direct APK link copied', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify?.('Could not copy link', 'warn');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#00E5A0]/30 bg-[#14141C] obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#232332] sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium text-[#00E5A0]">Update available</p>
            <h2
              id="update-modal-title"
              className="flex items-center gap-2 text-xl font-bold tracking-tight text-[#F4F4F6]"
            >
              <span className="font-mono text-[#8E8EA0]">v{APP_VERSION}</span>
              <ArrowRight className="h-4 w-4 text-[#00E5A0] shrink-0" />
              <span className="font-mono text-[#00E5A0]">v{update.version}</span>
            </h2>
            {(update.assetName || sizeLabel) && (
              <p className="text-xs font-mono text-[#8E8EA0] truncate">
                {[update.assetName, sizeLabel].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close update dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <p className="text-sm leading-relaxed text-[#C8C8D4]">{update.notes}</p>

          {update.highlights && update.highlights.length > 0 && (
            <ul className="space-y-2 border-t border-[#232332] pt-4 text-xs leading-relaxed text-[#C8C8D4]">
              {update.highlights.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#00E5A0]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl border border-[#232332] bg-[#0A0A0F] p-3.5 text-xs leading-relaxed text-[#C8C8D4]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00E5A0]" />
              <div className="space-y-1">
                <p className="font-medium text-[#F4F4F6]">Zero data loss install</p>
                <p className="text-[#8E8EA0]">
                  Opens in your phone&apos;s browser to download the signed APK. Once downloaded, tap the notification and choose <span className="text-[#F4F4F6]">Update</span> to keep all workouts, photos, and targets.
                </p>
              </div>
            </div>
          </div>

          {startedDownload && (
            <div className="rounded-xl border border-[#00E5A0]/35 bg-[#00E5A0]/10 px-3.5 py-2.5 text-xs text-[#00E5A0]">
              Download opened in browser. Check your notification shade or Downloads folder and tap the APK file to finish installing.
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={launching}
              onClick={() => handleOpen(update.releaseUrl, isDirectApk ? 'APK download' : 'Releases page')}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] px-4 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{launching ? 'Opening browser...' : isDirectApk ? 'Download APK in browser' : 'Open release to download'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={launching}
                onClick={() => handleOpen(releasesPage, 'GitHub Releases')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#00E5A0]" />
                <span>Releases page</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs font-medium text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#00E5A0]" /> : <Copy className="h-3.5 w-3.5 text-[#8E8EA0]" />}
                <span>{copied ? 'Copied' : 'Copy APK link'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] w-full rounded-xl text-xs font-medium text-[#8E8EA0] hover:text-[#F4F4F6] cursor-pointer"
            >
              Remind me later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
