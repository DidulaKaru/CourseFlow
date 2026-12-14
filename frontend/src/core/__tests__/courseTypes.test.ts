import { describe, expect, it } from 'vitest';
import { COURSE_TYPES, COURSE_TYPE_LABELS, COURSE_TYPE_SHORT_LABELS, isElective } from '@/core/courseTypes';

// A capstone is a core module, so it is not a course type of its own.
describe('course types', () => {
    it('offers Core, TE, GE and Lab when staff pick a type', () => {
        expect(COURSE_TYPES).toEqual(['CORE', 'TECHNICAL_ELECTIVE', 'GENERAL_ELECTIVE', 'LAB']);
        expect(COURSE_TYPES).not.toContain('CAPSTONE');
    });

    it('labels exactly the offered types', () => {
        expect(Object.keys(COURSE_TYPE_LABELS).sort()).toEqual([...COURSE_TYPES].sort());
        expect(Object.keys(COURSE_TYPE_SHORT_LABELS).sort()).toEqual([...COURSE_TYPES].sort());
        expect(Object.values(COURSE_TYPE_LABELS)).not.toContain('Capstone');
    });

    it('treats only the two elective kinds as opt-in', () => {
        expect(COURSE_TYPES.filter((type) => isElective({ type }))).toEqual(['TECHNICAL_ELECTIVE', 'GENERAL_ELECTIVE']);
    });
});
