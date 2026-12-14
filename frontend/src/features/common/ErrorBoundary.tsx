import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { CircleAlert, RefreshCw } from 'lucide-react';

interface Props {
    children: ReactNode;
    fallbackTitle?: string;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

const PLANNER_STORAGE_KEY = 'courseflow-local-planner';

export class ErrorBoundary extends Component<Props, State> {
    public override state: State = {
        hasError: false,
        error: null,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error('CourseFlow caught a render error:', error, errorInfo);
    }

    private handleRetry = () => {
        this.setState({ hasError: false, error: null });
    };

    // Last resort when saved state itself is what crashes the planner.
    private handleStartFresh = () => {
        try {
            localStorage.removeItem(PLANNER_STORAGE_KEY);
        } catch {
            // Storage can be blocked (private mode); the reload below still recovers.
        }
        window.location.reload();
    };

    public override render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        return (
            <div
                className="flex h-full min-h-full w-full items-center justify-center overflow-y-auto bg-canvas p-4 font-sans text-ink"
                role="alert"
                data-testid="error-boundary-fallback"
            >
                <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-sm">
                    <div className="flex items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
                            <CircleAlert className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="space-y-1">
                            <h1 className="font-display text-lg font-semibold leading-tight text-ink">
                                {this.props.fallbackTitle ?? 'Something went wrong loading your plan'}
                            </h1>
                            <p className="text-base text-ink-muted">Your saved plans are safe. Try again.</p>
                        </div>
                    </div>

                    {this.state.error && (
                        <p className="break-words rounded-xl bg-surface-muted p-3 text-sm text-ink-muted">
                            {this.state.error.message}
                        </p>
                    )}

                    <button
                        type="button"
                        onClick={this.handleRetry}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-base font-semibold text-on-accent hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Try again
                    </button>

                    <p className="text-sm text-ink-muted">
                        Still stuck?{' '}
                        <button
                            type="button"
                            onClick={this.handleStartFresh}
                            className="inline-flex min-h-11 items-center font-medium text-accent-strong underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                            Start fresh (clears saved plans on this device)
                        </button>
                    </p>
                </div>
            </div>
        );
    }
}
