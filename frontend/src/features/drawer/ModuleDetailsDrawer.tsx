import { useEffect, useMemo, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { ArrowRight, CalendarCheck, CircleCheck, Lock, Plus, X } from 'lucide-react';

import {
    evaluatePlannedPrerequisite,
    formatPrerequisiteRule,
} from '@/core/algorithms/ast_evaluator';
import { isElective } from '@/core/courseTypes';
import { useProgram } from '@/core/programCatalog';
import { extractPrerequisiteCourseIds } from '@/core/layout';
import { usePlannerStore } from '@/core/store';
import { EditCourseButton } from '@/features/admin/components/EditCourseButton';
import { EditPrerequisitesButton } from '@/features/admin/components/EditPrerequisitesButton';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import { getCourseState, getUnlockedCourses, lockedLabel, unlockAdvice } from '@/features/common/courseStatus';
import { useDialogFocus } from '@/features/common/useDialogFocus';
import { useMediaQuery } from '@/features/common/useMediaQuery';
import type { Course, CourseType } from '@/types/curriculum';

const TYPE_LABELS: Record<CourseType, string> = {
    CORE: 'Core course',
    TECHNICAL_ELECTIVE: 'Technical elective',
    GENERAL_ELECTIVE: 'General elective',
    CAPSTONE: 'Capstone project',
    LAB: 'Lab',
};

// A downward drag on the sheet header longer than this closes the sheet.
const SWIPE_CLOSE_DISTANCE_PX = 80;

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const CHIP_BUTTON = `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors ${FOCUS_RING}`;

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-3">
            <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
            {children}
        </section>
    );
}

export function ModuleDetailsDrawer() {
    const isDrawerOpen = usePlannerStore((state) => state.isDrawerOpen);
    const inspectedSnapshot = usePlannerStore((state) => state.inspectedCourse);
    const closeCourseDrawer = usePlannerStore((state) => state.closeCourseDrawer);
    const openCourseDrawer = usePlannerStore((state) => state.openCourseDrawer);

    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const toggleElective = usePlannerStore((state) => state.toggleElective);

    const activeCourses = useProgramCourses(activeProgramId);
    const baskets = useProgram(activeProgramId).baskets;
    // The store holds the course as it was when opened; show the catalog's current version so an admin edit appears immediately.
    const inspectedCourse = useMemo(
        () =>
            inspectedSnapshot &&
            (activeCourses.find((course) => course.id === inspectedSnapshot.id) ?? inspectedSnapshot),
        [inspectedSnapshot, activeCourses]
    );

    const sheetRef = useRef<HTMLElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const dragStartY = useRef<number | null>(null);
    const isSidePanel = useMediaQuery('(min-width: 768px)');
    const { onKeyDown } = useDialogFocus(isDrawerOpen, sheetRef, closeButtonRef);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isDrawerOpen) {
                closeCourseDrawer();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isDrawerOpen, closeCourseDrawer]);

    // Jumping to a prerequisite or unlocked course starts reading from the top again.
    const inspectedCourseId = inspectedCourse?.id;
    useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [inspectedCourseId]);

    const prereqEval = useMemo(() => {
        if (!inspectedCourse) return null;
        return evaluatePlannedPrerequisite(inspectedCourse, activeCourses, selectedElectiveIds);
    }, [inspectedCourse, activeCourses, selectedElectiveIds]);

    const prereqCourseIds = useMemo(() => {
        if (!inspectedCourse) return [];
        return extractPrerequisiteCourseIds(inspectedCourse.prerequisiteRule);
    }, [inspectedCourse]);

    const unlockedCourses = useMemo(() => {
        if (!inspectedCourse) return [];
        return getUnlockedCourses(inspectedCourse, activeCourses);
    }, [inspectedCourse, activeCourses]);

    if (!inspectedCourse) {
        return null;
    }

    const findCourse = (idOrCode: string): Course | undefined =>
        activeCourses.find((course) => course.id === idOrCode || course.code === idOrCode);

    const courseState = getCourseState(inspectedCourse, activeCourses, selectedElectiveIds);
    const isSelectedElective = selectedElectiveIds.includes(inspectedCourse.id);
    const isCourseElective = isElective(inspectedCourse);
    const isMultiSemester = (inspectedCourse.durationSemesters ?? 1) > 1;
    const typeLabel = TYPE_LABELS[inspectedCourse.type] ?? TYPE_LABELS.CORE;
    const basket = baskets.find((candidate) => candidate.courseIds.includes(inspectedCourse.id));
    const formattedRule = formatPrerequisiteRule(inspectedCourse.prerequisiteRule);
    const hasComplexLogic = formattedRule.includes('AND') || formattedRule.includes('OR') || formattedRule.includes('Credits');

    const handleDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (isSidePanel || (e.pointerType === 'mouse' && e.button !== 0)) return;
        dragStartY.current = e.clientY;
    };

    const handleDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
        const sheet = sheetRef.current;
        if (dragStartY.current === null || !sheet) return;
        // Capture only once the finger moves, so a plain tap still clicks the close or edit button.
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.setPointerCapture?.(e.pointerId);
        sheet.style.transition = 'none';
        sheet.style.transform = `translateY(${Math.max(0, e.clientY - dragStartY.current)}px)`;
    };

    const handleDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (dragStartY.current === null) return;
        const distance = e.clientY - dragStartY.current;
        dragStartY.current = null;
        if (sheetRef.current) {
            sheetRef.current.style.transition = '';
            sheetRef.current.style.transform = '';
        }
        if (distance > SWIPE_CLOSE_DISTANCE_PX) closeCourseDrawer();
    };

    return (
        <>
            {/* Scrim for the phone bottom sheet; from md up the details sit beside the plan instead. */}
            <div
                className={`fixed inset-0 z-40 bg-ink/30 transition-opacity duration-250 ease-out md:hidden ${
                    isDrawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
                }`}
                onClick={closeCourseDrawer}
                data-testid="drawer-backdrop"
                aria-hidden="true"
            />

            <aside
                ref={sheetRef}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-2xl border-t border-line bg-surface font-sans text-ink shadow-lg outline-none transition-[transform,visibility] duration-250 ease-out motion-reduce:transition-none md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-full md:max-w-md md:rounded-none md:border-t-0 md:border-l ${
                    isDrawerOpen
                        ? 'pointer-events-auto translate-y-0 md:translate-x-0'
                        : 'pointer-events-none invisible translate-y-full md:translate-x-full md:translate-y-0'
                }`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="drawer-course-title"
                aria-hidden={!isDrawerOpen}
                data-testid="module-details-drawer"
            >
                <div
                    className="shrink-0 touch-none border-b border-line px-4 pt-2 pb-4 md:touch-auto md:px-6 md:pt-5"
                    onPointerDown={handleDragStart}
                    onPointerMove={handleDragMove}
                    onPointerUp={handleDragEnd}
                    onPointerCancel={handleDragEnd}
                    data-testid="drawer-drag-area"
                >
                    <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong md:hidden" aria-hidden="true" />
                    <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1 space-y-2">
                            <p className="text-sm font-medium tabular-nums text-ink-muted">
                                <span className="tracking-wide text-ink">{inspectedCourse.code}</span>
                                {' · '}
                                {inspectedCourse.totalCredits} Credits · Semester {inspectedCourse.recommendedSemester}
                            </p>
                            <h2 id="drawer-course-title" className="font-display text-xl font-bold leading-tight text-ink">
                                {inspectedCourse.title}
                            </h2>
                            <div className="flex flex-wrap items-center gap-2">
                                <span
                                    data-testid="drawer-mandatory-badge"
                                    className="inline-flex items-center rounded-full bg-surface-muted px-3 py-1 text-sm font-medium text-ink-muted"
                                >
                                    {typeLabel}
                                </span>
                                {courseState.kind === 'planned' && (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong">
                                        <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                                        Planned
                                    </span>
                                )}
                                {courseState.kind === 'locked' && (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-sm font-medium text-warning">
                                        <Lock className="h-4 w-4" aria-hidden="true" />
                                        {lockedLabel(courseState.missingCodes, courseState.creditDeficit)}
                                    </span>
                                )}
                            </div>
                            {basket && (
                                <p className="text-sm text-ink-muted" data-testid="drawer-basket">
                                    Counts toward <span className="font-medium text-ink">{basket.name}</span>
                                </p>
                            )}
                        </div>

                        <EditCourseButton course={inspectedCourse} placement="drawer" />

                        <button
                            ref={closeButtonRef}
                            type="button"
                            onClick={closeCourseDrawer}
                            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink ${FOCUS_RING}`}
                            title="Close (Esc)"
                            aria-label="Close course details"
                            data-testid="drawer-close-button"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div ref={bodyRef} className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5 md:px-6">
                    <Section title="About this course">
                        <p className="text-base leading-relaxed text-ink-muted">{inspectedCourse.description}</p>
                    </Section>

                    <Section title="What you need first">
                        {inspectedCourse.prerequisiteRule === null ? (
                            <p className="flex items-start gap-2 text-base text-ink-muted">
                                <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                                No prerequisites. You can take this whenever it's offered.
                            </p>
                        ) : prereqEval?.isSatisfied ? (
                            <p className="flex items-start gap-2 text-base text-ink">
                                <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                                All set. Everything it needs is in your plan.
                            </p>
                        ) : (
                            <p className="flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-base text-ink">
                                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
                                {unlockAdvice(
                                    courseState.kind === 'locked' ? courseState.missingCodes : [],
                                    prereqEval?.creditDeficit ?? 0
                                )}
                            </p>
                        )}

                        {inspectedCourse.prerequisiteRule !== null && hasComplexLogic && (
                            <p className="rounded-xl bg-surface-muted p-3 text-sm text-ink-muted">
                                <span className="font-medium text-ink">Rule: </span>
                                {formattedRule}
                            </p>
                        )}

                        {prereqCourseIds.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {prereqCourseIds.map((cid) => {
                                    const isMissing = prereqEval?.missingCourseIds.includes(cid) ?? false;
                                    const prereqCourse = findCourse(cid);
                                    const statusLabel = isMissing ? 'Not planned' : 'In plan';
                                    const chipStyle = isMissing
                                        ? 'border-transparent bg-warning-soft text-warning'
                                        : 'border-line bg-surface text-ink hover:bg-surface-muted';
                                    const content = (
                                        <>
                                            {isMissing ? (
                                                <Lock className="h-4 w-4" aria-hidden="true" />
                                            ) : (
                                                <CircleCheck className="h-4 w-4 text-success" aria-hidden="true" />
                                            )}
                                            <span className="tracking-wide">{prereqCourse?.code ?? cid}</span>
                                            <span className="font-normal">· {statusLabel}</span>
                                        </>
                                    );

                                    return prereqCourse ? (
                                        <button
                                            key={cid}
                                            type="button"
                                            onClick={() => openCourseDrawer(prereqCourse)}
                                            aria-label={`${prereqCourse.code}, ${statusLabel.toLowerCase()}. Show details`}
                                            className={`${CHIP_BUTTON} ${chipStyle}`}
                                        >
                                            {content}
                                        </button>
                                    ) : (
                                        <span key={cid} className={`${CHIP_BUTTON} ${chipStyle}`}>
                                            {content}
                                        </span>
                                    );
                                })}
                            </div>
                        )}

                        <EditPrerequisitesButton course={inspectedCourse} />
                    </Section>

                    {inspectedCourse.corequisites.length > 0 && (
                        <Section title="Take at the same time">
                            <p className="text-sm text-ink-muted">Register for these in the same semester:</p>
                            <div className="flex flex-wrap gap-2">
                                {inspectedCourse.corequisites.map((coreq) => (
                                    <span
                                        key={coreq}
                                        className="inline-flex items-center rounded-full bg-accent-soft px-3 py-1 text-sm font-medium tracking-wide text-accent-strong"
                                    >
                                        {coreq}
                                    </span>
                                ))}
                            </div>
                        </Section>
                    )}

                    <Section title="What it unlocks">
                        {unlockedCourses.length === 0 ? (
                            <p className="text-base text-ink-muted">No other course in your program needs this one.</p>
                        ) : (
                            <div className="flex flex-wrap gap-2" data-testid="drawer-unlocks">
                                {unlockedCourses.map((course) => (
                                    <button
                                        key={course.id}
                                        type="button"
                                        onClick={() => openCourseDrawer(course)}
                                        aria-label={`${course.code}: ${course.title}. Show details`}
                                        className={`${CHIP_BUTTON} border-line bg-surface text-ink hover:bg-surface-muted`}
                                    >
                                        <span className="tracking-wide">{course.code}</span>
                                        <ArrowRight className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
                                    </button>
                                ))}
                            </div>
                        )}
                    </Section>

                    {isMultiSemester && (
                        <Section title={`Runs across ${inspectedCourse.durationSemesters} semesters`}>
                            <ol className="space-y-2">
                                {inspectedCourse.creditDistribution.map((dist) => (
                                    <li
                                        key={dist.semesterIndex}
                                        className="flex items-center justify-between rounded-xl bg-surface-muted px-3 py-2 text-base tabular-nums"
                                    >
                                        <span className="font-medium text-ink">Semester {dist.semesterIndex}</span>
                                        <span className="text-ink-muted">{dist.creditsAllocated} Credits</span>
                                    </li>
                                ))}
                            </ol>
                        </Section>
                    )}

                    <Section title="Weekly contact hours">
                        <dl className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-xl bg-surface-muted p-3">
                                <dt className="text-sm text-ink-muted">Lectures</dt>
                                <dd className="text-base font-semibold tabular-nums text-ink">
                                    {inspectedCourse.type === 'LAB' ? '1 hr' : `${inspectedCourse.totalCredits} hrs`}
                                </dd>
                            </div>
                            <div className="rounded-xl bg-surface-muted p-3">
                                <dt className="text-sm text-ink-muted">Labs</dt>
                                <dd className="text-base font-semibold tabular-nums text-ink">
                                    {inspectedCourse.type === 'LAB' || inspectedCourse.type === 'CAPSTONE' ? '3 hrs' : '0 hrs'}
                                </dd>
                            </div>
                            <div className="rounded-xl bg-surface-muted p-3">
                                <dt className="text-sm text-ink-muted">Tutorials</dt>
                                <dd className="text-base font-semibold tabular-nums text-ink">1 hr</dd>
                            </div>
                        </dl>
                    </Section>
                </div>

                <div className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
                    {isCourseElective ? (
                        <button
                            type="button"
                            onClick={() => toggleElective(inspectedCourse.id)}
                            className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors ${FOCUS_RING} ${
                                isSelectedElective
                                    ? 'border border-line bg-surface text-ink hover:bg-surface-muted'
                                    : 'bg-accent text-white hover:bg-accent-strong'
                            }`}
                            data-testid="drawer-elective-toggle"
                        >
                            {isSelectedElective ? (
                                <>
                                    <X className="h-5 w-5" aria-hidden="true" />
                                    <span>Remove from plan</span>
                                </>
                            ) : (
                                <>
                                    <Plus className="h-5 w-5" aria-hidden="true" />
                                    <span>Add to plan</span>
                                </>
                            )}
                        </button>
                    ) : (
                        <p className="flex min-h-11 items-center gap-2 text-base text-ink-muted">
                            <CalendarCheck className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                            Required for your degree, so it's already in your plan.
                        </p>
                    )}
                </div>
            </aside>
        </>
    );
}
