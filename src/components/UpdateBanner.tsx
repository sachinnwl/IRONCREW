import React from 'react';
import { ArrowUpRight, Download, X } from 'lucide-react';
import type { RemoteVersionInfo } from '../lib/nativeBridge';

interface Props {
  update: RemoteVersionInfo | null;
  onDismiss: () => void;
}

export const UpdateBanner: React.FC<Props> = ({ update, onDismiss }) => {
  if (!update) return null;

  return (
    <div className="border-b border-[#00E5A0]/30 bg-[#11191A]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Download className="h-4 w-4 shrink-0 text-[#00E5A0]" />
          <p className="text-xs leading-snug text-[#F4F4F6]">
            <span className="font-semibold text-[#00E5A0]">v{update.version} available</span>
            <span className="mx-1.5 text-[#8E8EA0]">·</span>
            <span className="text-[#C8C8D4]">{update.notes}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={update.releaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#00E5A0] px-3 text-xs font-semibold text-[#0A0A0F] hover:bg-[#19f0b0]"
          >
            <span>Download APK</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss update banner"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
