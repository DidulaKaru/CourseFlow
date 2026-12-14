import { useEffect, useMemo, useState } from 'react';
import { CircleAlert, Layers, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AVAILABLE_PROGRAMS, getProgram } from '@/data/mockCourses';
import { deleteBasket, fetchBaskets } from '@/features/admin/api/baskets';
import type { CreditBasket } from '@/features/admin/api/baskets';
import { fetchProgramCourses } from '@/features/admin/api/courses';
import { BasketEditorDialog } from '@/features/admin/components/BasketEditorDialog';
import { adminCourseToCourse } from '@/features/admin/utils/courseForm';
import { selectedCredits } from '@/features/admin/utils/basketForm';
import type { Course } from '@/types/curriculum';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;
const PRIMARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-strong ${FOCUS_RING}`;

type PageState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; baskets: CreditBasket[]; courses: Course[] };

type Editor = { basket: CreditBasket | null };

/** Administrators group courses into credit baskets and set how many credits students must plan from each. */
export function BasketsPage() {
    const [programId, setProgramId] = useState(AVAILABLE_PROGRAMS[0].id);
    const [pageState, setPageState] = useState<PageState>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const [editor, setEditor] = useState<Editor | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState<number | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    useEffect(() => {
        let isCurrent = true;
        void Promise.all([fetchBaskets(programId), fetchProgramCourses(programId)]).then(([baskets, courses]) => {
            if (!isCurrent) return;
            if (!baskets.ok) setPageState({ status: 'error', message: baskets.message ?? 'We couldn’t load the baskets.' });
            else if (!courses.ok) setPageState({ status: 'error', message: courses.message });
            else setPageState({ status: 'ready', baskets: baskets.data, courses: courses.courses.map(adminCourseToCourse) });
        });
        return () => {
            isCurrent = false;
        };
    }, [programId, attempt]);

    const reload = () => {
        setPageState({ status: 'loading' });
        setAttempt((count) => count + 1);
    };

    const selectProgram = (nextProgramId: string) => {
        if (nextProgramId === programId) return;
        setProgramId(nextProgramId);
        setEditor(null);
        setConfirmingDelete(null);
        setActionError(null);
        setPageState({ status: 'loading' });
    };

    const upsertBasket = (saved: CreditBasket) => {
        setPageState((current) =>
            current.status === 'ready'
                ? {
                      ...current,
                      baskets: current.baskets.some((basket) => basket.id === saved.id)
                          ? current.baskets.map((basket) => (basket.id === saved.id ? saved : basket))
                          : [...current.baskets, saved],
                  }
                : current
        );
        setEditor(null);
    };

    const removeBasket = async (basketId: number) => {
        setActionError(null);
        const result = await deleteBasket(basketId);
        setConfirmingDelete(null);
        if (!result.ok) {
            setActionError(result.message ?? 'We couldn’t delete that basket. Please try again.');
            return;
        }
        setPageState((current) =>
            current.status === 'ready'
                ? { ...current, baskets: current.baskets.filter((basket) => basket.id !== basketId) }
                : current
        );
    };

    const programName = getProgram(programId).name;
    const courses = pageState.status === 'ready' ? pageState.courses : null;
    const courseById = useMemo(() => new Map((courses ?? []).map((course) => [course.id, course])), [courses]);

    return (
        <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl font-bold">Credit baskets</h1>
                    <p className="mt-1 max-w-prose text-base text-ink-muted">
                        Students must plan at least the required credits from every basket to graduate. A course counts
                        toward one basket only.
                    </p>
                </div>
                {pageState.status === 'ready' && (
                    <button type="button" onClick={() => setEditor({ basket: null })} className={`${PRIMARY_BUTTON} shrink-0`}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New basket
                    </button>
                )}
            </div>

            <div role="group" aria-labelledby="basket-program-label">
                <p id="basket-program-label" className="text-sm font-medium text-ink">
                    Program
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                    {AVAILABLE_PROGRAMS.map((program) => {
                        const isSelected = program.id === programId;
                        return (
                            <button
                                key={program.id}
                                type="button"
                                onClick={() => selectProgram(program.id)}
                                aria-pressed={isSelected}
                                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${FOCUS_RING} ${
                                    isSelected
                                        ? 'border-accent bg-accent-soft text-accent-strong'
                                        : 'border-line bg-surface text-ink hover:bg-surface-muted'
                                }`}
                            >
                                {program.name}
                            </button>
                        );
                    })}
                </div>
            </div>

            {pageState.status === 'loading' && (
                <p role="status" className="flex items-center gap-2 text-base text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Loading {programName} baskets…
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

            {pageState.status === 'ready' && pageState.baskets.length === 0 && (
                <div className="rounded-2xl border border-line bg-surface p-6 text-center" data-testid="baskets-empty">
                    <Layers className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
                    <h2 className="mt-2 text-base font-semibold">No baskets for {programName} yet</h2>
                    <p className="mx-auto mt-1 max-w-prose text-base text-ink-muted">
                        Create one for each group of courses students must take credits from, such as general electives.
                    </p>
                </div>
            )}

            {pageState.status === 'ready' && pageState.baskets.length > 0 && (
                <ul className="space-y-3">
                    {pageState.baskets.map((basket) => {
                        const basketCourses = basket.courseIds
                            .map((courseId) => courseById.get(courseId))
                            .filter((course): course is Course => course !== undefined);
                        const available = selectedCredits(basket.courseIds, pageState.courses);
                        const isConfirming = confirmingDelete === basket.id;
                        return (
                            <li
                                key={basket.id}
                                className="rounded-2xl border border-line bg-surface p-4 shadow-sm"
                                data-testid="basket-row"
                            >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="min-w-0">
                                        <h2 className="font-display text-lg font-semibold">{basket.name}</h2>
                                        <p className="text-sm tabular-nums text-ink-muted">
                                            {basket.requiredCredits} credits required · {basketCourses.length}{' '}
                                            {basketCourses.length === 1 ? 'course' : 'courses'} worth {available} credits
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {isConfirming ? (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => void removeBasket(basket.id)}
                                                    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger bg-danger-soft px-3 text-sm font-semibold text-danger ${FOCUS_RING}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                    Delete {basket.name}
                                                </button>
                                                <button type="button" onClick={() => setConfirmingDelete(null)} className={SECONDARY_BUTTON}>
                                                    Keep it
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => setEditor({ basket })}
                                                    className={SECONDARY_BUTTON}
                                                    aria-label={`Edit ${basket.name}`}
                                                >
                                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmingDelete(basket.id)}
                                                    className={SECONDARY_BUTTON}
                                                    aria-label={`Delete ${basket.name}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                    Delete
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                                <p className="mt-3 text-sm text-ink-muted">
                                    {basketCourses.map((course) => `${course.code} ${course.title}`).join(' · ')}
                                </p>
                            </li>
                        );
                    })}
                </ul>
            )}

            {editor && pageState.status === 'ready' && (
                <BasketEditorDialog
                    programId={programId}
                    programName={programName}
                    basket={editor.basket}
                    baskets={pageState.baskets}
                    courses={pageState.courses}
                    onClose={() => setEditor(null)}
                    onSaved={upsertBasket}
                />
            )}
        </div>
    );
}
