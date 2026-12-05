import { describe, expect, it } from 'vitest';
import { MIS_UPLOADS_HASH, misReviewHash, parseHashRoute } from '@/core/hashRoute';
import {
    DOCX_CONTENT_TYPE,
    MAX_UPLOAD_BYTES,
    PDF_CONTENT_TYPE,
    countUploads,
    describeUpload,
    detectedCourseCode,
    documentContentType,
    filterUploads,
    formatFileSize,
    jobAudit,
    mergeServerJobs,
    validateUpload,
} from '@/features/mis/utils/uploadRules';
import type { ExtractionJob, ExtractionJobStatus, UploadEntry } from '@/features/mis/utils/uploadRules';

function job(status: ExtractionJobStatus, overrides: Partial<ExtractionJob> = {}): ExtractionJob {
    return {
        jobId: 'job-1',
        filename: 'CO2210.pdf',
        contentType: PDF_CONTENT_TYPE,
        fileHash: 'abc',
        hasDocument: false,
        status,
        createdAt: '2026-11-23T09:00:00Z',
        updatedAt: '2026-11-23T09:00:00Z',
        ...overrides,
    };
}

describe('MIS upload rules (CF-214)', () => {
    describe('documentContentType', () => {
        it('keeps a correct declared type', () => {
            expect(documentContentType({ name: 'a.pdf', type: PDF_CONTENT_TYPE })).toBe(PDF_CONTENT_TYPE);
        });

        it('fills in the type from the extension when the browser leaves it empty', () => {
            expect(documentContentType({ name: 'CO2210 MIS.DOCX', type: '' })).toBe(DOCX_CONTENT_TYPE);
            expect(documentContentType({ name: 'syllabus.pdf', type: 'application/octet-stream' })).toBe(PDF_CONTENT_TYPE);
        });

        it('rejects other documents, including legacy .doc', () => {
            expect(documentContentType({ name: 'notes.doc', type: 'application/msword' })).toBeNull();
            expect(documentContentType({ name: 'notes.txt', type: 'text/plain' })).toBeNull();
        });
    });

    describe('validateUpload', () => {
        it('accepts a PDF of exactly 15 MB', () => {
            expect(validateUpload({ name: 'big.pdf', type: PDF_CONTENT_TYPE, size: MAX_UPLOAD_BYTES })).toBeNull();
        });

        it('rejects anything over 15 MB, naming the size', () => {
            expect(validateUpload({ name: 'big.pdf', type: PDF_CONTENT_TYPE, size: MAX_UPLOAD_BYTES + 1 })).toBe(
                'big.pdf is 15.0 MB. Files must be 15 MB or smaller.'
            );
        });

        it('rejects empty files and unsupported types', () => {
            expect(validateUpload({ name: 'blank.docx', type: DOCX_CONTENT_TYPE, size: 0 })).toBe('blank.docx is empty.');
            expect(validateUpload({ name: 'scan.png', type: 'image/png', size: 10 })).toBe(
                "scan.png isn't a PDF or Word (.docx) file."
            );
        });
    });

    it('formats file sizes the way people read them', () => {
        expect(formatFileSize(512)).toBe('512 B');
        expect(formatFileSize(842 * 1024)).toBe('842 KB');
        expect(formatFileSize(3.4 * 1024 * 1024)).toBe('3.4 MB');
    });

    describe('describeUpload', () => {
        it.each([
            [{ phase: 'uploading', progress: 0.42 } as const, 'Uploading 42%', 'progress'],
            [{ phase: 'job', job: job('PENDING'), uploadedBefore: false } as const, 'Extracting', 'progress'],
            [{ phase: 'job', job: job('PROCESSING'), uploadedBefore: false } as const, 'Extracting', 'progress'],
            [{ phase: 'job', job: job('EXTRACTED'), uploadedBefore: false } as const, 'Ready for review', 'success'],
            [{ phase: 'job', job: job('COMMITTED'), uploadedBefore: false } as const, 'Committed', 'neutral'],
        ])('labels %o as %s', (state, label, tone) => {
            expect(describeUpload(state)).toMatchObject({ label, tone });
        });

        it('explains failures with the server message', () => {
            expect(
                describeUpload({ phase: 'job', job: job('FAILED', { errorMessage: 'No text layer found.' }), uploadedBefore: false })
            ).toEqual({ label: 'Extraction failed', tone: 'danger', detail: 'No text layer found.' });
            expect(describeUpload({ phase: 'upload-failed', message: 'Too big.' })).toEqual({
                label: 'Upload failed',
                tone: 'danger',
                detail: 'Too big.',
            });
        });
    });

    it('reads the detected course code from the extracted data', () => {
        expect(detectedCourseCode(job('EXTRACTED', { extractedData: { code: ' co2210 ' } }))).toBe('CO2210');
        expect(detectedCourseCode(job('PENDING'))).toBeNull();
        expect(detectedCourseCode(job('EXTRACTED', { extractedData: { code: 42 } }))).toBeNull();
    });
});

describe('staging table from the server (CF-214, CF-215)', () => {
    const local = (localId: string, state: UploadEntry['state'], uploadedAt: number): UploadEntry => ({
        localId,
        fileName: `${localId}.pdf`,
        sizeBytes: 10,
        uploadedAt,
        state,
    });

    it('adds listed jobs, refreshes tracked ones and keeps in-flight uploads, newest first', () => {
        const uploading = local('uploading', { phase: 'uploading', progress: 0.5 }, Date.parse('2026-11-24T10:00:00Z'));
        const tracked = local('tracked', { phase: 'job', job: job('PENDING'), uploadedBefore: false }, Date.parse('2026-11-23T09:00:00Z'));
        const listed = job('COMMITTED', { jobId: 'job-2', filename: 'EE3301.docx', createdAt: '2026-11-23T12:00:00Z' });

        const merged = mergeServerJobs([uploading, tracked], [job('EXTRACTED'), listed]);

        expect(merged.map((entry) => entry.localId)).toEqual(['uploading', 'job-job-2', 'tracked']);
        expect(merged[1]).toEqual({
            localId: 'job-job-2',
            fileName: 'EE3301.docx',
            sizeBytes: null,
            uploadedAt: Date.parse('2026-11-23T12:00:00Z'),
            state: { phase: 'job', job: listed, uploadedBefore: false },
        });
        expect(merged[2].state).toEqual({ phase: 'job', job: job('EXTRACTED'), uploadedBefore: false });
    });

    it('filters and counts rows by what the reviewer can do with them', () => {
        const entries = [
            local('a', { phase: 'uploading', progress: 0 }, 1),
            local('b', { phase: 'job', job: job('PROCESSING'), uploadedBefore: false }, 2),
            local('c', { phase: 'job', job: job('EXTRACTED'), uploadedBefore: false }, 3),
            local('d', { phase: 'job', job: job('COMMITTED'), uploadedBefore: false }, 4),
            local('e', { phase: 'job', job: job('FAILED'), uploadedBefore: false }, 5),
            local('f', { phase: 'upload-failed', message: 'Too big.' }, 6),
        ];

        expect(countUploads(entries)).toEqual({ all: 6, active: 2, review: 1, committed: 1, failed: 2 });
        expect(filterUploads(entries, 'failed').map((entry) => entry.localId)).toEqual(['e', 'f']);
        expect(filterUploads(entries, 'all')).toHaveLength(6);
    });

    it('reads who uploaded and committed a job, treating blanks as unknown', () => {
        expect(jobAudit(job('COMMITTED', { uploadedBy: 'reviewer', committedBy: 'admin' }))).toEqual({
            uploadedBy: 'reviewer',
            committedBy: 'admin',
        });
        expect(jobAudit(job('PENDING', { uploadedBy: ' ' }))).toEqual({ uploadedBy: null, committedBy: null });
    });
});

describe('hash routes (CF-214)', () => {
    it.each([
        ['', { name: 'planner' }],
        ['#/', { name: 'planner' }],
        ['#/somewhere-else', { name: 'planner' }],
        [MIS_UPLOADS_HASH, { name: 'mis-uploads' }],
        [`${MIS_UPLOADS_HASH}/`, { name: 'mis-uploads' }],
        [misReviewHash('3f2a-job'), { name: 'mis-review', jobId: '3f2a-job' }],
        ['#/admin/uploads/%E0%A4%A/review', { name: 'admin-overview' }],
    ])('parses %j', (hash, route) => {
        expect(parseHashRoute(hash)).toEqual(route);
    });

    it('round-trips job IDs that need encoding', () => {
        expect(parseHashRoute(misReviewHash('a/b c'))).toEqual({ name: 'mis-review', jobId: 'a/b c' });
    });
});
