'use client';

import { Component, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
  fallback?: ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class GameErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[GameErrorBoundary]', error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="gu gu-scrim" data-tone="danger" style={{ zIndex: 9999 }}>
          <div className="gu-panel flex w-full max-w-md flex-col items-center gap-4 p-7 text-center" data-tone="danger" data-size="lg" role="alert">
            <h2 className="gu-title gu-title--md">Bir Hata Oluştu</h2>
            <p className="gu-text">
              {this.state.error?.message ?? 'Bilinmeyen bir hata'}
            </p>
            <button type="button" onClick={() => window.location.reload()} className="gu-btn" data-variant="ember">
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
