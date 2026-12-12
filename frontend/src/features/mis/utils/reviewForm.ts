import type { RuleIssue } from '@/core/algorithms/ast_evaluator';
import { COURSE_TYPES } from '@/core/courseTypes';
import {
    SEMESTER_TERMS,
    buildCourseUpdate,
    mapValidationDetail,
    validateCourseForm,
} from '@/features/admin/utils/courseForm';
import type { CourseFormValues } from '@/features/admin/utils/courseForm';
import { findEditorIssues, toFriendlyIssue } from '@/features/admin/utils/ruleTree';
import type { components } from '@/types/api';
import type { CourseType, PrerequisiteRule, SemesterTerm } from '@/types/curriculum';

export type ExtractionCommitRequest = components['schemas']['ExtractionCommitRequest'];

/** The course editor's form plus what only a new extraction needs: its program, code and prerequisite rule. */
export interface ReviewFormValues extends Omit<CourseFormValues, 'type'> {
    programId: string;
    code: string;
    /** Empty until the reviewer picks one when the syllabus did not state it. */
    type: CourseType | '';
    prerequisiteRule: PrerequisiteRule | null;
}

export type ReviewFormField = keyof ReviewFormValues;
export type ReviewFormErrors = Partial<Record<ReviewFormField, string>>;

/** A program the reviewer can commit into, with the course IDs it already holds. */
export interface ReviewProgram {
    id: string;
    courses: readonly { id: string }[];
}

// Mirrors COURSE_CODE_PATTERN in backend/app/schemas/curriculum.py.
const COURSE_CODE_PATTERN = /^[A-Z]{2,4}[0-9]{3,5}[A-Z]?$/;

export const normalizeCourseCode = (code: string): string => code.trim().toUpperCase();

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const wholeNumber = (value: unknown): string =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 ? String(value) : '';

const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function record(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isPrerequisiteRule(value: unknown): value is PrerequisiteRule {
    const node = record(value);
    if (node === null) return false;
    switch (node.type) {
        case 'COURSE':
            return typeof node.courseId === 'string';
        case 'CREDIT_THRESHOLD':
            return typeof node.minCredits === 'number';
        case 'AND':
        case 'OR':
            return Array.isArray(node.children) && node.children.every(isPrerequisiteRule);
        default:
            return false;
    }
}

/** The one program whose catalog already holds this code; empty when none or several do. */
export function suggestProgramId(code: string, programs: readonly ReviewProgram[]): string {
    const normalized = normalizeCourseCode(code);
    if (normalized === '') return '';
    const owners = programs.filter((program) => program.courses.some((course) => course.id === normalized));
    return owners.length === 1 ? owners[0].id : '';
}

/**
 * Prefills the review form from a job's `extractedData`. The payload is untyped JSON from the
 * extractor, so every field is read defensively; anything missing or malformed starts empty.
 */
export function reviewFormFromExtraction(
    extractedData: Record<string, unknown> | null | undefined,
    programs: readonly ReviewProgram[]
): ReviewFormValues {
    const data = extractedData ?? {};
    const code = normalizeCourseCode(text(data.code));
    const type = COURSE_TYPES.find((candidate) => candidate === data.courseType) ?? '';
    const offered = strings(data.offeredSemesters);
    const hours = record(data.contactHours);
    const recommendedSemester = wholeNumber(data.recommendedSemester);
    const durationSemesters = wholeNumber(data.durationSemesters) || '1';

    const start = Number(recommendedSemester);
    const distribution = Array.isArray(data.creditDistribution) ? data.creditDistribution.map(record) : [];
    const duration = Number(durationSemesters);
    const distributionCredits = Array.from({ length: duration }, (_, offset) => {
        const entry = distribution.find((candidate) => candidate?.semesterIndex === start + offset);
        return wholeNumber(entry?.creditsAllocated);
    });

    return {
        programId: suggestProgramId(code, programs),
        code,
        title: text(data.title),
        description: text(data.description),
        totalCredits: wholeNumber(data.totalCredits),
        type,
        recommendedSemester,
        durationSemesters,
        offeredSemesters: SEMESTER_TERMS.filter((term: SemesterTerm) => offered.includes(term)),
        lectureHours: wholeNumber(hours?.lecture),
        labHours: wholeNumber(hours?.lab),
        tutorialHours: wholeNumber(hours?.tutorial),
        syllabusObjectives: strings(data.syllabusObjectives),
        corequisites: [...new Set(strings(data.corequisites).map(normalizeCourseCode))].filter((id) => id !== ''),
        distributionCredits,
        prerequisiteRule: isPrerequisiteRule(data.prerequisiteRule) ? data.prerequisiteRule : null,
    };
}

/** Reviewer hints the extractor found but the catalog does not store. */
export function extractionHints(extractedData: Record<string, unknown> | null | undefined): {
    prerequisiteText: string | null;
    totalSemesterHours: number | null;
} {
    const prerequisiteText = text(extractedData?.prerequisiteText).trim();
    const total = record(extractedData?.contactHours)?.totalSemesterHours;
    return {
        prerequisiteText: prerequisiteText === '' ? null : prerequisiteText,
        totalSemesterHours: typeof total === 'number' && total > 0 ? total : null,
    };
}

/** Structural problems in the reviewed prerequisite rule, worded for the editor. */
export function reviewRuleIssues(
    rule: PrerequisiteRule | null,
    code: string,
    catalogIds: ReadonlySet<string>
): RuleIssue[] {
    if (rule === null) return [];
    return findEditorIssues(rule, normalizeCourseCode(code), catalogIds).map(toFriendlyIssue);
}

export type CommitPreparation =
    | { ok: true; request: ExtractionCommitRequest }
    | { ok: false; errors: ReviewFormErrors };

/**
 * Checks the reviewed course with the course editor's rules (credits 1 to 12, a credit split that
 * sums to the total, and so on) and, when it passes, builds the commit request body.
 * `catalogIds` is the chosen program's catalog.
 */
export function prepareCommit(values: ReviewFormValues, catalogIds: ReadonlySet<string>): CommitPreparation {
    const code = normalizeCourseCode(values.code);
    const hasProgram = values.programId !== '';
    const { type } = values;
    const errors: ReviewFormErrors = validateCourseForm({ ...values, type: type || 'CORE' }, code, catalogIds);

    if (!hasProgram) {
        errors.programId = 'Choose the program this course belongs to.';
        // Corequisites can only be checked against a program's catalog.
        delete errors.corequisites;
    }
    if (code === '') errors.code = 'Enter the course code.';
    else if (!COURSE_CODE_PATTERN.test(code)) {
        errors.code = 'Enter a code like CO2210: 2 to 4 letters, then 3 to 5 digits.';
    }
    if (type === '') errors.type = 'Choose a course type.';
    if (hasProgram && reviewRuleIssues(values.prerequisiteRule, code, catalogIds).length > 0) {
        errors.prerequisiteRule = 'Fix the highlighted prerequisite conditions.';
    }

    if (Object.keys(errors).length > 0 || type === '') return { ok: false, errors };
    return {
        ok: true,
        request: {
            ...buildCourseUpdate({ ...values, type }),
            code,
            programId: values.programId,
            prerequisiteRule: values.prerequisiteRule,
        },
    };
}

// ==========================================
// Confidence badges
// ==========================================

export type ConfidenceBand = 'high' | 'check' | 'low';

/** At least 0.9 is high, 0.7 up to 0.9 needs a check, anything lower (or no score) is low. */
export function confidenceBand(score: number | null | undefined): ConfidenceBand {
    if (typeof score !== 'number' || Number.isNaN(score)) return 'low';
    if (score >= 0.9) return 'high';
    if (score >= 0.7) return 'check';
    return 'low';
}

/** A reviewed form section and the `confidenceScores` key the extractor scores it under. */
export type ReviewedField =
    | 'code'
    | 'title'
    | 'description'
    | 'totalCredits'
    | 'type'
    | 'recommendedSemester'
    | 'durationSemesters'
    | 'distributionCredits'
    | 'contactHours'
    | 'prerequisiteRule'
    | 'corequisites'
    | 'syllabusObjectives';

export const REVIEWED_FIELDS: readonly { field: ReviewedField; scoreKey: string; label: string }[] = [
    { field: 'code', scoreKey: 'code', label: 'Course code' },
    { field: 'title', scoreKey: 'title', label: 'Title' },
    { field: 'description', scoreKey: 'description', label: 'Description' },
    { field: 'totalCredits', scoreKey: 'totalCredits', label: 'Total credits' },
    { field: 'type', scoreKey: 'courseType', label: 'Course type' },
    { field: 'recommendedSemester', scoreKey: 'recommendedSemester', label: 'Recommended semester' },
    { field: 'durationSemesters', scoreKey: 'durationSemesters', label: 'Duration' },
    { field: 'distributionCredits', scoreKey: 'creditDistribution', label: 'Credit split' },
    { field: 'contactHours', scoreKey: 'contactHours', label: 'Contact hours' },
    { field: 'prerequisiteRule', scoreKey: 'prerequisiteRule', label: 'Prerequisites' },
    { field: 'corequisites', scoreKey: 'corequisites', label: 'Corequisites' },
    { field: 'syllabusObjectives', scoreKey: 'syllabusObjectives', label: 'Syllabus objectives' },
];

export function fieldConfidence(
    field: ReviewedField,
    scores: Record<string, number> | null | undefined
): ConfidenceBand {
    const scoreKey = REVIEWED_FIELDS.find((entry) => entry.field === field)?.scoreKey;
    return confidenceBand(scoreKey === undefined ? undefined : scores?.[scoreKey]);
}

/** Fields on screen that are not high confidence, in form order. The credit split only shows for multi-semester courses. */
export function fieldsToCheck(
    scores: Record<string, number> | null | undefined,
    { multiSemester }: { multiSemester: boolean }
): { field: ReviewedField; label: string; band: Exclude<ConfidenceBand, 'high'> }[] {
    return REVIEWED_FIELDS.flatMap(({ field, label }) => {
        if (field === 'distributionCredits' && !multiSemester) return [];
        const band = fieldConfidence(field, scores);
        return band === 'high' ? [] : [{ field, label, band }];
    });
}

// ==========================================
// Server validation errors
// ==========================================

function isLocatedIssue(value: unknown): value is { loc: unknown[]; msg: string } {
    const issue = record(value);
    return issue !== null && Array.isArray(issue.loc) && typeof issue.msg === 'string';
}

/**
 * Maps a commit 422 `detail: [{ loc, msg }]` onto the review form. Prerequisite issues arrive under
 * `["body", "prerequisiteRule", ...path]`: those inside the tree become node issues, and those about
 * the rule as a whole (such as a cycle) a field error. Anything unplaceable is a form-level message.
 */
export function mapCommitValidationDetail(detail: unknown): {
    fieldErrors: ReviewFormErrors;
    ruleIssues: RuleIssue[];
    formError: string | null;
} {
    const issues = Array.isArray(detail) ? detail.filter(isLocatedIssue) : [];
    const fieldErrors: ReviewFormErrors = {};
    const ruleIssues: RuleIssue[] = [];
    const courseIssues: unknown[] = [];

    for (const issue of issues) {
        const [, name] = issue.loc;
        if (name === 'prerequisiteRule') {
            const path = issue.loc
                .slice(2)
                .filter((step): step is string | number => typeof step === 'string' || typeof step === 'number');
            if (path.length > 0) ruleIssues.push(toFriendlyIssue({ path, message: issue.msg }));
            else fieldErrors.prerequisiteRule ??= issue.msg;
        } else if (name === 'code' || name === 'programId') {
            fieldErrors[name] ??= issue.msg;
        } else {
            courseIssues.push(issue);
        }
    }

    let formError: string | null = null;
    if (courseIssues.length > 0) {
        const mapped = mapValidationDetail(courseIssues);
        for (const [field, message] of Object.entries(mapped.fieldErrors)) {
            fieldErrors[field as ReviewFormField] ??= message;
        }
        formError = mapped.formError;
    }
    if (issues.length === 0) formError = 'The server rejected this course. Check the fields and try again.';
    return { fieldErrors, ruleIssues, formError };
}
