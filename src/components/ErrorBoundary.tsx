import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

const RELOAD_GUARD_KEY = 'srisai_asset_reload_ts';

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);

    const msg = String(error?.message || '').toLowerCase();
    const isChunkOrMimeError =
      msg.includes('failed to fetch dynamically imported module') ||
      msg.includes('importing a module script failed') ||
      msg.includes('error loading dynamically imported module') ||
      msg.includes('unexpected token') ||
      msg.includes('text/html');

    if (isChunkOrMimeError) {
      try {
        const now = Date.now();
        const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
        if (now - last >= 15000) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
          const url = new URL(window.location.href);
          url.searchParams.set('_v', String(now));
          window.location.replace(url.toString());
        }
      } catch {
        // Leave fallback UI visible if reload is suppressed
      }
    }
  }

  private handleResetHome = () => {
    try {
      sessionStorage.removeItem('srisai_audit_logs');
    } catch {
      // ignore storage errors
    }
    window.location.hash = 'home';
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '40px 20px',
            textAlign: 'center',
            backgroundColor: 'var(--bg-app, #f4f6fc)',
            color: 'var(--text-main, #0f172a)',
            minHeight: '75vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--font-body, system-ui, -apple-system, BlinkMacSystemFont, sans-serif)',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '430px',
              backgroundColor: 'var(--bg-solid, #ffffff)',
              border: '1px solid rgba(15, 23, 42, 0.1)',
              borderRadius: '20px',
              padding: '28px 24px',
              boxShadow: '0 12px 32px rgba(15, 23, 42, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '18px',
              }}
            >
              <img
                src="/logo.jpg"
                alt="Sri Sai Mobiles"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  border: '2px solid #3b82f6',
                  objectFit: 'cover',
                }}
              />
              <h2
                style={{
                  fontWeight: 800,
                  fontSize: '21px',
                  color: '#2563eb',
                  margin: 0,
                  letterSpacing: '-0.02em',
                }}
              >
                SRI SAI MOBILES
              </h2>
            </div>

            <h3 style={{ fontSize: '19px', fontWeight: 700, margin: '0 0 8px 0' }}>
              Unable to render this view
            </h3>
            <p
              style={{
                color: 'var(--text-muted, #64748b)',
                fontSize: '13.5px',
                margin: '0 0 20px 0',
                lineHeight: 1.5,
              }}
            >
              A deployment update or temporary browser cache mismatch occurred. Refresh below to load fresh system assets.
            </p>

            <div style={{ display: 'flex', gap: '10px', width: '100%', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  flex: '1 1 140px',
                  padding: '11px 18px',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #1e40af, #3b82f6)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                Refresh Page
              </button>
              <button
                type="button"
                onClick={this.handleResetHome}
                style={{
                  flex: '1 1 140px',
                  padding: '11px 18px',
                  borderRadius: '12px',
                  border: '1px solid rgba(15, 23, 42, 0.14)',
                  backgroundColor: 'var(--bg-subtle, #f1f5f9)',
                  color: 'var(--text-main, #0f172a)',
                  fontWeight: 700,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                Return Home
              </button>
            </div>

            {this.state.errorMessage && (
              <p
                style={{
                  marginTop: '14px',
                  fontSize: '11px',
                  color: '#64748b',
                  wordBreak: 'break-word',
                  maxWidth: '100%',
                }}
              >
                Details: {this.state.errorMessage.slice(0, 140)}
              </p>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
