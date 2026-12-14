import { describe, expect, it } from 'vitest';
import { AVAILABLE_PROGRAMS, getProgramCourses } from '@/data/mockCourses';
import {
    confidenceBand,
    extractionHints,
    fieldConfidence,
    fieldsToCheck,
    mapCommitValidationDetail,
    prepareCommit,
    reviewFormFromExtraction,
    reviewRuleIssues,
    suggestProgramId,
} from '@/features/mis/utils/reviewForm';
import type { ReviewFormValues } from '@/features/mis/utils/reviewForm';
import { confidentScores, extractedCourse } from './reviewFixtures';

const catalogIds = (programId: string) => new Set(getProgramCourses(programId).map((course) => course.id));

const PROGRAM_CASES = [
    ['CE', 'computer-eng', 'EC3301', 'EC3202'],
    ['EE', 'electrical-eng', 'EE3301', 'EE3202'],
] as const;

describe('review form mapping (CF-215)', () => {
    describe.each(PROGRAM_CASES)('%s extraction', (program, programId, code, prerequisite) => {
        const values = () => reviewFormFromExtraction(extractedCourse(program), AVAILABLE_PROGRAMS);

        it('prefills every field and picks the program that already holds the code', () => {
            expect(values()).toEqual({
                programId,
                code,
                title: 'Analog Electronics',
                description: 'Diodes, transistors and amplifiers.',
                totalCredits: '3',
                type: 'CORE',
                recommendedSemester: '3',
                durationSemesters: '1',
                offeredSemesters: ['FALL'],
                lectureHours: '30',
                labHours: '15',
                tutorialHours: '0',
                syllabusObjectives: ['Analyse transistor amplifiers.'],
                corequisites: [],
                distributionCredits: ['3'],
                prerequisiteRule: { type: 'COURSE', courseId: prerequisite },
            });
        });

        it('builds the commit request for that program', () => {
            const result = prepareCommit(values(), catalogIds(programId));

            expect(result).toEqual({
                ok: true,
                request: {
                    code,
                    programId,
                    title: 'Analog Electronics',
                    description: 'Diodes, transistors and amplifiers.',
                    totalCredits: 3,
                    durationSemesters: 1,
                    recommendedSemester: 3,
                    type: 'CORE',
                    offeredSemesters: ['FALL'],
                    corequisites: [],
                    syllabusObjectives: ['Analyse transistor amplifiers.'],
                    contactHours: { lecture: 30, lab: 15, tutorial: 0 },
                    prerequisiteRule: { type: 'COURSE', courseId: prerequisite },
                },
            });
        });

        it('sends the credit split of a multi-semester capstone', () => {
            const capstone = reviewFormFromExtraction(
                extractedCourse(program, {
                    code: program === 'CE' ? 'EC7802' : 'EEE7803',
                    totalCredits: 8,
                    durationSemesters: 2,
                    recommendedSemester: 7,
                    courseType: 'CORE',
                    prerequisiteRule: null,
                    creditDistribution: [
                        { semesterIndex: 7, creditsAllocated: 4 },
                        { semesterIndex: 8, creditsAllocated: 4 },
                    ],
                }),
                AVAILABLE_PROGRAMS
            );
            expect(capstone.distributionCredits).toEqual(['4', '4']);
            expect(capstone.type).toBe('CORE');

            const result = prepareCommit(capstone, catalogIds(programId));
            expect(result.ok && result.request.creditDistribution).toEqual([
                { semesterIndex: 7, creditsAllocated: 4 },
                { semesterIndex: 8, creditsAllocated: 4 },
            ]);
        });

        it('flags a prerequisite that is not in the chosen program', () => {
            const other = program === 'CE' ? 'EE3202' : 'EC3202';
            const form: ReviewFormValues = { ...values(), prerequisiteRule: { type: 'COURSE', courseId: other } };

            expect(reviewRuleIssues(form.prerequisiteRule, code, catalogIds(programId))).toEqual([
                { path: ['courseId'], message: `${other} isn't a course in this program.` },
            ]);
            expect(prepareCommit(form, catalogIds(programId))).toEqual({
                ok: false,
                errors: { prerequisiteRule: 'Fix the highlighted prerequisite conditions.' },
            });
        });
    });

    it('leaves the program for the reviewer when no catalog, or both, hold the code', () => {
        expect(suggestProgramId('CO9999', AVAILABLE_PROGRAMS)).toBe('');
        expect(suggestProgramId('ce1101', AVAILABLE_PROGRAMS)).toBe('');
        expect(suggestProgramId(' ee3301 ', AVAILABLE_PROGRAMS)).toBe('electrical-eng');
    });

    it('starts missing or malformed values empty instead of guessing', () => {
        const form = reviewFormFromExtraction(
            {
                code: null,
                totalCredits: 2.5,
                courseType: 'SEMINAR',
                offeredSemesters: ['SPRING', 'WINTER', 'FALL'],
                recommendedSemester: null,
                corequisites: ['ec3202', 'EC3202', 7],
                contactHours: null,
                prerequisiteRule: { type: 'COURSE' },
            },
            AVAILABLE_PROGRAMS
        );

        expect(form).toMatchObject({
            programId: '',
            code: '',
            totalCredits: '',
            type: '',
            recommendedSemester: '',
            durationSemesters: '1',
            offeredSemesters: ['FALL', 'SPRING'],
            lectureHours: '',
            corequisites: ['EC3202'],
            distributionCredits: [''],
            prerequisiteRule: null,
        });
        expect(reviewFormFromExtraction(null, AVAILABLE_PROGRAMS).title).toBe('');
    });

    it('asks for the program, a valid code and a type before committing', () => {
        const form = reviewFormFromExtraction({ ...extractedCourse('CE'), code: 'not a code', courseType: null }, AVAILABLE_PROGRAMS);

        const result = prepareCommit({ ...form, corequisites: ['XX1000'] }, new Set());

        expect(result).toEqual({
            ok: false,
            errors: {
                programId: 'Choose the program this course belongs to.',
                code: 'Enter a code like CO2210: 2 to 4 letters, then 3 to 5 digits.',
                type: 'Choose a course type.',
            },
        });
    });

    it('applies the course editor rules: credits 1 to 12 and a split that sums to the total', () => {
        const form = reviewFormFromExtraction(
            extractedCourse('EE', { code: 'EEE7803', durationSemesters: 2, recommendedSemester: 7, prerequisiteRule: null }),
            AVAILABLE_PROGRAMS
        );

        const result = prepareCommit({ ...form, totalCredits: '13', distributionCredits: ['4', '3'] }, catalogIds('electrical-eng'));
        expect(result.ok ? null : result.errors.totalCredits).toBe('Enter whole credits from 1 to 12.');

        const split = prepareCommit({ ...form, totalCredits: '8', distributionCredits: ['4', '3'] }, catalogIds('electrical-eng'));
        expect(split.ok ? null : split.errors.distributionCredits).toBe('The semesters add up to 7 credits, but the course has 8.');
    });

    it('reads reviewer hints without inventing them', () => {
        expect(extractionHints(extractedCourse('CE'))).toEqual({
            prerequisiteText: 'EC3202 Data Structures and Algorithms',
            totalSemesterHours: 45,
        });
        expect(extractionHints({ prerequisiteText: '  ', contactHours: { totalSemesterHours: null } })).toEqual({
            prerequisiteText: null,
            totalSemesterHours: null,
        });
    });
});

describe('confidence bands (CF-215)', () => {
    it.each([
        [1, 'high'],
        [0.9, 'high'],
        [0.89, 'check'],
        [0.7, 'check'],
        [0.69, 'low'],
        [0, 'low'],
        [undefined, 'low'],
        [null, 'low'],
    ] as const)('scores %s as %s', (score, band) => {
        expect(confidenceBand(score)).toBe(band);
    });

    it('reads the course type from the extractor key `courseType`', () => {
        expect(fieldConfidence('type', { courseType: 0.95 })).toBe('high');
        expect(fieldConfidence('type', { type: 0.95 })).toBe('low');
    });

    it('lists the fields that need checking, skipping the split of a one-semester course', () => {
        const scores = confidentScores({ title: 0.8, contactHours: 0.4, creditDistribution: 0 });

        expect(fieldsToCheck(scores, { multiSemester: false })).toEqual([
            { field: 'title', label: 'Title', band: 'check' },
            { field: 'contactHours', label: 'Contact hours', band: 'low' },
        ]);
        expect(fieldsToCheck(scores, { multiSemester: true }).map((entry) => entry.field)).toEqual([
            'title',
            'distributionCredits',
            'contactHours',
        ]);
        expect(fieldsToCheck(null, { multiSemester: false })).toHaveLength(11);
    });
});

describe('mapCommitValidationDetail (CF-215)', () => {
    it('places course, code, program and prerequisite issues on their fields', () => {
        const mapped = mapCommitValidationDetail([
            { loc: ['body', 'totalCredits'], msg: 'Input should be less than or equal to 12', type: 'less_than_equal' },
            { loc: ['body', 'code'], msg: 'String should match pattern', type: 'string_pattern_mismatch' },
            { loc: ['body', 'programId'], msg: 'Unknown program', type: 'value_error' },
            { loc: ['body', 'prerequisiteRule', 'children', 1, 'courseId'], msg: "Unknown course 'EC9999': it does not exist in the catalog.", type: 'value_error' },
            { loc: ['body', 'prerequisiteRule'], msg: 'This rule creates a circular dependency.', type: 'value_error' },
            { loc: ['body', 'contactHours', 'lab'], msg: 'Input should be greater than or equal to 0', type: 'greater_than_equal' },
        ]);

        expect(mapped).toEqual({
            fieldErrors: {
                totalCredits: 'Input should be less than or equal to 12',
                code: 'String should match pattern',
                programId: 'Unknown program',
                prerequisiteRule: 'This rule creates a circular dependency.',
                labHours: 'Input should be greater than or equal to 0',
            },
            ruleIssues: [{ path: ['children', 1, 'courseId'], message: "EC9999 isn't a course in this program." }],
            formError: null,
        });
    });

    it('keeps unplaceable issues as a form message', () => {
        expect(mapCommitValidationDetail([{ loc: ['body'], msg: 'Credit distribution must sum to totalCredits.' }])).toEqual({
            fieldErrors: {},
            ruleIssues: [],
            formError: 'Credit distribution must sum to totalCredits.',
        });
        expect(mapCommitValidationDetail('Bad request').formError).toBe(
            'The server rejected this course. Check the fields and try again.'
        );
    });
});
