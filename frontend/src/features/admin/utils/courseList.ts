import { formatPrerequisiteRule } from '@/core/algorithms/ast_evaluator';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import type { PrerequisiteRule } from '@/types/curriculum';

export interface SemesterGroup {
    semester: number;
    courses: AdminCourse[];
}

/** Courses whose code or title contains the query, ignoring case and surrounding spaces. */
export function filterCourses(courses: readonly AdminCourse[], query: string): AdminCourse[] {
    const needle = query.trim().toLowerCase();
    if (needle === '') return [...courses];
    return courses.filter(
        (course) => course.code.toLowerCase().includes(needle) || course.title.toLowerCase().includes(needle)
    );
}

/** Courses grouped by their recommended (starting) semester, semesters and codes in order. */
export function groupBySemester(courses: readonly AdminCourse[]): SemesterGroup[] {
    const groups = new Map<number, AdminCourse[]>();
    for (const course of courses) {
        const group = groups.get(course.recommendedSemester) ?? [];
        group.push(course);
        groups.set(course.recommendedSemester, group);
    }
    return [...groups.entries()]
        .sort(([a], [b]) => a - b)
        .map(([semester, group]) => ({
            semester,
            courses: group.sort((a, b) => a.code.localeCompare(b.code)),
        }));
}

export function describePrerequisites(rule: PrerequisiteRule | null | undefined): string {
    const formula = formatPrerequisiteRule(rule ?? null);
    return formula === 'None' ? 'No prerequisites' : formula;
}
