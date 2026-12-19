import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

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
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('PhishDesk ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-container border border-outline-variant rounded-lg p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <ShieldAlert className="w-6 h-6 text-error shrink-0" />
              <h1 className="font-headline text-xl font-bold text-on-surface">
                Something went wrong
              </h1>
            </div>
            <p className="text-sm text-on-surface-variant break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload PhishDesk</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
