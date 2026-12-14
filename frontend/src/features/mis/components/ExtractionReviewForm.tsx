import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ArrowLeft, CircleAlert, CircleCheck, Loader2, Plus, Quote, Trash2, TriangleAlert, X } from 'lucide-react';
import type { RuleIssue } from '@/core/algorithms/ast_evaluator';
import { MIS_UPLOADS_HASH } from '@/core/hashRoute';
import { useProgram, useProgramCatalogStore } from '@/core/programCatalog';
import { AVAILABLE_PROGRAMS } from '@/data/mockCourses';
import { AstVisualEditor } from '@/features/admin/components/AstVisualEditor';
import { COURSE_TYPES, COURSE_TYPE_LABELS } from '@/core/courseTypes';
import { MAX_CREDITS, MIN_CREDITS, SEMESTER_COUNT, resizeDistribution } from '@/features/admin/utils/courseForm';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { commitExtractionJob } from '@/features/mis/api/extraction';
import { ConfidenceBadge } from '@/features/mis/components/ConfidenceBadge';
import { useUploadQueueStore } from '@/features/mis/store/uploadQueueStore';
import {
    extractionHints,
    fieldConfidence,
    fieldsToCheck,
    mapCommitValidationDetail,
    normalizeCourseCode,
    prepareCommit,
    reviewFormFromExtraction,
    reviewRuleIssues,
} from '@/features/mis/utils/reviewForm';
import type {
    ConfidenceBand,
    ExtractionCommitRequest,
    ReviewFormErrors,
    ReviewFormField,
    ReviewFormValues,
    ReviewedField,
} from '@/features/mis/utils/reviewForm';
import type { ExtractionJob } from '@/features/mis/utils/uploadRules';

const SEMESTERS = Array.from({ length: SEMESTER_COUNT }, (_, index) => index + 1);

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const CONTROL_CLASS = `w-full min-h-11 rounded-xl border bg-surface px-3 text-base text-ink ${FOCUS_RING}`;
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;
const PRIMARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;

const controlId = (field: ReviewFormField | 'contactHours') => `review-${field}`;
const errorId = (id: string) => `${id}-error`;
const confidenceId = (id: string) => `${id}-confidence`;

const FLAG_CLASSES: Record<ConfidenceBand, string> = {
    high: 'border-transparent',
    check: 'border-warning/40',
    low: 'border-warning',
};

interface FieldShellProps {
    id: string;
    label: string;
    /** Omitted for fields the extractor does not score, such as the program. */
    band?: ConfidenceBand;
    /** Groups of controls are labelled by a heading instead of a `<label>`. */
    group?: boolean;
    hint?: ReactNode;
    error?: string;
    children: ReactNode;
}

/** One reviewed field: label, confidence badge, hint, control and error. Unsure fields get a warning edge. */
function FieldShell({ id, label, band, group = false, hint, error, children }: FieldShellProps) {
    const Wrapper = group ? 'section' : 'div';
    return (
        <Wrapper
            aria-labelledby={group ? `${id}-label` : undefined}
            data-confidence={band}
            data-testid={`review-field-${id.replace(/^review-/, '')}`}
            className={`border-l-4 pl-3 ${FLAG_CLASSES[band ?? 'high']}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                {group ? (
                    <h3 id={`${id}-label`} className="text-base font-semibold text-ink">
                        {label}
                    </h3>
                ) : (
                    <label htmlFor={id} className="text-sm font-medium text-ink">
                        {label}
                    </label>
                )}
                {band && <ConfidenceBadge band={band} id={confidenceId(id)} />}
            </div>
            {hint && <div className="mt-0.5 text-sm text-ink-muted">{hint}</div>}
            <div className="mt-2">{children}</div>
            {error && (
                <p id={errorId(id)} className="mt-1 flex items-start gap-1.5 text-sm text-danger">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </p>
            )}
        </Wrapper>
    );
}

type Banner = { message: string; tone: 'danger' | 'warning'; alreadyCommitted?: boolean };

export interface CommittedReview {
    job: ExtractionJob;
    course: AdminCourse;
    programId: string;
}

interface ExtractionReviewFormProps {
    job: ExtractionJob;
    onCommitted: (result: CommittedReview) => void;
}

/**
 * The reviewer's copy of an extraction (CF-215): every field prefilled and editable, with the
 * extractor's confidence beside it, committed to the catalog in one confirmed step.
 */
export function ExtractionReviewForm({ job, onCommitted }: ExtractionReviewFormProps) {
    const [values, setValues] = useState<ReviewFormValues>(() =>
        reviewFormFromExtraction(job.extractedData, AVAILABLE_PROGRAMS)
    );
    const [errors, setErrors] = useState<ReviewFormErrors>({});
    const [serverRuleIssues, setServerRuleIssues] = useState<RuleIssue[]>([]);
    const [banner, setBanner] = useState<Banner | null>(null);
    const [phase, setPhase] = useState<'editing' | 'confirming' | 'committing'>('editing');
    const [pendingRequest, setPendingRequest] = useState<ExtractionCommitRequest | null>(null);
    const [attempt, setAttempt] = useState(0);
    const formRef = useRef<HTMLFormElement>(null);
    const confirmRef = useRef<HTMLButtonElement>(null);

    const scores = job.confidenceScores;
    const hints = useMemo(() => extractionHints(job.extractedData), [job.extractedData]);
    const reviewProgramCourses = useProgram(values.programId).courses;
    const loadProgram = useProgramCatalogStore((state) => state.loadProgram);
    const catalog = useMemo(
        () => (values.programId === '' ? [] : reviewProgramCourses),
        [values.programId, reviewProgramCourses]
    );
    const catalogIds = useMemo(() => new Set(catalog.map((course) => course.id)), [catalog]);
    const courseCodes = useMemo(() => new Map(catalog.map((course) => [course.id, course.code])), [catalog]);
    const code = normalizeCourseCode(values.code);
    const existingCourse = catalog.find((course) => course.id === code);
    const programName = AVAILABLE_PROGRAMS.find((program) => program.id === values.programId)?.name ?? null;
    const duration = Number(values.durationSemesters);
    const start = Number(values.recommendedSemester);
    const toCheck = fieldsToCheck(scores, { multiSemester: duration > 1 });

    const ruleIssues = useMemo(
        () => [
            ...(values.programId === '' ? [] : reviewRuleIssues(values.prerequisiteRule, code, catalogIds)),
            ...serverRuleIssues,
        ],
        [values.programId, values.prerequisiteRule, code, catalogIds, serverRuleIssues]
    );
    const corequisiteOptions = catalog.filter((course) => course.id !== code && !values.corequisites.includes(course.id));

    // Check references against the live catalog, so courses that exist only in the database are known.
    useEffect(() => {
        if (values.programId !== '') void loadProgram(values.programId);
    }, [values.programId, loadProgram]);

    useEffect(() => {
        if (attempt === 0) return;
        const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="group"].border-danger');
        firstInvalid?.focus({ preventScroll: true });
        firstInvalid?.scrollIntoView?.({ block: 'center' });
    }, [attempt]);

    useEffect(() => {
        if (phase === 'confirming') confirmRef.current?.focus();
    }, [phase]);

    const band = (field: ReviewedField) => fieldConfidence(field, scores);

    const setField = <K extends ReviewFormField>(field: K, value: ReviewFormValues[K]) => {
        setValues((current) => ({ ...current, [field]: value }));
        if (phase === 'confirming') setPhase('editing');
    };

    const updateListItem = (field: 'syllabusObjectives' | 'distributionCredits', index: number, value: string) =>
        setField(
            field,
            values[field].map((item, itemIndex) => (itemIndex === index ? value : item))
        );

    const controlProps = (field: ReviewFormField, scored: ReviewedField | null, extraClass = '') => {
        const id = controlId(field);
        const invalid = errors[field] !== undefined;
        const describedBy = [scored ? confidenceId(id) : null, invalid ? errorId(id) : null].filter(Boolean).join(' ');
        return {
            id,
            'aria-invalid': invalid,
            'aria-describedby': describedBy === '' ? undefined : describedBy,
            className: `${CONTROL_CLASS} ${invalid ? 'border-danger' : 'border-ink-subtle'} ${extraClass}`,
        };
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (phase === 'committing') return;
        const preparation = prepareCommit(values, catalogIds);
        if (!preparation.ok) {
            setErrors(preparation.errors);
            setBanner({ message: 'Check the highlighted fields.', tone: 'danger' });
            setAttempt((count) => count + 1);
            return;
        }
        setErrors({});
        setBanner(null);
        setPendingRequest(preparation.request);
        setPhase('confirming');
    };

    const handleConfirm = async () => {
        if (pendingRequest === null || phase === 'committing') return;
        setPhase('committing');
        const result = await commitExtractionJob(job.jobId, pendingRequest);
        if (result.ok) {
            useUploadQueueStore.getState().mergeJobs([result.job]);
            onCommitted({ job: result.job, course: result.course, programId: pendingRequest.programId });
            return;
        }
        setPhase('editing');
        switch (result.kind) {
            case 'invalid': {
                const mapped = mapCommitValidationDetail(result.detail);
                setErrors(mapped.fieldErrors);
                setServerRuleIssues(mapped.ruleIssues);
                setBanner({ message: mapped.formError ?? 'Check the highlighted fields.', tone: 'danger' });
                setAttempt((count) => count + 1);
                break;
            }
            case 'conflict':
                setBanner(
                    result.alreadyCommitted
                        ? { message: 'This syllabus was already committed, so nothing was changed.', tone: 'warning', alreadyCommitted: true }
                        : { message: `${result.message} Nothing was saved.`, tone: 'warning' }
                );
                break;
            case 'failed':
                setBanner({ message: result.message, tone: 'danger' });
                break;
        }
    };

    return (
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6" aria-labelledby="review-form-heading">
            <h2 id="review-form-heading" className="sr-only">
                Extracted course details
            </h2>

            {toCheck.length > 0 ? (
                <div className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4" data-testid="review-check-summary">
                    <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
                    <div>
                        <p className="font-semibold text-warning">
                            {toCheck.length === 1 ? '1 field needs checking' : `${toCheck.length} fields need checking`}
                        </p>
                        <p className="mt-0.5 text-sm text-ink">
                            Compare these with the document: {toCheck.map((entry) => entry.label).join(', ')}.
                        </p>
                    </div>
                </div>
            ) : (
                <div className="flex items-start gap-3 rounded-2xl bg-success-soft p-4" data-testid="review-check-summary">
                    <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    <p className="text-sm text-ink">
                        Every field was read with high confidence. Give them a quick look before you commit.
                    </p>
                </div>
            )}

            <div className="space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <FieldShell id={controlId('programId')} label="Program" hint="The degree program this course belongs to." error={errors.programId}>
                    <select
                        value={values.programId}
                        onChange={(event) => setField('programId', event.target.value)}
                        {...controlProps('programId', null)}
                    >
                        <option value="">Choose a program…</option>
                        {AVAILABLE_PROGRAMS.map((program) => (
                            <option key={program.id} value={program.id}>
                                {program.name}
                            </option>
                        ))}
                    </select>
                </FieldShell>

                <FieldShell
                    id={controlId('code')}
                    label="Course code"
                    band={band('code')}
                    hint={
                        existingCourse && programName
                            ? `${existingCourse.code} is already in ${programName}. Committing replaces its details.`
                            : 'A new code adds a new course. Codes are permanent once committed.'
                    }
                    error={errors.code}
                >
                    <input
                        type="text"
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        value={values.code}
                        onChange={(event) => setField('code', event.target.value)}
                        {...controlProps('code', 'code', 'font-medium tracking-wide')}
                    />
                </FieldShell>

                <FieldShell id={controlId('title')} label="Title" band={band('title')} error={errors.title}>
                    <input
                        type="text"
                        value={values.title}
                        onChange={(event) => setField('title', event.target.value)}
                        {...controlProps('title', 'title')}
                    />
                </FieldShell>

                <FieldShell id={controlId('description')} label="Description" band={band('description')} error={errors.description}>
                    <textarea
                        rows={5}
                        value={values.description}
                        onChange={(event) => setField('description', event.target.value)}
                        {...controlProps('description', 'description', 'py-2')}
                    />
                </FieldShell>
            </div>

            <div className="space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FieldShell
                        id={controlId('totalCredits')}
                        label="Total credits"
                        band={band('totalCredits')}
                        hint={`${MIN_CREDITS} to ${MAX_CREDITS}`}
                        error={errors.totalCredits}
                    >
                        <input
                            type="number"
                            inputMode="numeric"
                            min={MIN_CREDITS}
                            max={MAX_CREDITS}
                            value={values.totalCredits}
                            onChange={(event) => setField('totalCredits', event.target.value)}
                            {...controlProps('totalCredits', 'totalCredits')}
                        />
                    </FieldShell>

                    <FieldShell id={controlId('type')} label="Course type" band={band('type')} error={errors.type}>
                        <select
                            value={values.type}
                            onChange={(event) => setField('type', COURSE_TYPES.find((type) => type === event.target.value) ?? '')}
                            {...controlProps('type', 'type')}
                        >
                            {values.type === '' && <option value="">Choose a type…</option>}
                            {COURSE_TYPES.map((type) => (
                                <option key={type} value={type}>
                                    {COURSE_TYPE_LABELS[type]}
                                </option>
                            ))}
                        </select>
                    </FieldShell>

                    <FieldShell
                        id={controlId('recommendedSemester')}
                        label="Recommended semester"
                        band={band('recommendedSemester')}
                        error={errors.recommendedSemester}
                    >
                        <select
                            value={values.recommendedSemester}
                            onChange={(event) => setField('recommendedSemester', event.target.value)}
                            {...controlProps('recommendedSemester', 'recommendedSemester')}
                        >
                            {values.recommendedSemester === '' && <option value="">Choose a semester…</option>}
                            {SEMESTERS.map((semester) => (
                                <option key={semester} value={String(semester)}>
                                    Semester {semester}
                                </option>
                            ))}
                        </select>
                    </FieldShell>

                    <FieldShell id={controlId('durationSemesters')} label="Duration" band={band('durationSemesters')} error={errors.durationSemesters}>
                        <select
                            value={values.durationSemesters}
                            onChange={(event) => {
                                setValues((current) => ({
                                    ...current,
                                    durationSemesters: event.target.value,
                                    distributionCredits: resizeDistribution(current.distributionCredits, Number(event.target.value)),
                                }));
                                if (phase === 'confirming') setPhase('editing');
                            }}
                            {...controlProps('durationSemesters', 'durationSemesters')}
                        >
                            {SEMESTERS.map((semesters) => (
                                <option key={semesters} value={String(semesters)}>
                                    {semesters} semester{semesters === 1 ? '' : 's'}
                                </option>
                            ))}
                        </select>
                    </FieldShell>
                </div>

                {duration > 1 && (
                    <FieldShell
                        id={controlId('distributionCredits')}
                        label="Credit split"
                        band={band('distributionCredits')}
                        group
                        hint="How the total credits count toward each semester the course runs."
                        error={errors.distributionCredits}
                    >
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {values.distributionCredits.map((credits, offset) => (
                                <div key={offset}>
                                    <label htmlFor={`review-distribution-${offset}`} className="block text-sm font-medium text-ink">
                                        {Number.isInteger(start) && start > 0 ? `Semester ${start + offset}` : `Semester ${offset + 1} of ${duration}`}
                                    </label>
                                    <input
                                        id={`review-distribution-${offset}`}
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={credits}
                                        onChange={(event) => updateListItem('distributionCredits', offset, event.target.value)}
                                        aria-invalid={errors.distributionCredits !== undefined}
                                        aria-describedby={errors.distributionCredits ? errorId(controlId('distributionCredits')) : undefined}
                                        className={`${CONTROL_CLASS} mt-1 ${errors.distributionCredits ? 'border-danger' : 'border-ink-subtle'}`}
                                    />
                                </div>
                            ))}
                        </div>
                    </FieldShell>
                )}

                <FieldShell
                    id={controlId('contactHours')}
                    label="Contact hours"
                    band={band('contactHours')}
                    group
                    hint={
                        hints.totalSemesterHours === null
                            ? 'Hours per semester, not per week.'
                            : `Hours per semester, not per week. The syllabus states ${hints.totalSemesterHours} hours in total.`
                    }
                    error={errors.lectureHours ?? errors.labHours ?? errors.tutorialHours}
                >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {(
                            [
                                ['lectureHours', 'Lecture'],
                                ['labHours', 'Lab'],
                                ['tutorialHours', 'Tutorial'],
                            ] as const
                        ).map(([field, label]) => (
                            <div key={field}>
                                <label htmlFor={controlId(field)} className="block text-sm font-medium text-ink">
                                    {label}
                                </label>
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={values[field]}
                                    onChange={(event) => setField(field, event.target.value)}
                                    {...controlProps(field, null, 'mt-1')}
                                    aria-describedby={errors[field] ? errorId(controlId('contactHours')) : undefined}
                                />
                            </div>
                        ))}
                    </div>
                </FieldShell>
            </div>

            <div className="space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <FieldShell
                    id={controlId('prerequisiteRule')}
                    label="Prerequisites"
                    band={band('prerequisiteRule')}
                    group
                    error={errors.prerequisiteRule}
                >
                    <div className="space-y-3">
                        {hints.prerequisiteText === null ? (
                            <p className="text-sm text-ink-muted">The syllabus doesn't state any prerequisites.</p>
                        ) : (
                            <figure className="rounded-xl bg-surface-muted p-3" data-testid="review-prerequisite-text">
                                <figcaption className="flex items-center gap-1.5 text-sm font-medium text-ink-muted">
                                    <Quote className="h-4 w-4" aria-hidden="true" />
                                    The syllabus says
                                </figcaption>
                                <blockquote className="mt-1 break-words text-base text-ink">{hints.prerequisiteText}</blockquote>
                            </figure>
                        )}
                        {values.programId === '' && (
                            <p className="text-sm text-ink-muted">Choose a program to check these courses against its catalog.</p>
                        )}
                        <AstVisualEditor
                            value={values.prerequisiteRule}
                            onChange={(rule) => {
                                setField('prerequisiteRule', rule);
                                setServerRuleIssues([]);
                            }}
                            courseId={code}
                            catalog={catalog}
                            issues={ruleIssues}
                        />
                    </div>
                </FieldShell>

                <FieldShell
                    id={controlId('corequisites')}
                    label="Corequisites"
                    band={band('corequisites')}
                    group
                    hint="Courses that must be taken in the same semester."
                    error={errors.corequisites}
                >
                    <div className="space-y-2">
                        {values.corequisites.length > 0 && (
                            <ul className="flex flex-wrap gap-2">
                                {values.corequisites.map((id) => (
                                    <li key={id}>
                                        <button
                                            type="button"
                                            onClick={() => setField('corequisites', values.corequisites.filter((existing) => existing !== id))}
                                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface-muted px-4 text-sm font-medium tracking-wide text-ink hover:bg-line ${FOCUS_RING}`}
                                            aria-label={`Remove corequisite ${courseCodes.get(id) ?? id}`}
                                        >
                                            {courseCodes.get(id) ?? id}
                                            <X className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <label htmlFor={controlId('corequisites')} className="sr-only">
                            Add a corequisite
                        </label>
                        <select
                            value=""
                            disabled={values.programId === ''}
                            onChange={(event) => {
                                if (event.target.value !== '') setField('corequisites', [...values.corequisites, event.target.value]);
                            }}
                            {...controlProps('corequisites', 'corequisites', 'disabled:bg-surface-muted disabled:text-ink-muted')}
                        >
                            <option value="">{values.programId === '' ? 'Choose a program first' : 'Add a corequisite…'}</option>
                            {corequisiteOptions.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.code} · {option.title}
                                </option>
                            ))}
                        </select>
                    </div>
                </FieldShell>

                <FieldShell
                    id={controlId('syllabusObjectives')}
                    label="Syllabus objectives"
                    band={band('syllabusObjectives')}
                    group
                    error={errors.syllabusObjectives}
                >
                    <div className="space-y-2">
                        {values.syllabusObjectives.length === 0 && (
                            <p className="text-sm text-ink-muted">No objectives found. Add them from the document if it lists any.</p>
                        )}
                        <ol className="space-y-2">
                            {values.syllabusObjectives.map((objective, index) => (
                                <li key={index} className="flex items-center gap-2">
                                    <label htmlFor={`review-objective-${index}`} className="sr-only">
                                        Objective {index + 1}
                                    </label>
                                    <input
                                        id={`review-objective-${index}`}
                                        type="text"
                                        value={objective}
                                        onChange={(event) => updateListItem('syllabusObjectives', index, event.target.value)}
                                        className={`${CONTROL_CLASS} border-ink-subtle`}
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setField(
                                                'syllabusObjectives',
                                                values.syllabusObjectives.filter((_, itemIndex) => itemIndex !== index)
                                            )
                                        }
                                        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`}
                                        aria-label={`Remove objective ${index + 1}`}
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ol>
                        <button
                            type="button"
                            onClick={() => setField('syllabusObjectives', [...values.syllabusObjectives, ''])}
                            className={SECONDARY_BUTTON}
                        >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Add objective
                        </button>
                    </div>
                </FieldShell>
            </div>

            <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-sm sm:mx-0 sm:rounded-2xl sm:border">
                {banner !== null && (
                    <div
                        role="alert"
                        className={`mb-3 flex items-start gap-2 rounded-xl p-3 text-sm ${
                            banner.tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning'
                        }`}
                    >
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <div className="space-y-2">
                            <p>{banner.message}</p>
                            {banner.alreadyCommitted && (
                                <a href={MIS_UPLOADS_HASH} className={`${SECONDARY_BUTTON} text-ink`}>
                                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                    Back to uploads
                                </a>
                            )}
                        </div>
                    </div>
                )}

                {phase === 'editing' ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-ink-muted">Nothing reaches the catalog until you commit.</p>
                        <button type="submit" className={PRIMARY_BUTTON}>
                            Commit to catalog
                        </button>
                    </div>
                ) : (
                    <div role="group" aria-labelledby="review-confirm-text" className="space-y-3">
                        <p id="review-confirm-text" className="text-base text-ink">
                            Commit <span className="font-medium tracking-wide">{pendingRequest?.code}</span> ·{' '}
                            {pendingRequest?.title} to {programName}?{' '}
                            {existingCourse
                                ? 'This replaces the details of the course already in the catalog.'
                                : 'This adds a new course to the catalog.'}
                        </p>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={() => setPhase('editing')}
                                disabled={phase === 'committing'}
                                className={SECONDARY_BUTTON}
                            >
                                Keep editing
                            </button>
                            <button
                                ref={confirmRef}
                                type="button"
                                onClick={() => void handleConfirm()}
                                disabled={phase === 'committing'}
                                className={PRIMARY_BUTTON}
                            >
                                {phase === 'committing' && (
                                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                )}
                                {phase === 'committing' ? 'Committing…' : 'Yes, commit'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </form>
    );
}
