import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURSE_TYPES, isElective } from '@/core/courseTypes';
import { parseLiveProgram, useProgramCatalogStore } from '@/core/programCatalog';
import { calculateBasketProgress, calculateGraduationProgress } from '@/core/store';
import { getProgram } from '@/data/mockCourses';
import type { CreditBasket, DegreeProgram } from '@/types/curriculum';

const PROGRAM_IDS = ['computer-eng', 'electrical-eng'] as const;

/** A basket over the program's general electives, requiring all but one of them. */
function generalElectiveBasket(program: DegreeProgram): { basket: CreditBasket; electiveIds: string[] } {
    const electives = program.courses.filter((course) => course.type === 'GENERAL_ELECTIVE');
    const credits = electives.reduce((sum, course) => sum + course.totalCredits, 0);
    return {
        basket: {
            id: 1,
            name: 'General electives',
            requiredCredits: credits - electives[electives.length - 1].totalCredits,
            courseIds: electives.map((course) => course.id),
        },
        electiveIds: electives.map((course) => course.id),
    };
}

describe('course types', () => {
    it('treats both elective kinds as optional and everything else as mandatory', () => {
        expect(COURSE_TYPES.filter((type) => isElective({ type }))).toEqual(['TECHNICAL_ELECTIVE', 'GENERAL_ELECTIVE']);
    });

    it.each(PROGRAM_IDS)('%s catalog offers both general and technical electives', (programId) => {
        const types = new Set(getProgram(programId).courses.map((course) => course.type));
        expect(types.has('GENERAL_ELECTIVE')).toBe(true);
        expect(types.has('TECHNICAL_ELECTIVE')).toBe(true);
    });
});

describe('basket progress', () => {
    it.each(PROGRAM_IDS)('%s counts only planned courses toward a basket', (programId) => {
        const program = getProgram(programId);
        const { basket, electiveIds } = generalElectiveBasket(program);

        const [none] = calculateBasketProgress(program.courses, [], [basket]);
        expect(none).toMatchObject({ basketId: 1, name: 'General electives', plannedCredits: 0, isSatisfied: false });

        const [enough] = calculateBasketProgress(program.courses, electiveIds.slice(0, -1), [basket]);
        expect(enough.plannedCredits).toBe(basket.requiredCredits);
        expect(enough.isSatisfied).toBe(true);
    });

    it('counts mandatory courses in a basket without them being selected', () => {
        const program = getProgram('computer-eng');
        const core = program.courses.find((course) => course.type === 'CORE');
        expect(core).toBeDefined();
        if (!core) return;
        const basket: CreditBasket = { id: 2, name: 'Foundations', requiredCredits: core.totalCredits, courseIds: [core.id] };

        expect(calculateBasketProgress(program.courses, [], [basket])[0].isSatisfied).toBe(true);
    });

    it.each(PROGRAM_IDS)('%s needs every basket met, not just the credit total, to graduate', (programId) => {
        const program = getProgram(programId);
        const { basket, electiveIds } = generalElectiveBasket(program);
        const technicalIds = program.courses.filter((course) => course.type === 'TECHNICAL_ELECTIVE').map((c) => c.id);
        const total = program.totalCreditsRequired;

        const technicalOnly = calculateGraduationProgress(program.courses, technicalIds, total, [basket]);
        expect(technicalOnly.plannedCredits).toBeGreaterThanOrEqual(total);
        expect(technicalOnly.baskets[0].isSatisfied).toBe(false);
        expect(technicalOnly.isEligible).toBe(false);

        const both = calculateGraduationProgress(program.courses, [...technicalIds, ...electiveIds], total, [basket]);
        expect(both.isEligible).toBe(true);
    });

    it('keeps graduation based on the credit total when a program has no baskets', () => {
        const program = getProgram('electrical-eng');
        const allElectives = program.courses.filter(isElective).map((course) => course.id);
        const progress = calculateGraduationProgress(program.courses, allElectives, program.totalCreditsRequired);
        expect(progress.baskets).toEqual([]);
        expect(progress.isEligible).toBe(true);
    });
});

describe('live program catalog', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        useProgramCatalogStore.setState({ livePrograms: {} });
    });

    it.each(PROGRAM_IDS)('accepts the %s catalog in the API shape, with null contact hours', (programId) => {
        const program = getProgram(programId);
        const apiBody = {
            ...program,
            baskets: [{ id: 3, name: 'Technical electives', requiredCredits: 6, courseIds: [program.courses[0].id] }],
            courses: program.courses.map((course) => ({ ...course, contactHours: course.contactHours ?? null })),
        };

        const parsed = parseLiveProgram(apiBody);
        expect(parsed?.courses).toHaveLength(program.courses.length);
        expect(parsed?.baskets[0].name).toBe('Technical electives');
        expect(parsed?.courses.every((course) => course.contactHours !== null)).toBe(true);
    });

    it('rejects a response that is not a program', () => {
        expect(parseLiveProgram(null)).toBeNull();
        expect(parseLiveProgram({ success: true, data: [] })).toBeNull();
        const program = getProgram('computer-eng');
        const legacyType = { ...program, courses: [{ ...program.courses[0], type: 'ELECTIVE' }] };
        expect(parseLiveProgram(legacyType)).toBeNull();
    });

    it('stores the live program when the backend answers', async () => {
        const program = { ...getProgram('electrical-eng'), name: 'Electrical Engineering (live)' };
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(program), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        await useProgramCatalogStore.getState().loadProgram('electrical-eng');

        expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/programs\/electrical-eng$/);
        expect(useProgramCatalogStore.getState().livePrograms['electrical-eng']?.name).toBe('Electrical Engineering (live)');
    });

    it.each([
        ['the backend is unreachable', () => Promise.reject(new TypeError('Failed to fetch'))],
        ['the backend errors', () => Promise.resolve(new Response('{}', { status: 500 }))],
        ['the body is for another program', () =>
            Promise.resolve(new Response(JSON.stringify(getProgram('electrical-eng')), { status: 200 }))],
    ])('keeps the bundled catalog when %s', async (_case, respond) => {
        vi.stubGlobal('fetch', vi.fn(respond));

        await useProgramCatalogStore.getState().loadProgram('computer-eng');

        expect(useProgramCatalogStore.getState().livePrograms).toEqual({});
    });
});
