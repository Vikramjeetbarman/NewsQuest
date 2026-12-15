import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[NewsQuest] UI error caught by ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950 p-6 text-slate-200">
        <div className="card max-w-md space-y-4 p-6 text-center">
          <h1 className="font-display text-2xl font-black text-white">Something went wrong</h1>
          <p className="text-sm text-slate-400">
            NewsQuest ran into a display issue. Your saved profiles, Vault, and progress are safe on your device.
          </p>
          {this.state.message && (
            <div className="rounded-lg border border-mauve/30 bg-ink-900 p-2 text-xs text-slate-400">{this.state.message}</div>
          )}
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="btn-primary text-xs"
            >
              <RefreshCw className="h-4 w-4" /> Reload NewsQuest
            </button>
          </div>
        </div>
      </div>
    );
  }
}
