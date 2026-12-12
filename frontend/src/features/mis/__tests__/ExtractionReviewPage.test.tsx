// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MIS_UPLOADS_HASH, misReviewHash } from '@/core/hashRoute';
import { useProgramCatalogStore } from '@/core/programCatalog';
import { getProgram } from '@/data/mockCourses';
import { jsonResponse, tokenResponse } from '@/features/admin/__tests__/authFixtures';
import { useAuthStore } from '@/features/admin/store/authStore';
import { POLL_INTERVAL_MS } from '@/features/mis/hooks/useExtractionJobPolling';
import { ExtractionReviewPage } from '@/features/mis/pages/ExtractionReviewPage';
import { useUploadQueueStore } from '@/features/mis/store/uploadQueueStore';
import type { ExtractionJob } from '@/features/mis/utils/uploadRules';
import { confidentScores, extractedCourse, extractionJob } from './reviewFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();
const JOB_URL = '/api/v1/extraction/jobs/job-1';

type Handler = (init?: RequestInit) => Response | Promise<Response>;

/** Answers each request by "METHOD url"; anything unexpected fails loudly. */
function serve(handlers: Record<string, Handler>) {
    fetchMock.mockImplementation(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        const handler = handlers[key];
        if (!handler) throw new Error(`Unexpected request: ${key}`);
        return handler(init);
    });
}

const readyJob = (program: 'CE' | 'EE', overrides: Partial<ExtractionJob> = {}) =>
    extractionJob('EXTRACTED', {
        extractedData: extractedCourse(program),
        confidenceScores: confidentScores(),
        uploadedBy: 'reviewer',
        ...overrides,
    });

const page = () => document.body.textContent ?? '';
const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const field = (name: string) => query(`[data-testid="review-field-${name}"]`);
const buttonNamed = (name: string) =>
    Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === name);
const linkNamed = (name: string) => Array.from(document.querySelectorAll('a')).find((link) => link.textContent?.trim() === name);
const commitCalls = () => fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/commit') && init?.method === 'POST');

async function flush() {
    await act(() => vi.advanceTimersByTimeAsync(0));
}

function typeInto(element: HTMLInputElement | null, value: string) {
    if (!element) throw new Error('input missing');
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function click(element: HTMLElement | undefined | null) {
    if (!element) throw new Error('element missing');
    act(() => element.click());
    await flush();
}

describe('ExtractionReviewPage (CF-215)', () => {
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        localStorage.clear();
        useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 3_600_000, user: tokenResponse().user });
        useUploadQueueStore.setState({ entries: [] });
        useProgramCatalogStore.setState({ livePrograms: {} });
        document.body.innerHTML = '';
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    async function open(jobId = 'job-1') {
        act(() => root.render(<ExtractionReviewPage jobId={jobId} />));
        await flush();
    }

    it('shows a loading state until the job arrives', () => {
        fetchMock.mockReturnValue(new Promise(() => {}));
        act(() => root.render(<ExtractionReviewPage jobId="job-1" />));

        expect(page()).toContain('Loading this upload…');
    });

    it('explains when the upload is no longer on the server', async () => {
        serve({ [`GET ${JOB_URL}`]: () => jsonResponse({ detail: 'Not found' }, 404) });
        await open();

        expect(page()).toContain('This upload is no longer on the server');
        expect(linkNamed('Go to uploads')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
    });

    it('offers a retry when the job cannot be loaded', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        await open();
        expect(page()).toContain("We couldn't load this upload");

        serve({ [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE') }) });
        await click(buttonNamed('Try again'));

        expect(query<HTMLInputElement>('#review-code')?.value).toBe('EC3301');
    });

    it('shows why extraction failed and links back to upload again', async () => {
        serve({
            [`GET ${JOB_URL}`]: () =>
                jsonResponse({ success: true, data: extractionJob('FAILED', { errorMessage: 'No readable text in this PDF.' }) }),
        });
        await open();

        expect(page()).toContain('No readable text in this PDF.');
        expect(linkNamed('Upload again')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
        expect(query('form')).toBeNull();
    });

    it('summarises a committed job read-only', async () => {
        serve({
            [`GET ${JOB_URL}`]: () =>
                jsonResponse({
                    success: true,
                    data: extractionJob('COMMITTED', { committedCourseId: 'EE3301', committedBy: 'admin' }),
                }),
        });
        await open();

        expect(page()).toContain('Already in the catalog');
        expect(page()).toContain('committed as EE3301 by admin');
        expect(query('form')).toBeNull();
    });

    it('waits for a job that is still extracting, then opens the form', async () => {
        let reads = 0;
        serve({
            [`GET ${JOB_URL}`]: () => {
                reads += 1;
                return jsonResponse({ success: true, data: reads < 2 ? extractionJob('PROCESSING') : readyJob('EE') });
            },
        });
        await open();
        expect(page()).toContain('Still reading this syllabus');
        expect(query('[role="progressbar"]')).not.toBeNull();

        await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

        expect(query<HTMLInputElement>('#review-code')?.value).toBe('EE3301');
        await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3));
        expect(reads).toBe(2);
    });

    describe.each([
        ['CE', 'computer-eng', 'EC3301', 'EC3202'],
        ['EE', 'electrical-eng', 'EE3301', 'EE3202'],
    ] as const)('reviewing a %s syllabus', (program, programId, code, prerequisite) => {
        it('prefills the form, badges each field and counts the ones to check', async () => {
            serve({
                [`GET ${JOB_URL}`]: () =>
                    jsonResponse({
                        success: true,
                        data: readyJob(program, { confidenceScores: confidentScores({ title: 0.8, contactHours: 0.4 }) }),
                    }),
            });
            await open();

            expect(query<HTMLSelectElement>('#review-programId')?.value).toBe(programId);
            expect(query<HTMLInputElement>('#review-code')?.value).toBe(code);
            expect(query<HTMLInputElement>('#review-title')?.value).toBe('Analog Electronics');
            expect(query('[data-testid="rule-preview"]')?.textContent).toContain(prerequisite);
            expect(query('[data-testid="review-prerequisite-text"]')?.textContent).toContain(
                `${prerequisite} Data Structures and Algorithms`
            );
            expect(page()).toContain('The syllabus states 45 hours in total.');
            expect(page()).toContain('Uploaded by reviewer');

            expect(query('[data-testid="review-check-summary"]')?.textContent).toContain('2 fields need checking');
            expect(field('title')?.getAttribute('data-confidence')).toBe('check');
            expect(field('title')?.textContent).toContain('Check this');
            expect(field('contactHours')?.getAttribute('data-confidence')).toBe('low');
            expect(field('contactHours')?.textContent).toContain('Low confidence — please verify');
            expect(field('code')?.textContent).toContain('High confidence');
            expect(query('#review-title')?.getAttribute('aria-describedby')).toBe('review-title-confidence');
        });

        it('commits after confirming, then offers the next upload', async () => {
            const committedJob = readyJob(program, { status: 'COMMITTED', committedCourseId: code });
            serve({
                [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob(program) }),
                [`POST ${JOB_URL}/commit`]: () =>
                    jsonResponse({
                        success: true,
                        data: { job: committedJob, course: { id: code, code, title: 'Analog Electronics', totalCredits: 3 } },
                    }),
                'GET /api/v1/extraction/jobs?status=EXTRACTED&limit=5': () =>
                    jsonResponse({ success: true, data: [readyJob(program), extractionJob('EXTRACTED', { jobId: 'job-2' })] }),
            });
            await open();

            await click(buttonNamed('Commit to catalog'));
            expect(commitCalls()).toHaveLength(0);
            expect(query('#review-confirm-text')?.textContent).toContain(`Commit ${code} · Analog Electronics`);
            expect(document.activeElement?.textContent).toBe('Yes, commit');

            await click(buttonNamed('Yes, commit'));

            const [, init] = commitCalls()[0];
            expect(JSON.parse(String(init?.body))).toMatchObject({
                code,
                programId,
                totalCredits: 3,
                prerequisiteRule: { type: 'COURSE', courseId: prerequisite },
            });
            const success = query('[data-testid="review-commit-success"]');
            expect(success?.textContent).toContain(`${code} · Analog Electronics`);
            expect(linkNamed('Review next upload')?.getAttribute('href')).toBe(misReviewHash('job-2'));
            expect(linkNamed('Back to uploads')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
            expect(useUploadQueueStore.getState().entries[0].state).toMatchObject({ phase: 'job', job: { status: 'COMMITTED' } });
        });
    });

    it('checks the form before committing and points at the problem', async () => {
        serve({ [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE') }) });
        await open();

        typeInto(query<HTMLInputElement>('#review-title'), '  ');
        typeInto(query<HTMLInputElement>('#review-totalCredits'), '13');
        await click(buttonNamed('Commit to catalog'));

        expect(query('[role="alert"]')?.textContent).toContain('Check the highlighted fields.');
        expect(query('#review-title')?.getAttribute('aria-invalid')).toBe('true');
        expect(field('totalCredits')?.textContent).toContain('Enter whole credits from 1 to 12.');
        expect(document.activeElement?.id).toBe('review-title');
        expect(query('#review-confirm-text')).toBeNull();
        expect(commitCalls()).toHaveLength(0);
    });

    it('asks for the program when the code is new to both catalogs', async () => {
        serve({
            [`GET ${JOB_URL}`]: () =>
                jsonResponse({ success: true, data: readyJob('CE', { extractedData: extractedCourse('CE', { code: 'EC9001' }) }) }),
        });
        await open();

        expect(query<HTMLSelectElement>('#review-programId')?.value).toBe('');
        await click(buttonNamed('Commit to catalog'));

        expect(field('programId')?.textContent).toContain('Choose the program this course belongs to.');
        expect(commitCalls()).toHaveLength(0);
    });

    it('places server validation errors on their fields', async () => {
        serve({
            [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('EE') }),
            [`POST ${JOB_URL}/commit`]: () =>
                jsonResponse(
                    {
                        detail: [
                            { loc: ['body', 'title'], msg: 'Title is already used by EE3302.', type: 'value_error' },
                            { loc: ['body', 'prerequisiteRule', 'courseId'], msg: 'Prerequisite EE3202 is retired.', type: 'value_error' },
                        ],
                    },
                    422
                ),
        });
        await open();

        await click(buttonNamed('Commit to catalog'));
        await click(buttonNamed('Yes, commit'));

        expect(field('title')?.textContent).toContain('Title is already used by EE3302.');
        expect(field('prerequisiteRule')?.textContent).toContain('Prerequisite EE3202 is retired.');
        expect(buttonNamed('Commit to catalog')).toBeDefined();
    });

    it('explains an already committed syllabus', async () => {
        serve({
            [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE') }),
            [`POST ${JOB_URL}/commit`]: () => jsonResponse({ detail: 'This extraction job has already been committed.' }, 409),
        });
        await open();

        await click(buttonNamed('Commit to catalog'));
        await click(buttonNamed('Yes, commit'));

        const alert = query('[role="alert"]');
        expect(alert?.textContent).toContain('This syllabus was already committed, so nothing was changed.');
        expect(alert?.querySelector('a')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
    });

    it('reassures that nothing was saved when the server cannot be reached, keeping the edits', async () => {
        serve({
            [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE') }),
            [`POST ${JOB_URL}/commit`]: () => Promise.reject(new TypeError('Failed to fetch')),
        });
        await open();
        typeInto(query<HTMLInputElement>('#review-title'), 'Analog Electronics I');

        await click(buttonNamed('Commit to catalog'));
        await click(buttonNamed('Yes, commit'));

        expect(query('[role="alert"]')?.textContent).toContain('nothing was saved');
        expect(query<HTMLInputElement>('#review-title')?.value).toBe('Analog Electronics I');
    });

    it('says when the original document was not kept', async () => {
        serve({ [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE', { hasDocument: false }) }) });
        await open();

        expect(page()).toContain("The original file isn't stored for this upload");
        expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/document'))).toBe(false);
    });

    it('previews a stored PDF from a blob URL, toggles it on phones and revokes it on leave', async () => {
        const createObjectURL = vi.fn(() => 'blob:syllabus-1');
        const revokeObjectURL = vi.fn();
        vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
        serve({
            [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob('CE', { hasDocument: true }) }),
            [`GET ${JOB_URL}/document`]: () => new Response(new TextEncoder().encode('%PDF-1.7'), { status: 200 }),
        });
        await open();

        const frame = query<HTMLIFrameElement>('[data-testid="review-document-frame"]');
        expect(frame?.getAttribute('src')).toBe('blob:syllabus-1');
        expect(frame?.getAttribute('title')).toBe('Syllabus document: EC3301 MIS.pdf');
        expect(linkNamed('Open in new tab')?.getAttribute('href')).toBe('blob:syllabus-1');

        const toggle = buttonNamed('View document');
        expect(toggle?.getAttribute('aria-expanded')).toBe('false');
        await click(toggle);
        expect(buttonNamed('Hide document')?.getAttribute('aria-expanded')).toBe('true');

        act(() => root.render(<ExtractionReviewPage jobId="job-2" />));
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:syllabus-1');
    });
    it.each([
        ['computer-eng', 'CE', 'EC9901'],
        ['electrical-eng', 'EE', 'EE9901'],
    ] as const)('checks a %s review against the live catalog, which knows courses added since the bundle', async (programId, program, code) => {
        const bundled = getProgram(programId);
        const liveOnly = { ...bundled.courses[0], id: code, code, title: 'Added in the portal' };
        serve({
            [`GET ${JOB_URL}`]: () => jsonResponse({ success: true, data: readyJob(program, { extractedData: extractedCourse(program, { code }) }) }),
            [`GET /api/programs/${programId}`]: () => jsonResponse({ ...bundled, baskets: [], courses: [...bundled.courses, liveOnly] }),
        });
        await open();
        expect(page()).not.toContain(`${code} is already in`);

        const programSelect = query<HTMLSelectElement>('#review-programId');
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(programSelect, programId);
            programSelect?.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await flush();
        await flush();

        expect(page()).toContain(`${code} is already in ${bundled.name}. Committing replaces its details.`);
    });
});
