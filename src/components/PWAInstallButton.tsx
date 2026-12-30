import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<Props> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#00E5A0] font-semibold text-[#0A0A0F] transition-colors hover:bg-[#19f0b0] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3.5 text-xs' : 'min-h-[44px] px-4 text-sm w-full'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#232332] bg-[#14141C] font-medium text-[#F4F4F6] transition-colors hover:bg-[#1B1B26] whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'min-h-[40px] px-3.5 text-xs' : 'min-h-[44px] px-4 text-sm w-full'
          }`}
        >
          <Smartphone className="h-4 w-4 shrink-0 text-[#00E5A0]" />
          <span>Add to Home</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#232332] bg-[#14141C] p-6">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-base font-semibold text-[#F4F4F6]">Install IronCrew on iOS</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#8E8EA0]">
                1. Tap the <span className="font-medium text-[#F4F4F6]">Share</span> button in Safari.
                <br />
                2. Select <span className="font-medium text-[#F4F4F6]">Add to Home Screen</span> for full-screen launch.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
