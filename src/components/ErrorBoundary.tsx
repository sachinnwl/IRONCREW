import React from 'react';
import { RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('IronCrew boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          friendly = `Sync error${parsed.path ? ` (${parsed.path})` : ''}: ${parsed.error}`;
        }
      } catch {
        // plain string message
      }

      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#0A0A0F] p-6 text-[#F4F4F6]">
          <div className="w-full max-w-md rounded-2xl border border-[#232332] bg-[#14141C] p-6">
            <h1 className="text-lg font-semibold">Something interrupted this screen</h1>
            <p className="mt-2 text-sm text-[#8E8EA0] break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reload IronCrew</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
