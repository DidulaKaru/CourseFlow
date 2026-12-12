import type { Course, CourseType } from '@/types/curriculum';

/** Display order for pickers and filters. */
export const COURSE_TYPES: readonly CourseType[] = ['CORE', 'TECHNICAL_ELECTIVE', 'GENERAL_ELECTIVE', 'LAB', 'CAPSTONE'];

export const COURSE_TYPE_LABELS: Record<CourseType, string> = {
    CORE: 'Core',
    TECHNICAL_ELECTIVE: 'Technical elective',
    GENERAL_ELECTIVE: 'General elective',
    LAB: 'Lab',
    CAPSTONE: 'Capstone',
};

/** The tag on compact cards; students know electives as TE and GE. */
export const COURSE_TYPE_SHORT_LABELS: Record<CourseType, string> = {
    CORE: 'Core',
    TECHNICAL_ELECTIVE: 'TE',
    GENERAL_ELECTIVE: 'GE',
    LAB: 'Lab',
    CAPSTONE: 'Capstone',
};

/** Electives are opt-in: they count toward a plan only once the student adds them. */
export function isElective(course: Pick<Course, 'type'>): boolean {
    return course.type === 'TECHNICAL_ELECTIVE' || course.type === 'GENERAL_ELECTIVE';
}
