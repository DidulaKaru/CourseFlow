import { useMemo } from 'react';
import { create } from 'zustand';
import { useProgram } from '@/core/programCatalog';
import type { Course } from '@/types/curriculum';

/** Saved admin edits, keyed by program then course ID. */
export type CourseEdits = Record<string, Record<string, Course>>;

interface CatalogEditsState {
    courseEdits: CourseEdits;
    /** Course whose editor modal is open, if any. */
    editingCourseId: string | null;
    /** Course whose prerequisite rule editor is open, if any. */
    editingPrerequisitesCourseId: string | null;
    applyCourseEdit: (programId: string, course: Course) => void;
    openCourseEditor: (courseId: string) => void;
    closeCourseEditor: () => void;
    openPrerequisiteEditor: (courseId: string) => void;
    closePrerequisiteEditor: () => void;
}

/**
 * Courses an admin saved this session, shown at once without reloading the live program.
 * Not persisted: after a reload the live program from the API already holds the saved edits.
 */
export const useCatalogEditsStore = create<CatalogEditsState>()((set) => ({
    courseEdits: {},
    editingCourseId: null,
    editingPrerequisitesCourseId: null,
    applyCourseEdit: (programId, course) =>
        set((state) => ({
            courseEdits: {
                ...state.courseEdits,
                [programId]: { ...state.courseEdits[programId], [course.id]: course },
            },
        })),
    openCourseEditor: (courseId) => set({ editingCourseId: courseId }),
    closeCourseEditor: () => set({ editingCourseId: null }),
    openPrerequisiteEditor: (courseId) => set({ editingPrerequisitesCourseId: courseId }),
    closePrerequisiteEditor: () => set({ editingPrerequisitesCourseId: null }),
}));

export function applyCourseEdits(
    courses: Course[],
    edits: Record<string, Course> | undefined
): Course[] {
    if (!edits) return courses;
    return courses.map((course) => edits[course.id] ?? course);
}

/** The active program's live catalog with this session's saved admin edits applied. */
export function useProgramCourses(programId: string): Course[] {
    const programCourses = useProgram(programId).courses;
    const edits = useCatalogEditsStore((state) => state.courseEdits[programId]);
    return useMemo(() => applyCourseEdits(programCourses, edits), [programCourses, edits]);
}
