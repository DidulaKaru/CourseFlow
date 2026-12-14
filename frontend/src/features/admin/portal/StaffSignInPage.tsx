import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, CircleAlert, Eye, EyeOff, Loader2 } from 'lucide-react';
import { PLANNER_HASH } from '@/core/hashRoute';
import { useAuthStore } from '@/features/admin/store/authStore';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const INPUT_CLASS = `w-full min-h-11 rounded-xl border border-ink-subtle bg-surface px-3 text-base text-ink ${FOCUS_RING}`;

/**
 * Full-page staff sign-in, shown at every portal address while signed out. Signing in keeps the
 * address, so the portal then opens the page that was asked for.
 */
export function StaffSignInPage() {
    const login = useAuthStore((state) => state.login);

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const usernameRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        usernameRef.current?.focus();
    }, []);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isSubmitting) return;

        setIsSubmitting(true);
        setError(null);
        const result = await login(username.trim(), password);
        // On success the portal replaces this page, so there is nothing left to update.
        if (result.ok) return;
        setError(result.message);
        setPassword('');
        setIsSubmitting(false);
    };

    return (
        <div className="h-dvh overflow-y-auto bg-canvas text-ink" data-testid="staff-sign-in-page">
            <main className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
                <p className="font-display text-xl font-bold text-accent-strong">CourseFlow</p>

                <div className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-8">
                    <h1 className="font-display text-2xl font-bold">Staff sign in</h1>
                    <p className="mt-1 text-base text-ink-muted">
                        For lecturers and curriculum administrators. Students don't need an account to plan
                        their degree.
                    </p>

                    <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                        <div>
                            <label htmlFor="staff-username" className="block text-sm font-medium">
                                Username
                            </label>
                            <input
                                ref={usernameRef}
                                id="staff-username"
                                name="username"
                                type="text"
                                autoComplete="username"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={username}
                                onChange={(event) => setUsername(event.target.value)}
                                required
                                className={`${INPUT_CLASS} mt-1`}
                            />
                        </div>
                        <div>
                            <label htmlFor="staff-password" className="block text-sm font-medium">
                                Password
                            </label>
                            <div className="relative mt-1">
                                <input
                                    id="staff-password"
                                    name="password"
                                    type={isPasswordVisible ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    required
                                    className={`${INPUT_CLASS} pr-12`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setIsPasswordVisible((visible) => !visible)}
                                    className={`absolute inset-y-0 right-0 flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-muted hover:text-ink ${FOCUS_RING}`}
                                    aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                                    aria-controls="staff-password"
                                    data-testid="staff-password-toggle"
                                >
                                    {isPasswordVisible ? (
                                        <EyeOff className="h-5 w-5" aria-hidden="true" />
                                    ) : (
                                        <Eye className="h-5 w-5" aria-hidden="true" />
                                    )}
                                </button>
                            </div>
                        </div>

                        {error !== null && (
                            <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
                                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{error}</span>
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={isSubmitting || username.trim() === '' || password === ''}
                            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-base font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
                        >
                            {isSubmitting && (
                                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                            )}
                            {isSubmitting ? 'Signing in…' : 'Sign in'}
                        </button>
                    </form>
                </div>

                <a
                    href={PLANNER_HASH}
                    className={`mt-4 inline-flex min-h-11 items-center gap-2 self-center rounded-xl px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back to the planner
                </a>
            </main>
        </div>
    );
}
