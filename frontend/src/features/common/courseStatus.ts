import { evaluatePlannedPrerequisite } from '@/core/algorithms/ast_evaluator';
import { isElective } from '@/core/courseTypes';
import { extractPrerequisiteCourseIds } from '@/core/layout';
import type { Course } from '@/types/curriculum';

/**
 * Where a course stands in the student's plan. The planner does not track completed or failed
 * courses, so only the planned, available and locked states of design-philosophy.md exist here.
 */
export type CourseState =
    | { kind: 'planned' }
    | { kind: 'available' }
    | { kind: 'locked'; missingCodes: string[]; creditDeficit: number };

export type SemesterLoad = 'light' | 'good' | 'heavy';

function findCourse(programCourses: readonly Course[], idOrCode: string): Course | undefined {
    return programCourses.find((course) => course.id === idOrCode || course.code === idOrCode);
}

export function getCourseState(
    course: Course,
    programCourses: readonly Course[],
    selectedElectiveIds: readonly string[]
): CourseState {
    const evaluation = evaluatePlannedPrerequisite(course, programCourses, selectedElectiveIds);
    if (!evaluation.isSatisfied) {
        return {
            kind: 'locked',
            missingCodes: evaluation.missingCourseIds.map((id) => findCourse(programCourses, id)?.code ?? id),
            creditDeficit: evaluation.creditDeficit,
        };
    }
    if (isElective(course) && selectedElectiveIds.includes(course.id)) {
        return { kind: 'planned' };
    }
    return { kind: 'available' };
}

/** Short chip label for a locked course: "Needs CO2210", "Needs CO2210 +1" or "Needs 30 more credits". */
export function lockedLabel(missingCodes: readonly string[], creditDeficit: number): string {
    if (missingCodes.length === 0) {
        return creditDeficit > 0 ? `Needs ${creditDeficit} more credits` : 'Needs prerequisites';
    }
    const extra = missingCodes.length - 1;
    return extra > 0 ? `Needs ${missingCodes[0]} +${extra}` : `Needs ${missingCodes[0]}`;
}

/** One friendly sentence telling the student how to unlock a course. */
export function unlockAdvice(missingCodes: readonly string[], creditDeficit: number): string {
    const credits = `${creditDeficit} more credit${creditDeficit === 1 ? '' : 's'}`;
    if (missingCodes.length === 1) {
        return creditDeficit > 0
            ? `You'll need ${missingCodes[0]} and ${credits} first.`
            : `You'll need ${missingCodes[0]} first.`;
    }
    if (missingCodes.length > 1) {
        return 'Add the prerequisites marked "Not planned" to your plan first.';
    }
    return creditDeficit > 0 ? `You'll need ${credits} first.` : 'Some prerequisites are not in your plan yet.';
}

/** Courses whose prerequisite rule names this course, in catalog order. */
export function getUnlockedCourses(course: Course, programCourses: readonly Course[]): Course[] {
    return programCourses.filter((candidate) => {
        if (candidate.id === course.id) return false;
        const prerequisiteIds = extractPrerequisiteCourseIds(candidate.prerequisiteRule);
        return prerequisiteIds.includes(course.id) || prerequisiteIds.includes(course.code);
    });
}

export function getSemesterLoad(credits: number, minCredits: number, maxCredits: number): SemesterLoad {
    if (credits < minCredits) return 'light';
    if (credits > maxCredits) return 'heavy';
    return 'good';
}
