import React from 'react';
import { AlertTriangle, Check, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'info' | 'warn';
  actionLabel?: string;
  onAction?: () => void;
}

export const Toast: React.FC<{ toast: ToastMessage | null; onDismiss?: () => void }> = ({
  toast,
  onDismiss,
}) => {
  if (!toast) return null;
  const Icon =
    toast.tone === 'warn' ? AlertTriangle : toast.tone === 'info' ? Info : Check;
  const iconColor =
    toast.tone === 'warn'
      ? 'text-amber-accent'
      : toast.tone === 'info'
        ? 'text-ink-muted'
        : 'text-emerald-accent';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 z-[60] -translate-x-1/2 flex max-w-[92vw] items-center gap-2.5 rounded-xl border border-hairline bg-surface-raised px-4 py-2.5 text-sm font-medium text-ink shadow-2xl"
    >
      <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
      <span className="truncate">{toast.text}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss?.();
          }}
          className="ml-1 shrink-0 rounded-lg border border-emerald-accent/40 bg-emerald-accent/12 px-2.5 py-1 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/20 active:scale-[0.97] transition-all cursor-pointer"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
};
