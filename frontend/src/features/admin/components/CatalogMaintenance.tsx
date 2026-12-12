import { useState } from 'react';
import type { FormEvent } from 'react';
import { CircleAlert, CircleCheck, Loader2, Plus, TriangleAlert } from 'lucide-react';
import { addCourseToProgram, resetProgram } from '@/features/admin/api/catalog';
import type { ProgramResetResult } from '@/features/admin/api/catalog';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { normalizeCourseCode } from '@/features/mis/utils/reviewForm';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const INPUT = `mt-1 w-full min-h-11 rounded-xl border border-ink-subtle bg-surface px-3 text-base text-ink ${FOCUS_RING}`;
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;

type Outcome = { kind: 'success' | 'error'; message: string } | null;

function OutcomeMessage({ outcome, testId }: { outcome: Outcome; testId: string }) {
    if (outcome === null) return null;
    const isError = outcome.kind === 'error';
    const Icon = isError ? CircleAlert : CircleCheck;
    return (
        <p
            role={isError ? 'alert' : 'status'}
            className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-sm ${isError ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'}`}
            data-testid={testId}
        >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{outcome.message}</span>
        </p>
    );
}

function describeReset(programName: string, result: ProgramResetResult): string {
    const kept = result.coursesDetached > 0 ? ` ${result.coursesDetached} shared with another program were kept there.` : '';
    return `${programName} is empty. ${result.coursesDeleted} courses and ${result.basketsDeleted} baskets were removed.${kept} Commit reviewed syllabi to add the real courses.`;
}

interface CatalogMaintenanceProps {
    programId: string;
    programName: string;
    onCourseAdded: (course: AdminCourse) => void;
    onReset: () => void;
}

/** Tools for replacing the mock catalog: share a course from another program, or empty this program. */
export function CatalogMaintenance({ programId, programName, onCourseAdded, onReset }: CatalogMaintenanceProps) {
    const [code, setCode] = useState('');
    const [isAdding, setIsAdding] = useState(false);
    const [addOutcome, setAddOutcome] = useState<Outcome>(null);
    const [confirmation, setConfirmation] = useState('');
    const [isResetting, setIsResetting] = useState(false);
    const [resetOutcome, setResetOutcome] = useState<Outcome>(null);

    const addCourse = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const courseId = normalizeCourseCode(code);
        if (isAdding) return;
        if (courseId === '') {
            setAddOutcome({ kind: 'error', message: 'Enter the code of a course that is already in the catalog.' });
            return;
        }
        setIsAdding(true);
        const result = await addCourseToProgram(programId, courseId);
        setIsAdding(false);
        if (!result.ok) {
            setAddOutcome({ kind: 'error', message: result.message ?? 'We couldn’t add that course. Please try again.' });
            return;
        }
        onCourseAdded(result.data);
        setCode('');
        setAddOutcome({ kind: 'success', message: `${result.data.code} is now part of ${programName} too.` });
    };

    const reset = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (confirmation.trim() !== programId || isResetting) return;
        setIsResetting(true);
        const result = await resetProgram(programId, confirmation.trim());
        setIsResetting(false);
        if (!result.ok) {
            const fieldMessage = result.fieldErrors.confirmProgramId;
            setResetOutcome({ kind: 'error', message: fieldMessage ?? result.message ?? 'We couldn’t reset this program. Nothing was removed.' });
            return;
        }
        setConfirmation('');
        setResetOutcome({ kind: 'success', message: describeReset(programName, result.data) });
        onReset();
    };

    const isConfirmed = confirmation.trim() === programId;

    return (
        <div role="region" aria-labelledby="catalog-maintenance-title" className="space-y-4 border-t border-line pt-6">
            <div>
                <h2 id="catalog-maintenance-title" className="font-display text-lg font-semibold">
                    Catalog maintenance
                </h2>
                <p className="mt-1 max-w-prose text-base text-ink-muted">
                    For replacing the catalog with the official one. Students see every change the next time they open
                    the planner.
                </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
                <h3 className="text-base font-semibold">Add a course from another program</h3>
                <p className="mt-1 max-w-prose text-sm text-ink-muted">
                    For a course both programs share. It stays one course, so later edits apply to both programs.
                </p>
                <form onSubmit={(event) => void addCourse(event)} noValidate className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="sm:w-60">
                        <label htmlFor="share-course-code" className="block text-sm font-medium text-ink">
                            Course code
                        </label>
                        <input
                            id="share-course-code"
                            type="text"
                            autoComplete="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            value={code}
                            onChange={(event) => {
                                setCode(event.target.value);
                                setAddOutcome(null);
                            }}
                            className={INPUT}
                        />
                    </div>
                    <button type="submit" disabled={isAdding} className={SECONDARY_BUTTON}>
                        {isAdding ? (
                            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        ) : (
                            <Plus className="h-4 w-4" aria-hidden="true" />
                        )}
                        Add to {programName}
                    </button>
                </form>
                <OutcomeMessage outcome={addOutcome} testId="share-course-outcome" />
            </div>

            <div className="rounded-2xl border border-danger bg-surface p-4 shadow-sm sm:p-6">
                <h3 className="flex items-center gap-2 text-base font-semibold text-danger">
                    <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Start {programName} over
                </h3>
                <p className="mt-1 max-w-prose text-sm text-ink-muted">
                    Removes every course and credit basket from this program, so the official courses can be committed
                    from reviewed syllabi. Courses another program also uses are kept there. Students see an empty
                    program until courses are added again, and this can’t be undone.
                </p>
                <form onSubmit={(event) => void reset(event)} noValidate className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="sm:w-60">
                        <label htmlFor="reset-confirmation" className="block text-sm font-medium text-ink">
                            Type <span className="font-semibold">{programId}</span> to confirm
                        </label>
                        <input
                            id="reset-confirmation"
                            type="text"
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={confirmation}
                            onChange={(event) => {
                                setConfirmation(event.target.value);
                                setResetOutcome(null);
                            }}
                            className={INPUT}
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={!isConfirmed || isResetting}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger bg-danger-soft px-4 text-sm font-semibold text-danger disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
                    >
                        {isResetting && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                        Remove all {programName} courses
                    </button>
                </form>
                <OutcomeMessage outcome={resetOutcome} testId="reset-outcome" />
            </div>
        </div>
    );
}
