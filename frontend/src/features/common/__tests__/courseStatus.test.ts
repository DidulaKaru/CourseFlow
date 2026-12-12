import { describe, expect, it } from 'vitest';

import { getProgramCourses } from '@/data/mockCourses';
import type { Course } from '@/types/curriculum';
import {
    getCourseState,
    getSemesterLoad,
    getUnlockedCourses,
    lockedLabel,
    unlockAdvice,
} from '../courseStatus';

const ceCourses = getProgramCourses('computer-eng');
const eeCourses = getProgramCourses('electrical-eng');

function courseIn(courses: readonly Course[], code: string): Course {
    const course = courses.find((candidate) => candidate.code === code);
    if (!course) throw new Error(`${code} missing from catalog`);
    return course;
}

const ceElectiveNeedingMissingCourse: Course = {
    id: 'CO544',
    code: 'CO544',
    title: 'Machine Learning',
    description: 'Supervised learning.',
    totalCredits: 3,
    durationSemesters: 1,
    recommendedSemester: 7,
    creditDistribution: [{ semesterIndex: 7, creditsAllocated: 3 }],
    type: 'TECHNICAL_ELECTIVE',
    prerequisiteRule: { type: 'COURSE', courseId: 'CO2001' },
    corequisites: [],
    offeredSemesters: [],
};

describe('getCourseState', () => {
    it('marks an EE elective whose prerequisite elective is not planned as locked, naming the missing code', () => {
        const state = getCourseState(courseIn(eeCourses, 'EEE8211'), eeCourses, []);

        expect(state).toEqual({ kind: 'locked', missingCodes: ['EEE7214'], creditDeficit: 0 });
    });

    it('unlocks the EE elective once its prerequisite is planned, and marks it planned when selected', () => {
        const prerequisite = courseIn(eeCourses, 'EEE7214');
        const elective = courseIn(eeCourses, 'EEE8211');

        expect(getCourseState(elective, eeCourses, [prerequisite.id]).kind).toBe('available');
        expect(getCourseState(elective, eeCourses, [prerequisite.id, elective.id]).kind).toBe('planned');
    });

    it('treats a CE core course with planned prerequisites as available and a CE elective with a missing one as locked', () => {
        expect(getCourseState(courseIn(ceCourses, 'CE2201'), ceCourses, []).kind).toBe('available');
        expect(getCourseState(ceElectiveNeedingMissingCourse, ceCourses, [])).toEqual({
            kind: 'locked',
            missingCodes: ['CO2001'],
            creditDeficit: 0,
        });
    });
});

describe('lockedLabel and unlockAdvice', () => {
    it('names the first missing course and counts the rest', () => {
        expect(lockedLabel(['CO2210'], 0)).toBe('Needs CO2210');
        expect(lockedLabel(['CO2210', 'CO2220'], 0)).toBe('Needs CO2210 +1');
        expect(lockedLabel([], 30)).toBe('Needs 30 more credits');
    });

    it('tells the student exactly what to plan first', () => {
        expect(unlockAdvice(['CO2210'], 0)).toBe("You'll need CO2210 first.");
        expect(unlockAdvice(['CO2210'], 1)).toBe("You'll need CO2210 and 1 more credit first.");
        expect(unlockAdvice([], 30)).toBe("You'll need 30 more credits first.");
        expect(unlockAdvice(['CO2210', 'CO2220'], 0)).toContain('Not planned');
    });
});

describe('getUnlockedCourses', () => {
    it('lists the courses whose prerequisite rule names the course, in both programs', () => {
        expect(getUnlockedCourses(courseIn(ceCourses, 'ME1202'), ceCourses).map((course) => course.code)).toEqual([
            'CE2201',
        ]);
        expect(getUnlockedCourses(courseIn(eeCourses, 'EE1301'), eeCourses).map((course) => course.code)).toEqual([
            'EE2201',
            'EE3204',
            'EE3205',
        ]);
        expect(getUnlockedCourses(courseIn(eeCourses, 'EEE7214'), eeCourses).map((course) => course.code)).toContain(
            'EEE8211'
        );
    });

    it('returns nothing for a course no other course depends on', () => {
        expect(getUnlockedCourses(courseIn(eeCourses, 'EEE8211'), eeCourses)).toEqual([]);
    });
});

describe('getSemesterLoad', () => {
    it('classifies credits against the program range, inclusive at both ends', () => {
        expect(getSemesterLoad(17, 18, 24)).toBe('light');
        expect(getSemesterLoad(18, 18, 24)).toBe('good');
        expect(getSemesterLoad(24, 18, 24)).toBe('good');
        expect(getSemesterLoad(25, 18, 24)).toBe('heavy');
    });
});
