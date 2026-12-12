import { useEffect, useMemo, useState } from 'react';
import { CircleAlert, Database, GitBranch, Loader2, Pencil, RotateCcw, Search, SearchX } from 'lucide-react';
import { AVAILABLE_PROGRAMS, getProgram } from '@/data/mockCourses';
import { fetchProgramCourses } from '@/features/admin/api/courses';
import { CatalogMaintenance } from '@/features/admin/components/CatalogMaintenance';
import { CourseEditorDialog } from '@/features/admin/components/CourseEditorModal';
import { PrerequisiteEditorDialog } from '@/features/admin/components/PrerequisiteEditorModal';
import { hasPermission, useAuthStore } from '@/features/admin/store/authStore';
import { COURSE_TYPE_LABELS } from '@/core/courseTypes';
import { adminCourseToCourse } from '@/features/admin/utils/courseForm';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { describePrerequisites, filterCourses, groupBySemester } from '@/features/admin/utils/courseList';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;

// One grid for the header and every row so columns line up on wide screens; narrower screens get cards.
const ROW_GRID =
    'xl:grid xl:grid-cols-[6.5rem_minmax(0,2fr)_5rem_5.5rem_minmax(0,1.5fr)_7rem_auto] xl:items-center xl:gap-4';

type CoursesState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; courses: AdminCourse[] };

type OpenEditor = { courseId: string; editor: 'details' | 'prerequisites' };

const updatedFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Administrator view of the course catalog stored in the database, with the course and rule editors. */
export function CoursesPage() {
    const [programId, setProgramId] = useState(AVAILABLE_PROGRAMS[0].id);
    const [query, setQuery] = useState('');
    const [coursesState, setCoursesState] = useState<CoursesState>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const [openEditor, setOpenEditor] = useState<OpenEditor | null>(null);
    const canEditPrerequisites = useAuthStore(hasPermission('prerequisites:write'));

    useEffect(() => {
        let isCurrent = true;
        void fetchProgramCourses(programId).then((result) => {
            if (!isCurrent) return;
            setCoursesState(
                result.ok ? { status: 'ready', courses: result.courses } : { status: 'error', message: result.message }
            );
        });
        return () => {
            isCurrent = false;
        };
    }, [programId, attempt]);

    const reload = () => {
        setCoursesState({ status: 'loading' });
        setAttempt((count) => count + 1);
    };

    const selectProgram = (nextProgramId: string) => {
        if (nextProgramId === programId) return;
        setProgramId(nextProgramId);
        setOpenEditor(null);
        setCoursesState({ status: 'loading' });
    };

    const replaceCourse = (saved: AdminCourse) =>
        setCoursesState((current) =>
            current.status === 'ready'
                ? { ...current, courses: current.courses.map((course) => (course.id === saved.id ? saved : course)) }
                : current
        );

    const addCourse = (added: AdminCourse) =>
        setCoursesState((current) =>
            current.status === 'ready' ? { ...current, courses: [...current.courses, added] } : current
        );

    const emptyProgram = () => {
        setOpenEditor(null);
        setCoursesState((current) => (current.status === 'ready' ? { ...current, courses: [] } : current));
    };

    const allCourses = coursesState.status === 'ready' ? coursesState.courses : null;
    const catalog = useMemo(() => (allCourses ?? []).map(adminCourseToCourse), [allCourses]);
    const matchingCourses = useMemo(() => filterCourses(allCourses ?? [], query), [allCourses, query]);
    const editingCourse = openEditor ? catalog.find((course) => course.id === openEditor.courseId) : undefined;
    const programName = getProgram(programId).name;

    return (
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <div>
                <h1 className="font-display text-2xl font-bold">Courses</h1>
                <p className="mt-1 max-w-prose text-base text-ink-muted">
                    The catalog as stored in the CourseFlow database. Every save is checked by the server before it
                    is kept.
                </p>
            </div>

            <div className="flex flex-col gap-3 md:flex-row md:items-end">
                <div role="group" aria-labelledby="program-switcher-label">
                    <p id="program-switcher-label" className="text-sm font-medium text-ink">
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
                <div className="md:ml-auto md:w-80">
                    <label htmlFor="course-search" className="block text-sm font-medium text-ink">
                        Search courses
                    </label>
                    <div className="relative mt-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                        <input
                            id="course-search"
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Code or title"
                            autoComplete="off"
                            className={`w-full min-h-11 rounded-xl border border-ink-subtle bg-surface pl-9 pr-3 text-base text-ink placeholder:text-ink-subtle ${FOCUS_RING}`}
                        />
                    </div>
                </div>
            </div>

            {coursesState.status === 'loading' && (
                <p role="status" className="flex items-center gap-2 text-base text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Loading {programName} courses…
                </p>
            )}

            {coursesState.status === 'error' && (
                <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-danger-soft p-4 text-danger sm:flex-row sm:items-center">
                    <p className="flex flex-1 items-start gap-2 text-sm">
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{coursesState.message}</span>
                    </p>
                    <button type="button" onClick={reload} className={SECONDARY_BUTTON}>
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Try again
                    </button>
                </div>
            )}

            {allCourses !== null && allCourses.length === 0 && (
                <div className="rounded-2xl border border-line bg-surface p-6 text-center" data-testid="courses-empty">
                    <Database className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
                    <h2 className="mt-2 text-base font-semibold">No {programName} courses in the database yet</h2>
                    <p className="mx-auto mt-1 max-w-prose text-base text-ink-muted">
                        Commit reviewed syllabi from Syllabus uploads to add courses, or add one from another program
                        below. On a brand-new server, ask whoever runs it to run the seed script
                        (backend/scripts/seed_db.py), then check again.
                    </p>
                    <button type="button" onClick={reload} className={`${SECONDARY_BUTTON} mt-4`}>
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Check again
                    </button>
                </div>
            )}

            {allCourses !== null && allCourses.length > 0 && (
                <>
                    <p className="text-sm text-ink-muted" aria-live="polite" data-testid="course-count">
                        {query.trim() === ''
                            ? `${allCourses.length} courses`
                            : `${matchingCourses.length} of ${allCourses.length} courses match`}
                    </p>

                    {matchingCourses.length === 0 ? (
                        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
                            <SearchX className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
                            <p className="mt-2 text-base text-ink-muted">No courses match “{query.trim()}”.</p>
                            <button type="button" onClick={() => setQuery('')} className={`${SECONDARY_BUTTON} mt-4`}>
                                Clear search
                            </button>
                        </div>
                    ) : (
                        groupBySemester(matchingCourses).map((group) => (
                            <section key={group.semester} aria-labelledby={`semester-${group.semester}`} className="space-y-3">
                                <h2 id={`semester-${group.semester}`} className="font-display text-lg font-semibold">
                                    {`Semester ${group.semester}`}
                                    <span className="ml-2 text-sm font-normal text-ink-muted">
                                        {group.courses.length} {group.courses.length === 1 ? 'course' : 'courses'}
                                    </span>
                                </h2>
                                <div className="xl:rounded-2xl xl:border xl:border-line xl:bg-surface">
                                    <div
                                        className={`hidden border-b border-line px-4 py-3 text-sm font-medium text-ink-muted ${ROW_GRID}`}
                                        aria-hidden="true"
                                    >
                                        <span>Code</span>
                                        <span>Title</span>
                                        <span>Credits</span>
                                        <span>Type</span>
                                        <span>Prerequisites</span>
                                        <span>Last updated</span>
                                        <span className="sr-only">Actions</span>
                                    </div>
                                    <ul className="space-y-3 xl:space-y-0 xl:divide-y xl:divide-line">
                                        {group.courses.map((course) => (
                                            <CourseRow
                                                key={course.id}
                                                course={course}
                                                canEditPrerequisites={canEditPrerequisites}
                                                onEdit={(editor) => setOpenEditor({ courseId: course.id, editor })}
                                            />
                                        ))}
                                    </ul>
                                </div>
                            </section>
                        ))
                    )}
                </>
            )}

            {coursesState.status === 'ready' && (
                <CatalogMaintenance
                    key={programId}
                    programId={programId}
                    programName={programName}
                    onCourseAdded={addCourse}
                    onReset={emptyProgram}
                />
            )}

            {editingCourse && openEditor?.editor === 'details' && (
                <CourseEditorDialog
                    key={editingCourse.id}
                    course={editingCourse}
                    catalog={catalog}
                    programId={programId}
                    onClose={() => setOpenEditor(null)}
                    onSaved={replaceCourse}
                />
            )}
            {editingCourse && openEditor?.editor === 'prerequisites' && (
                <PrerequisiteEditorDialog
                    key={editingCourse.id}
                    course={editingCourse}
                    catalog={catalog}
                    programId={programId}
                    onClose={() => setOpenEditor(null)}
                    onSaved={replaceCourse}
                />
            )}
        </div>
    );
}

interface CourseRowProps {
    course: AdminCourse;
    canEditPrerequisites: boolean;
    onEdit: (editor: OpenEditor['editor']) => void;
}

function CourseRow({ course, canEditPrerequisites, onEdit }: CourseRowProps) {
    const prerequisites = describePrerequisites(course.prerequisiteRule);
    const updated = course.updatedAt ? updatedFormat.format(Date.parse(course.updatedAt)) : 'Not edited yet';

    return (
        <li
            className={`rounded-2xl border border-line bg-surface p-4 shadow-sm xl:rounded-none xl:border-0 xl:px-4 xl:py-3 xl:shadow-none ${ROW_GRID}`}
            data-testid="course-row"
        >
            <p className="text-sm font-medium tracking-wide tabular-nums text-ink-muted xl:text-ink">
                {course.code}
                <span className="xl:hidden">
                    {' '}
                    · {course.totalCredits} credits · {COURSE_TYPE_LABELS[course.type]}
                </span>
            </p>
            <p className="mt-0.5 text-base font-semibold text-ink xl:mt-0 xl:text-sm xl:font-medium">{course.title}</p>
            <p className="hidden text-sm tabular-nums text-ink xl:block">{course.totalCredits}</p>
            <p className="hidden text-sm text-ink xl:block">{COURSE_TYPE_LABELS[course.type]}</p>
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-muted xl:mt-0">
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 xl:hidden" aria-hidden="true" />
                <span className="min-w-0 break-words">
                    <span className="xl:sr-only">Prerequisites: </span>
                    {prerequisites}
                </span>
            </p>
            <p className="mt-1 text-sm text-ink-muted xl:mt-0">
                <span className="xl:sr-only">Last updated: </span>
                {updated}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 xl:mt-0 xl:justify-end">
                <button
                    type="button"
                    onClick={() => onEdit('details')}
                    className={SECONDARY_BUTTON}
                    aria-label={`Edit details for ${course.code}`}
                    title={`Edit details for ${course.code}`}
                >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span className="xl:sr-only">Edit details</span>
                </button>
                {canEditPrerequisites && (
                    <button
                        type="button"
                        onClick={() => onEdit('prerequisites')}
                        className={SECONDARY_BUTTON}
                        aria-label={`Edit prerequisites for ${course.code}`}
                        title={`Edit prerequisites for ${course.code}`}
                    >
                        <GitBranch className="h-4 w-4" aria-hidden="true" />
                        <span className="xl:sr-only">Edit prerequisites</span>
                    </button>
                )}
            </div>
        </li>
    );
}
