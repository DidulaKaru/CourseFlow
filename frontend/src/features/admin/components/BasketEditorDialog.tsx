import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CircleAlert, Loader2, Search, X } from 'lucide-react';
import { COURSE_TYPE_LABELS, isElective } from '@/core/courseTypes';
import { saveBasket } from '@/features/admin/api/baskets';
import type { CreditBasket } from '@/features/admin/api/baskets';
import { useModalDialog } from '@/features/admin/hooks/useModalDialog';
import {
    basketToFormValues,
    coursesInOtherBaskets,
    selectedCredits,
    toBasketWrite,
    validateBasketForm,
} from '@/features/admin/utils/basketForm';
import type { BasketFormErrors, BasketFormField, BasketFormValues } from '@/features/admin/utils/basketForm';
import type { Course } from '@/types/curriculum';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const INPUT = `mt-1 w-full min-h-11 rounded-xl border border-ink-subtle bg-surface px-3 text-base text-ink ${FOCUS_RING}`;
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;

interface BasketEditorDialogProps {
    programId: string;
    programName: string;
    /** The basket to edit, or null to create one. */
    basket: CreditBasket | null;
    baskets: readonly CreditBasket[];
    courses: readonly Course[];
    onClose: () => void;
    onSaved: (basket: CreditBasket) => void;
}

function FieldError({ field, errors }: { field: BasketFormField; errors: BasketFormErrors }) {
    const message = errors[field];
    if (!message) return null;
    return (
        <p id={`basket-${field}-error`} className="mt-1 flex items-start gap-1.5 text-sm text-danger">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {message}
        </p>
    );
}

/** Create or edit a credit basket: a name, the credits students must plan from it, and its courses. */
export function BasketEditorDialog({ programId, programName, basket, baskets, courses, onClose, onSaved }: BasketEditorDialogProps) {
    const { dialogRef, initialFocusRef, onKeyDown } = useModalDialog<HTMLInputElement>(onClose);
    const [values, setValues] = useState<BasketFormValues>(() => basketToFormValues(basket));
    const [errors, setErrors] = useState<BasketFormErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const taken = useMemo(() => coursesInOtherBaskets(baskets, basket?.id ?? null), [baskets, basket]);
    const otherNames = useMemo(
        () => baskets.filter((other) => other.id !== basket?.id).map((other) => other.name),
        [baskets, basket]
    );
    // Baskets are mostly elective groups, so electives come first.
    const orderedCourses = useMemo(
        () =>
            [...courses].sort(
                (a, b) => Number(isElective(b)) - Number(isElective(a)) || a.code.localeCompare(b.code)
            ),
        [courses]
    );
    const needle = query.trim().toLowerCase();
    const visibleCourses = needle
        ? orderedCourses.filter(
              (course) => course.code.toLowerCase().includes(needle) || course.title.toLowerCase().includes(needle)
          )
        : orderedCourses;
    const chosenCredits = selectedCredits(values.courseIds, courses);

    const setField = <K extends BasketFormField>(field: K, value: BasketFormValues[K]) => {
        setValues((current) => ({ ...current, [field]: value }));
        setErrors((current) => ({ ...current, [field]: undefined }));
    };

    const toggleCourse = (courseId: string) =>
        setField(
            'courseIds',
            values.courseIds.includes(courseId)
                ? values.courseIds.filter((id) => id !== courseId)
                : [...values.courseIds, courseId]
        );

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        const found = validateBasketForm(values, courses, otherNames);
        setErrors(found);
        setFormError(null);
        if (Object.keys(found).length > 0) return;

        setIsSaving(true);
        const result = await saveBasket(programId, basket?.id ?? null, toBasketWrite(values));
        setIsSaving(false);
        if (result.ok) {
            onSaved(result.data);
            return;
        }
        setErrors(result.fieldErrors as BasketFormErrors);
        setFormError(result.message);
    };

    const title = basket ? 'Edit basket' : 'New basket';

    return (
        <div
            className="fixed inset-0 z-60 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="basket-editor-title"
                onKeyDown={onKeyDown}
                className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-surface text-ink shadow-lg sm:rounded-2xl"
                data-testid="basket-editor"
            >
                <div className="flex items-start justify-between gap-3 border-b border-line p-4 sm:px-6">
                    <div className="min-w-0">
                        <h2 id="basket-editor-title" className="font-display text-xl font-bold">
                            {title}
                        </h2>
                        <p className="truncate text-sm text-ink-muted">{programName}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className={`-mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`}
                        aria-label="Close basket editor"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
                    <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:px-6">
                        <div>
                            <label htmlFor="basket-name" className="block text-sm font-medium text-ink">
                                Basket name
                            </label>
                            <input
                                ref={initialFocusRef}
                                id="basket-name"
                                value={values.name}
                                onChange={(event) => setField('name', event.target.value)}
                                placeholder="For example, Management electives"
                                aria-invalid={errors.name ? true : undefined}
                                aria-describedby={errors.name ? 'basket-name-error' : undefined}
                                className={INPUT}
                            />
                            <FieldError field="name" errors={errors} />
                        </div>

                        <div>
                            <label htmlFor="basket-credits" className="block text-sm font-medium text-ink">
                                Credits students must plan from this basket
                            </label>
                            <input
                                id="basket-credits"
                                type="number"
                                inputMode="numeric"
                                min={1}
                                value={values.requiredCredits}
                                onChange={(event) => setField('requiredCredits', event.target.value)}
                                aria-invalid={errors.requiredCredits ? true : undefined}
                                aria-describedby={`basket-credits-hint${errors.requiredCredits ? ' basket-requiredCredits-error' : ''}`}
                                className={`${INPUT} sm:w-40`}
                            />
                            <p id="basket-credits-hint" className="mt-1 text-sm text-ink-muted">
                                Up to the credits of the courses you choose below.
                            </p>
                            <FieldError field="requiredCredits" errors={errors} />
                        </div>

                        <fieldset aria-describedby={errors.courseIds ? 'basket-courseIds-error' : undefined}>
                            <legend className="text-sm font-medium text-ink">Courses</legend>
                            <p className="mt-0.5 text-sm text-ink-muted">A course can count toward one basket only.</p>
                            <div className="relative mt-2">
                                <Search
                                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    placeholder="Search by code or title"
                                    aria-label="Search courses"
                                    autoComplete="off"
                                    className={`w-full min-h-11 rounded-xl border border-ink-subtle bg-surface pl-9 pr-3 text-base text-ink placeholder:text-ink-subtle ${FOCUS_RING}`}
                                />
                            </div>
                            <FieldError field="courseIds" errors={errors} />
                            <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
                                {visibleCourses.map((course) => {
                                    const holder = taken.get(course.id);
                                    const isChosen = values.courseIds.includes(course.id);
                                    return (
                                        <li key={course.id}>
                                            <label
                                                className={`flex min-h-11 items-center gap-3 px-3 py-2 ${
                                                    holder ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-surface-muted'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChosen}
                                                    disabled={holder !== undefined}
                                                    onChange={() => toggleCourse(course.id)}
                                                    className="h-5 w-5 shrink-0 accent-accent"
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-sm font-medium tabular-nums text-ink-muted">
                                                        <span className="tracking-wide text-ink">{course.code}</span>
                                                        {` · ${course.totalCredits} cr · ${COURSE_TYPE_LABELS[course.type]}`}
                                                    </span>
                                                    <span className="block text-base leading-snug text-ink">{course.title}</span>
                                                    {holder && <span className="block text-sm text-ink-muted">In {holder}</span>}
                                                </span>
                                            </label>
                                        </li>
                                    );
                                })}
                                {visibleCourses.length === 0 && (
                                    <li className="px-3 py-4 text-center text-base text-ink-muted">
                                        No courses match “{query.trim()}”.
                                    </li>
                                )}
                            </ul>
                        </fieldset>
                    </div>

                    <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
                        <p className="mb-3 text-sm tabular-nums text-ink-muted" aria-live="polite" data-testid="basket-selection">
                            {values.courseIds.length} {values.courseIds.length === 1 ? 'course' : 'courses'} chosen,{' '}
                            {chosenCredits} credits
                        </p>
                        {formError !== null && (
                            <p role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
                                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{formError}</span>
                            </p>
                        )}
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
                            >
                                {isSaving && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                                {isSaving ? 'Saving…' : basket ? 'Save changes' : 'Create basket'}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
