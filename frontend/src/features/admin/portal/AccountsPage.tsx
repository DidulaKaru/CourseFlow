import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CircleAlert, CircleCheck, Loader2, RotateCcw, Trash2, UserPlus } from 'lucide-react';
import { createAccount, deleteAccount, fetchAccounts, MIN_PASSWORD_LENGTH } from '@/features/admin/api/accounts';
import type { StaffAccount } from '@/features/admin/api/accounts';
import { RoleChip } from '@/features/admin/portal/RoleChip';
import { useAuthStore } from '@/features/admin/store/authStore';
import { EMPTY_ACCOUNT_FORM, toAccountCreate, validateAccountForm } from '@/features/admin/utils/accountForm';
import type { AccountFormErrors, AccountFormField, AccountFormValues } from '@/features/admin/utils/accountForm';
import { ROLE_LABELS } from '@/features/admin/utils/staffRoles';
import type { StaffRole } from '@/features/admin/utils/staffRoles';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const INPUT = `mt-1 w-full min-h-11 rounded-xl border border-ink-subtle bg-surface px-3 text-base text-ink ${FOCUS_RING}`;
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;
const ROLES: StaffRole[] = ['FACULTY_REVIEWER', 'ADMIN'];
const ACCOUNT_FIELDS: AccountFormField[] = ['username', 'password', 'role'];

type PageState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; accounts: StaffAccount[] };

function describeSource(account: StaffAccount): string {
    if (account.source === 'CONFIG') return 'Set in the deployment settings';
    const added = account.createdAt
        ? new Date(account.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
        : null;
    if (account.createdBy && added) return `Added by ${account.createdBy} on ${added}`;
    if (account.createdBy) return `Added by ${account.createdBy}`;
    return 'Added in the portal';
}

function FieldError({ field, errors }: { field: AccountFormField; errors: AccountFormErrors }) {
    const message = errors[field];
    if (!message) return null;
    return (
        <p id={`account-${field}-error`} className="mt-1 flex items-start gap-1.5 text-sm text-danger">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message}</span>
        </p>
    );
}

/** Administrators add sign-ins for other administrators and lecturers, and remove ones added here. */
export function AccountsPage() {
    const currentUsername = useAuthStore((state) => state.user?.username ?? null);
    const [pageState, setPageState] = useState<PageState>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const [values, setValues] = useState<AccountFormValues>(EMPTY_ACCOUNT_FORM);
    const [errors, setErrors] = useState<AccountFormErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [created, setCreated] = useState<string | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    useEffect(() => {
        let isCurrent = true;
        void fetchAccounts().then((result) => {
            if (!isCurrent) return;
            setPageState(
                result.ok
                    ? { status: 'ready', accounts: result.data }
                    : { status: 'error', message: result.message ?? 'We couldn’t load the accounts.' }
            );
        });
        return () => {
            isCurrent = false;
        };
    }, [attempt]);

    const reload = () => {
        setPageState({ status: 'loading' });
        setAttempt((count) => count + 1);
    };

    const updateField = <K extends AccountFormField>(field: K, value: AccountFormValues[K]) => {
        setValues((current) => ({ ...current, [field]: value }));
        setErrors((current) => ({ ...current, [field]: undefined }));
        setCreated(null);
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (pageState.status !== 'ready' || isSaving) return;
        const taken = pageState.accounts.map((account) => account.username);
        const nextErrors = validateAccountForm(values, taken);
        setErrors(nextErrors);
        setFormError(null);
        const firstInvalid = ACCOUNT_FIELDS.find((field) => nextErrors[field]);
        if (firstInvalid) {
            document.getElementById(`account-${firstInvalid}`)?.focus();
            return;
        }

        setIsSaving(true);
        const result = await createAccount(toAccountCreate(values));
        setIsSaving(false);
        if (!result.ok) {
            const fieldErrors: AccountFormErrors = {};
            for (const field of ACCOUNT_FIELDS) {
                if (result.fieldErrors[field]) fieldErrors[field] = result.fieldErrors[field];
            }
            setErrors(fieldErrors);
            setFormError(result.message);
            return;
        }
        const account = result.data;
        setPageState((current) =>
            current.status === 'ready' ? { ...current, accounts: [...current.accounts, account] } : current
        );
        setValues(EMPTY_ACCOUNT_FORM);
        setCreated(`${account.username} can now sign in as ${ROLE_LABELS[account.role].toLowerCase()}. Share the password with them privately.`);
    };

    const removeAccount = async (username: string) => {
        setActionError(null);
        const result = await deleteAccount(username);
        setConfirmingDelete(null);
        if (!result.ok) {
            setActionError(result.message ?? 'We couldn’t remove that account. Please try again.');
            return;
        }
        setPageState((current) =>
            current.status === 'ready'
                ? { ...current, accounts: current.accounts.filter((account) => account.username !== username) }
                : current
        );
    };

    const describedBy = (field: AccountFormField, hint?: string) =>
        [hint, errors[field] ? `account-${field}-error` : undefined].filter(Boolean).join(' ') || undefined;

    return (
        <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <div>
                <h1 className="font-display text-2xl font-bold">Accounts</h1>
                <p className="mt-1 max-w-prose text-base text-ink-muted">
                    Give colleagues their own sign-in. Lecturers upload and review syllabi; administrators can also edit
                    courses, baskets and accounts.
                </p>
            </div>

            <section aria-labelledby="new-account-title" className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
                <h2 id="new-account-title" className="font-display text-lg font-semibold">
                    Add an account
                </h2>
                <form onSubmit={(event) => void handleSubmit(event)} noValidate className="mt-4 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label htmlFor="account-username" className="block text-sm font-medium text-ink">
                                Username
                            </label>
                            <input
                                id="account-username"
                                type="text"
                                autoComplete="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={values.username}
                                onChange={(event) => updateField('username', event.target.value)}
                                aria-invalid={errors.username ? true : undefined}
                                aria-describedby={describedBy('username', 'account-username-hint')}
                                className={INPUT}
                            />
                            <p id="account-username-hint" className="mt-1 text-sm text-ink-muted">
                                Lower-case letters, numbers, dots, hyphens or underscores.
                            </p>
                            <FieldError field="username" errors={errors} />
                        </div>
                        <div>
                            <label htmlFor="account-password" className="block text-sm font-medium text-ink">
                                Password
                            </label>
                            <input
                                id="account-password"
                                type="password"
                                autoComplete="new-password"
                                value={values.password}
                                onChange={(event) => updateField('password', event.target.value)}
                                aria-invalid={errors.password ? true : undefined}
                                aria-describedby={describedBy('password', 'account-password-hint')}
                                className={INPUT}
                            />
                            <p id="account-password-hint" className="mt-1 text-sm text-ink-muted">
                                At least {MIN_PASSWORD_LENGTH} characters.
                            </p>
                            <FieldError field="password" errors={errors} />
                        </div>
                    </div>

                    <fieldset aria-describedby={describedBy('role')}>
                        <legend className="text-sm font-medium text-ink">Role</legend>
                        <div className="mt-1 flex flex-wrap gap-2">
                            {ROLES.map((role) => (
                                <label
                                    key={role}
                                    className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
                                        values.role === role
                                            ? 'border-accent bg-accent-soft text-accent-strong'
                                            : 'border-line bg-surface text-ink hover:bg-surface-muted'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="account-role"
                                        id={role === ROLES[0] ? 'account-role' : undefined}
                                        value={role}
                                        checked={values.role === role}
                                        onChange={() => updateField('role', role)}
                                        className="h-4 w-4 accent-accent"
                                    />
                                    {ROLE_LABELS[role]}
                                </label>
                            ))}
                        </div>
                        <FieldError field="role" errors={errors} />
                    </fieldset>

                    {formError !== null && (
                        <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
                            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{formError}</span>
                        </p>
                    )}
                    {created !== null && (
                        <p role="status" className="flex items-start gap-2 rounded-xl bg-success-soft p-3 text-sm text-success">
                            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{created}</span>
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={pageState.status !== 'ready' || isSaving}
                        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${FOCUS_RING}`}
                    >
                        {isSaving ? (
                            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        ) : (
                            <UserPlus className="h-4 w-4" aria-hidden="true" />
                        )}
                        Add account
                    </button>
                </form>
            </section>

            <section aria-labelledby="account-list-title" className="space-y-3">
                <h2 id="account-list-title" className="font-display text-lg font-semibold">
                    Who can sign in
                </h2>

                {pageState.status === 'loading' && (
                    <p role="status" className="flex items-center gap-2 text-base text-ink-muted">
                        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        Loading accounts…
                    </p>
                )}

                {pageState.status === 'error' && (
                    <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-danger-soft p-4 text-danger sm:flex-row sm:items-center">
                        <p className="flex flex-1 items-start gap-2 text-sm">
                            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{pageState.message}</span>
                        </p>
                        <button type="button" onClick={reload} className={SECONDARY_BUTTON}>
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            Try again
                        </button>
                    </div>
                )}

                {actionError !== null && (
                    <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{actionError}</span>
                    </p>
                )}

                {pageState.status === 'ready' && (
                    <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-sm">
                        {pageState.accounts.map((account) => {
                            const isYou = account.username === currentUsername;
                            const canRemove = account.source === 'DATABASE' && !isYou;
                            const isConfirming = confirmingDelete === account.username;
                            return (
                                <li
                                    key={account.username}
                                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                                    data-testid="account-row"
                                >
                                    <div className="min-w-0">
                                        <p className="flex flex-wrap items-center gap-2">
                                            <span className="break-all text-base font-semibold text-ink">{account.username}</span>
                                            {isYou && <span className="text-sm text-ink-muted">(you)</span>}
                                            <RoleChip role={account.role} />
                                        </p>
                                        <p className="mt-1 text-sm text-ink-muted">{describeSource(account)}</p>
                                    </div>
                                    {canRemove && (
                                        <div className="flex flex-wrap gap-2">
                                            {isConfirming ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => void removeAccount(account.username)}
                                                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger bg-danger-soft px-3 text-sm font-semibold text-danger ${FOCUS_RING}`}
                                                    >
                                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                        Remove {account.username}
                                                    </button>
                                                    <button type="button" onClick={() => setConfirmingDelete(null)} className={SECONDARY_BUTTON}>
                                                        Keep it
                                                    </button>
                                                </>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmingDelete(account.username)}
                                                    className={SECONDARY_BUTTON}
                                                    aria-label={`Remove ${account.username}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
}
