import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Sparkles, X } from 'lucide-react';
import type { RemoteVersionInfo } from '../lib/nativeBridge';

interface Props {
  update: RemoteVersionInfo | null;
  onOpenUpdate?: () => void;
  onDismissUpdate: () => void;
  whatsNew?: { version: string; highlights: string[] } | null;
  onDismissWhatsNew?: () => void;
}

export const UpdateBanner: React.FC<Props> = ({
  update,
  onOpenUpdate,
  onDismissUpdate,
  whatsNew,
  onDismissWhatsNew,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!update && !whatsNew) return null;

  return (
    <>
      {update && (
        <div className="border-b border-emerald-accent/30 bg-emerald-accent/10 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" />
                <p className="text-xs leading-snug text-ink">
                  <span className="font-semibold text-emerald-accent">v{update.version} available</span>
                  <span className="mx-1.5 text-ink-muted">·</span>
                  <span className="text-ink-soft">{update.notes}</span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenUpdate}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-cta px-3.5 text-xs font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install update</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissUpdate}
                  aria-label="Dismiss update banner"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {update.highlights && update.highlights.length > 0 && (
              <div className="mt-2 pl-6">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-accent hover:underline cursor-pointer"
                >
                  <span>{expanded ? 'Hide changes' : `See what's new (${update.highlights.length})`}</span>
                  {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
                {expanded && (
                  <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-ink-soft">
                    {update.highlights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-cta" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {!update && whatsNew && onDismissWhatsNew && (
        <div className="border-b border-hairline bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-accent" />
                  <p className="text-xs font-semibold text-ink">
                    Updated to <span className="font-mono text-emerald-accent">v{whatsNew.version}</span>
                    <span className="mx-1.5 font-normal text-ink-muted">·</span>
                    <span className="font-normal text-ink-soft">What changed</span>
                  </p>
                </div>
                <ul className="mt-2 space-y-1 pl-6 text-xs leading-snug text-ink-soft">
                  {whatsNew.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-cta" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={onDismissWhatsNew}
                aria-label="Dismiss what's new banner"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
