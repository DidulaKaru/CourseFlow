import { PDF_CONTENT_TYPE } from '@/features/mis/utils/uploadRules';
import type { ExtractionJob, ExtractionJobStatus } from '@/features/mis/utils/uploadRules';

/** What the extractor returns for one program's course: CE codes start EC, EE codes start EE. */
export function extractedCourse(program: 'CE' | 'EE', overrides: Record<string, unknown> = {}): Record<string, unknown> {
    const prefix = program === 'CE' ? 'EC' : 'EE';
    return {
        code: `${prefix}3301`,
        title: 'Analog Electronics',
        description: 'Diodes, transistors and amplifiers.',
        totalCredits: 3,
        durationSemesters: 1,
        courseType: 'CORE',
        offeredSemesters: ['FALL'],
        recommendedSemester: 3,
        corequisites: [],
        syllabusObjectives: ['Analyse transistor amplifiers.'],
        prerequisiteText: `${prefix}3202 Data Structures and Algorithms`,
        contactHours: { lecture: 30, lab: 15, tutorial: 0, totalSemesterHours: 45 },
        creditDistribution: [{ semesterIndex: 3, creditsAllocated: 3 }],
        prerequisiteRule: { type: 'COURSE', courseId: `${prefix}3202` },
        ...overrides,
    };
}

/** Every scored field at 0.95 unless overridden. */
export function confidentScores(overrides: Record<string, number> = {}): Record<string, number> {
    const keys = [
        'code',
        'title',
        'description',
        'totalCredits',
        'durationSemesters',
        'courseType',
        'offeredSemesters',
        'recommendedSemester',
        'corequisites',
        'syllabusObjectives',
        'prerequisiteText',
        'contactHours',
        'creditDistribution',
        'prerequisiteRule',
    ];
    return { ...Object.fromEntries(keys.map((key) => [key, 0.95])), ...overrides };
}

export function extractionJob(status: ExtractionJobStatus, overrides: Partial<ExtractionJob> = {}): ExtractionJob {
    return {
        jobId: 'job-1',
        filename: 'EC3301 MIS.pdf',
        contentType: PDF_CONTENT_TYPE,
        fileHash: 'abc',
        hasDocument: false,
        status,
        createdAt: '2026-11-23T09:00:00Z',
        updatedAt: '2026-11-23T09:30:00Z',
        ...overrides,
    };
}
