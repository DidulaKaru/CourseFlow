import { resolveApiUrl } from '@/core/api';
import { adminFetch, useAuthStore } from '@/features/admin/store/authStore';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import type { ExtractionCommitRequest } from '@/features/mis/utils/reviewForm';
import { documentContentType } from '@/features/mis/utils/uploadRules';
import type { ExtractionJob } from '@/features/mis/utils/uploadRules';

export type UploadResult =
    | { ok: true; job: ExtractionJob; uploadedBefore: boolean }
    | { ok: false; message: string };

export type FetchJobResult = { ok: true; job: ExtractionJob } | { ok: false; message: string; gone: boolean };

export const UPLOAD_SESSION_ENDED_MESSAGE = 'Your session has ended. Sign in again to upload.';
export const UPLOAD_NOT_PERMITTED_MESSAGE = "Your account isn't permitted to upload syllabi.";
export const UPLOAD_NETWORK_ERROR_MESSAGE = "We couldn't reach the server. Check your connection and try again.";
const UPLOAD_FAILED_MESSAGE = 'Something went wrong uploading this file. Please try again.';

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function jobFrom(body: unknown): ExtractionJob | null {
    const data = (body as { data?: ExtractionJob } | null)?.data;
    return data && typeof data.jobId === 'string' ? data : null;
}

function detailFrom(body: unknown): string | null {
    const detail = (body as { detail?: unknown } | null)?.detail;
    return typeof detail === 'string' ? detail : null;
}

/**
 * POST /api/v1/extraction/upload (multipart field `file`). Uses XMLHttpRequest because fetch
 * cannot report upload progress. Like adminFetch, a 401 signs the user out.
 */
export function uploadSyllabus(file: File, onProgress: (fraction: number) => void): Promise<UploadResult> {
    const contentType = documentContentType(file) ?? file.type;
    const form = new FormData();
    form.append('file', new File([file], file.name, { type: contentType }));

    return new Promise((resolve) => {
        const request = new XMLHttpRequest();
        request.open('POST', resolveApiUrl('/api/v1/extraction/upload'));
        request.setRequestHeader('Accept', 'application/json');
        const { token } = useAuthStore.getState();
        if (token !== null) request.setRequestHeader('Authorization', `Bearer ${token}`);

        request.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
        };
        request.onerror = () => resolve({ ok: false, message: UPLOAD_NETWORK_ERROR_MESSAGE });
        request.onload = () => {
            const body = parseJson(request.responseText);
            const job = jobFrom(body);
            if ((request.status === 200 || request.status === 202) && job) {
                resolve({ ok: true, job, uploadedBefore: request.status === 200 });
                return;
            }
            if (request.status === 401) {
                useAuthStore.getState().logout();
                resolve({ ok: false, message: UPLOAD_SESSION_ENDED_MESSAGE });
                return;
            }
            if (request.status === 403) {
                resolve({ ok: false, message: UPLOAD_NOT_PERMITTED_MESSAGE });
                return;
            }
            resolve({ ok: false, message: detailFrom(body) ?? UPLOAD_FAILED_MESSAGE });
        };
        request.send(form);
    });
}

/** GET /api/v1/extraction/jobs/{jobId}. `gone` means the server no longer knows the job. */
export async function fetchExtractionJob(jobId: string): Promise<FetchJobResult> {
    let response: Response;
    try {
        response = await adminFetch(`/api/v1/extraction/jobs/${encodeURIComponent(jobId)}`);
    } catch {
        return { ok: false, message: UPLOAD_NETWORK_ERROR_MESSAGE, gone: false };
    }
    const body: unknown = await response.json().catch(() => null);
    const job = jobFrom(body);
    if (response.ok && job) return { ok: true, job };
    if (response.status === 404) {
        return { ok: false, message: 'This upload is no longer on the server. Upload the file again.', gone: true };
    }
    return { ok: false, message: detailFrom(body) ?? UPLOAD_FAILED_MESSAGE, gone: false };
}

export type ListJobsResult = { ok: true; jobs: ExtractionJob[] } | { ok: false; message: string };

/** GET /api/v1/extraction/jobs, newest first. Lets the staging table and dashboard survive a refresh. */
export async function listExtractionJobs(
    options: { status?: ExtractionJob['status']; limit?: number } = {}
): Promise<ListJobsResult> {
    const query = new URLSearchParams();
    if (options.status) query.set('status', options.status);
    if (options.limit !== undefined) query.set('limit', String(options.limit));
    const suffix = query.size > 0 ? `?${query.toString()}` : '';
    let response: Response;
    try {
        response = await adminFetch(`/api/v1/extraction/jobs${suffix}`);
    } catch {
        return { ok: false, message: UPLOAD_NETWORK_ERROR_MESSAGE };
    }
    const body: unknown = await response.json().catch(() => null);
    const jobs = (body as { data?: unknown } | null)?.data;
    if (response.ok && Array.isArray(jobs)) return { ok: true, jobs: jobs as ExtractionJob[] };
    return { ok: false, message: detailFrom(body) ?? "We couldn't load your uploads. Please try again." };
}

export type FetchDocumentResult =
    | { ok: true; blob: Blob }
    | { ok: false; missing: boolean; message: string };

/**
 * GET /api/v1/extraction/jobs/{jobId}/document: the uploaded file itself. `missing` means the server
 * never stored it (uploads from before documents were kept) or the job is gone.
 */
export async function fetchJobDocument(jobId: string, contentType: string): Promise<FetchDocumentResult> {
    let response: Response;
    try {
        response = await adminFetch(`/api/v1/extraction/jobs/${encodeURIComponent(jobId)}/document`);
    } catch {
        return { ok: false, missing: false, message: "We couldn't load the document. Check your connection and try again." };
    }
    if (response.status === 404) {
        return { ok: false, missing: true, message: "The original file isn't stored for this upload." };
    }
    if (!response.ok) {
        return { ok: false, missing: false, message: "We couldn't load the document. Please try again." };
    }
    const bytes = await response.arrayBuffer();
    // Declare the job's type so the browser's PDF viewer renders it rather than offering a download.
    return { ok: true, blob: new Blob([bytes], { type: contentType }) };
}

export const COMMIT_NETWORK_ERROR_MESSAGE =
    "We couldn't reach the server, so nothing was saved. Your changes are still here. Check your connection and try again.";
const COMMIT_FAILED_MESSAGE = 'Something went wrong committing this course, so nothing was saved. Please try again.';
export const COMMIT_SESSION_ENDED_MESSAGE = 'Your session has ended, so nothing was saved. Sign in again to commit.';
export const COMMIT_NOT_PERMITTED_MESSAGE = "Your account isn't permitted to commit syllabi to the catalog.";

export type CommitResult =
    | { ok: true; job: ExtractionJob; course: AdminCourse }
    | { ok: false; kind: 'invalid'; detail: unknown }
    | { ok: false; kind: 'conflict'; message: string; alreadyCommitted: boolean }
    | { ok: false; kind: 'failed'; message: string };

/** POST /api/v1/extraction/jobs/{jobId}/commit with the reviewed course. */
export async function commitExtractionJob(jobId: string, request: ExtractionCommitRequest): Promise<CommitResult> {
    let response: Response;
    try {
        response = await adminFetch(`/api/v1/extraction/jobs/${encodeURIComponent(jobId)}/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
        });
    } catch {
        return { ok: false, kind: 'failed', message: COMMIT_NETWORK_ERROR_MESSAGE };
    }
    const body: unknown = await response.json().catch(() => null);
    const result = (body as { data?: { job?: ExtractionJob; course?: AdminCourse } } | null)?.data;
    if (response.ok && result?.job && result.course) return { ok: true, job: result.job, course: result.course };

    const detail = (body as { detail?: unknown } | null)?.detail;
    switch (response.status) {
        case 401:
            return { ok: false, kind: 'failed', message: COMMIT_SESSION_ENDED_MESSAGE };
        case 403:
            return { ok: false, kind: 'failed', message: COMMIT_NOT_PERMITTED_MESSAGE };
        case 409: {
            const message = typeof detail === 'string' ? detail : 'This course conflicts with the catalog.';
            return { ok: false, kind: 'conflict', message, alreadyCommitted: /already been committed/i.test(message) };
        }
        case 422:
            return { ok: false, kind: 'invalid', detail };
        default:
            return { ok: false, kind: 'failed', message: typeof detail === 'string' ? detail : COMMIT_FAILED_MESSAGE };
    }
}
