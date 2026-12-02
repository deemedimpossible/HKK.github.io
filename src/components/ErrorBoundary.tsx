import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let display = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(display) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        display = parsed.error;
      }
    } catch {
      // keep raw message when not JSON
    }
    return {
      hasError: true,
      message: display,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught UI error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F5F0] text-[#18181B] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[#B91C1C]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Application Notice</span>
            </div>
            <h2 className="font-display text-2xl font-medium mt-2 text-[#18181B]">
              Something went wrong while loading this view.
            </h2>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Try Again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
