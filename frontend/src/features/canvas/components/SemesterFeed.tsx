import { useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CalendarCheck, ChevronRight, CircleAlert, CircleCheck, Lock, Plus, TriangleAlert } from 'lucide-react';
import { usePlannerStore, calculateSemesterCredits } from '@/core/store';
import { getProgram } from '@/data/mockCourses';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import { getCourseState, getSemesterLoad, lockedLabel } from '@/features/common/courseStatus';
import type { CourseState, SemesterLoad } from '@/features/common/courseStatus';
import type { Course, CourseType } from '@/types/curriculum';

const TYPE_LABELS: Record<CourseType, string> = {
    CORE: 'Core',
    ELECTIVE: 'Elective',
    CAPSTONE: 'Capstone',
    LAB: 'Lab',
};

const CARD_STYLES: Record<CourseState['kind'], string> = {
    planned: 'border-accent bg-accent-soft/40',
    available: 'border-line bg-surface',
    locked: 'border-line bg-surface-muted',
};

const LOAD_STATUS: Record<SemesterLoad, { label: string; icon: LucideIcon; chip: string }> = {
    light: { label: 'Light load', icon: CircleAlert, chip: 'bg-warning-soft text-warning' },
    good: { label: 'Good load', icon: CircleCheck, chip: 'bg-success-soft text-success' },
    heavy: { label: 'Heavy load', icon: TriangleAlert, chip: 'bg-warning-soft text-warning' },
};

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

function stateLabel(state: CourseState): string | null {
    if (state.kind === 'planned') return 'Planned';
    if (state.kind === 'locked') return lockedLabel(state.missingCodes, state.creditDeficit);
    return null;
}

function loadAdvice(load: SemesterLoad, credits: number, minCredits: number, maxCredits: number): string | null {
    if (load === 'light') {
        return `This semester is a bit light (${credits} credits). Most students take ${minCredits}–${maxCredits}.`;
    }
    if (load === 'heavy') {
        return `This semester is a bit heavy (${credits} credits). Most students take ${minCredits}–${maxCredits}.`;
    }
    return null;
}

interface CourseCardProps {
    course: Course;
    state: CourseState;
    isSelected: boolean;
    onOpen: (course: Course) => void;
    onToggleElective: (courseId: string) => void;
}

function CourseCard({ course, state, isSelected, onOpen, onToggleElective }: CourseCardProps) {
    const label = stateLabel(state);
    const typeLabel = TYPE_LABELS[course.type] ?? TYPE_LABELS.CORE;

    return (
        <div
            id={`course-${course.id}`}
            role="article"
            tabIndex={0}
            aria-label={`${course.code}: ${course.title}, ${course.totalCredits} credits, ${typeLabel}${label ? `, ${label}` : ''}`}
            onClick={() => onOpen(course)}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpen(course);
                }
            }}
            data-state={state.kind}
            className={`flex cursor-pointer flex-col gap-2 rounded-2xl border p-4 shadow-sm transition-colors hover:border-accent ${FOCUS_RING} ${CARD_STYLES[state.kind]}`}
        >
            <div className="flex items-baseline justify-between gap-2 text-sm font-medium tabular-nums">
                <span className="tracking-wide text-ink">{course.code}</span>
                <span className="shrink-0 text-ink-muted">
                    {course.totalCredits} credits · {typeLabel}
                </span>
            </div>

            <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ink">{course.title}</h3>

            <div className="mt-auto flex min-h-11 flex-wrap items-center justify-between gap-2">
                {state.kind === 'locked' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-sm font-medium text-ink-muted">
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        {label}
                    </span>
                )}

                {course.type === 'ELECTIVE' ? (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleElective(course.id);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        aria-pressed={isSelected}
                        title={isSelected ? `Remove ${course.code} from plan` : `Add ${course.code} to plan`}
                        className={`ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors ${FOCUS_RING} ${
                            isSelected
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'border-line bg-surface text-ink hover:bg-surface-muted'
                        }`}
                    >
                        {isSelected ? (
                            <>
                                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                                <span>Planned</span>
                            </>
                        ) : (
                            <>
                                <Plus className="h-4 w-4" aria-hidden="true" />
                                <span>Add to plan</span>
                            </>
                        )}
                    </button>
                ) : (
                    <ChevronRight className="ml-auto h-5 w-5 text-ink-subtle" aria-hidden="true" />
                )}
            </div>
        </div>
    );
}

export function SemesterFeed() {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const toggleElective = usePlannerStore((state) => state.toggleElective);
    const openCourseDrawer = usePlannerStore((state) => state.openCourseDrawer);

    const activeCourses = useProgramCourses(activeProgramId);
    const program = getProgram(activeProgramId);
    const semesterIndexes = useMemo(
        () => Array.from({ length: program.semestersCount }, (_, i) => i + 1),
        [program.semestersCount]
    );

    const coursesBySemester = useMemo(() => {
        const buckets = new Map<number, Course[]>();
        for (const course of activeCourses) {
            const bucket = buckets.get(course.recommendedSemester) ?? [];
            bucket.push(course);
            buckets.set(course.recommendedSemester, bucket);
        }
        return buckets;
    }, [activeCourses]);

    return (
        <div className="h-full w-full overflow-y-auto overscroll-contain scroll-smooth bg-canvas font-sans text-ink">
            <nav
                aria-label="Jump to semester"
                className="sticky top-0 z-20 flex h-15 items-center gap-3 border-b border-line bg-canvas px-4 sm:px-6 lg:px-8"
            >
                <span className="hidden shrink-0 text-sm font-medium text-ink-muted sm:inline">Jump to</span>
                <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
                    {semesterIndexes.map((semesterIndex) => (
                        <a
                            key={semesterIndex}
                            href={`#semester-${semesterIndex}`}
                            aria-label={`Semester ${semesterIndex}`}
                            className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface px-3 text-sm font-medium tabular-nums text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        >
                            S{semesterIndex}
                        </a>
                    ))}
                </div>
            </nav>

            <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 lg:px-8">
                {semesterIndexes.map((semesterIndex) => {
                    const courses = coursesBySemester.get(semesterIndex) ?? [];
                    const credits = calculateSemesterCredits(semesterIndex, activeCourses, selectedElectiveIds);
                    const load = getSemesterLoad(credits, program.minCreditsPerSemester, program.maxCreditsPerSemester);
                    const loadStatus = LOAD_STATUS[load];
                    const LoadIcon = loadStatus.icon;
                    const advice = loadAdvice(load, credits, program.minCreditsPerSemester, program.maxCreditsPerSemester);

                    return (
                        <section
                            key={semesterIndex}
                            id={`semester-${semesterIndex}`}
                            aria-labelledby={`semester-${semesterIndex}-title`}
                            className="scroll-mt-15"
                        >
                            <header
                                className="sticky top-15 z-10 -mx-4 flex items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
                                data-testid={`semester-header-${semesterIndex}`}
                            >
                                <div className="min-w-0">
                                    <h2
                                        id={`semester-${semesterIndex}-title`}
                                        className="font-display text-lg font-semibold leading-tight text-ink"
                                    >
                                        Semester {semesterIndex}
                                    </h2>
                                    <p className="text-sm tabular-nums text-ink-muted">
                                        {credits} credits · {courses.length} {courses.length === 1 ? 'course' : 'courses'}
                                    </p>
                                </div>
                                <span
                                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${loadStatus.chip}`}
                                    data-load={load}
                                >
                                    <LoadIcon className="h-4 w-4" aria-hidden="true" />
                                    {loadStatus.label}
                                </span>
                            </header>

                            {advice && <p className="pt-3 text-sm text-ink-muted">{advice}</p>}

                            {courses.length === 0 ? (
                                <p className="pt-3 text-base text-ink-muted">No courses in this semester.</p>
                            ) : (
                                <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                    {courses.map((course) => (
                                        <CourseCard
                                            key={course.id}
                                            course={course}
                                            state={getCourseState(course, activeCourses, selectedElectiveIds)}
                                            isSelected={selectedElectiveIds.includes(course.id)}
                                            onOpen={openCourseDrawer}
                                            onToggleElective={toggleElective}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
