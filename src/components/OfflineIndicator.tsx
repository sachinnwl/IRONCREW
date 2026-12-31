import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 flex items-center gap-2.5 rounded-xl border border-amber-accent/40 bg-surface px-4 py-2.5 text-xs font-medium text-ink shadow-xl"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-accent" />
      <span>Offline mode · Logging locally and syncing when reconnected.</span>
    </div>
  );
};
