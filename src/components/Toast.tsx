import React from 'react';
import { AlertTriangle, Check, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'info' | 'warn';
}

export const Toast: React.FC<{ toast: ToastMessage | null }> = ({ toast }) => {
  if (!toast) return null;
  const Icon =
    toast.tone === 'warn' ? AlertTriangle : toast.tone === 'info' ? Info : Check;
  const iconColor =
    toast.tone === 'warn'
      ? 'text-[#F59E0B]'
      : toast.tone === 'info'
        ? 'text-[#8E8EA0]'
        : 'text-[#00E5A0]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 z-50 -translate-x-1/2 flex max-w-[92vw] items-center gap-2.5 rounded-xl border border-[#232332] bg-[#1B1B26] px-4 py-2.5 text-sm font-medium text-[#F4F4F6] shadow-2xl"
    >
      <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
      <span className="truncate">{toast.text}</span>
    </div>
  );
};
