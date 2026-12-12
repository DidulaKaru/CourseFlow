// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { ADMIN_COURSES_HASH, ADMIN_HASH, MIS_UPLOADS_HASH, PLANNER_HASH, misReviewHash } from '@/core/hashRoute';
import { AdminPortal } from '@/features/admin/portal/AdminPortal';
import { INVALID_CREDENTIALS_MESSAGE, NETWORK_ERROR_MESSAGE, useAuthStore } from '@/features/admin/store/authStore';
import type { ExtractionJob, ExtractionJobStatus } from '@/features/mis/utils/uploadRules';
import { ADMIN_PERMISSIONS, REVIEWER_PERMISSIONS, jsonResponse, tokenResponse } from './authFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();

const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const queryAll = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const byTestId = (id: string) => query(`[data-testid="${id}"]`);
const textOf = (selector: string) => queryAll(selector).map((element) => element.textContent?.trim());
const navLabels = (navTestId: string) => textOf(`[data-testid="${navTestId}"] ul a`);
const linkTo = (href: string, text: string) =>
    queryAll(`a[href="${href}"]`).find((link) => link.textContent?.includes(text));

function typeInto(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        setValue?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

function goTo(hash: string) {
    act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
}

function signInAs(role: 'ADMIN' | 'FACULTY_REVIEWER') {
    const user =
        role === 'ADMIN'
            ? { username: 'registrar', role, permissions: ADMIN_PERMISSIONS }
            : { username: 'lecturer', role, permissions: REVIEWER_PERMISSIONS };
    act(() => useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 60_000, user }));
}

function job(jobId: string, status: ExtractionJobStatus, day: number): ExtractionJob {
    const createdAt = `2026-11-${String(day).padStart(2, '0')}T09:00:00Z`;
    return { jobId, filename: `${jobId}.pdf`, contentType: 'application/pdf', fileHash: jobId, status, hasDocument: true, createdAt, updatedAt: createdAt };
}

/** Lets pending fetch promises (and the state updates after them) settle. */
async function settle() {
    await act(async () => {
        await Promise.resolve();
    });
}

describe('AdminPortal (CF-215)', () => {
    let root: Root;

    async function renderAt(hash: string) {
        act(() => {
            window.location.hash = hash;
        });
        act(() => root.render(<AdminPortal />));
        await settle();
    }

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        fetchMock.mockImplementation(async () => jsonResponse({ success: true, data: [] }));
        localStorage.clear();
        useAuthStore.getState().logout();
        document.body.innerHTML = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        window.location.hash = '';
        vi.unstubAllGlobals();
    });

    describe('staff sign-in page', () => {
        it('is a full page with labelled fields, autocomplete hints and a way back to the planner', async () => {
            await renderAt(ADMIN_HASH);

            expect(byTestId('staff-sign-in-page')).not.toBeNull();
            expect(query('h1')?.textContent).toBe('Staff sign in');
            expect(query('#staff-username')?.getAttribute('autocomplete')).toBe('username');
            expect(query('#staff-password')?.getAttribute('autocomplete')).toBe('current-password');
            expect(query('label[for="staff-password"]')?.textContent).toBe('Password');
            expect(document.activeElement?.id).toBe('staff-username');
            expect(linkTo(PLANNER_HASH, 'Back to the planner')).toBeDefined();
            expect(byTestId('staff-portal')).toBeNull();
        });

        it('waits for both fields before allowing sign in', async () => {
            await renderAt(ADMIN_HASH);
            const submit = query<HTMLButtonElement>('button[type="submit"]')!;

            expect(submit.disabled).toBe(true);
            typeInto(query<HTMLInputElement>('#staff-username')!, 'registrar');
            expect(submit.disabled).toBe(true);
            typeInto(query<HTMLInputElement>('#staff-password')!, 'secret');
            expect(submit.disabled).toBe(false);
        });

        it('shows and hides the password', async () => {
            await renderAt(ADMIN_HASH);
            const toggle = byTestId('staff-password-toggle')!;

            expect(query('#staff-password')?.getAttribute('type')).toBe('password');
            expect(toggle.getAttribute('aria-label')).toBe('Show password');
            act(() => toggle.click());
            expect(query('#staff-password')?.getAttribute('type')).toBe('text');
            expect(toggle.getAttribute('aria-label')).toBe('Hide password');
            act(() => toggle.click());
            expect(query('#staff-password')?.getAttribute('type')).toBe('password');
        });

        it.each([
            [401, INVALID_CREDENTIALS_MESSAGE],
            [0, NETWORK_ERROR_MESSAGE],
        ])('explains a failed sign in (status %i) and keeps the username', async (status, message) => {
            if (status === 0) fetchMock.mockRejectedValueOnce(new TypeError('offline'));
            else fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'nope' }, status));
            await renderAt(ADMIN_HASH);

            typeInto(query<HTMLInputElement>('#staff-username')!, 'registrar');
            typeInto(query<HTMLInputElement>('#staff-password')!, 'wrong');
            await act(async () => {
                query<HTMLButtonElement>('button[type="submit"]')!.click();
            });

            expect(query('[role="alert"]')?.textContent).toContain(message);
            expect(query<HTMLInputElement>('#staff-username')?.value).toBe('registrar');
            expect(query<HTMLInputElement>('#staff-password')?.value).toBe('');
            expect(byTestId('staff-portal')).toBeNull();
        });

        it('signs in and opens the overview at the same address', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse()));
            await renderAt(ADMIN_HASH);

            typeInto(query<HTMLInputElement>('#staff-username')!, ' registrar ');
            typeInto(query<HTMLInputElement>('#staff-password')!, 'secret');
            await act(async () => {
                query<HTMLButtonElement>('button[type="submit"]')!.click();
            });
            await settle();

            expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ username: 'registrar', password: 'secret' });
            expect(byTestId('staff-sign-in-page')).toBeNull();
            expect(byTestId('staff-portal')).not.toBeNull();
            expect(query('h1')?.textContent).toBe('Welcome back, registrar');
            expect(window.location.hash).toBe(ADMIN_HASH);
        });
    });

    describe('portal shell', () => {
        it('shows an administrator their name, role and every section', async () => {
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);

            expect(byTestId('staff-username')?.textContent).toBe('registrar');
            expect(textOf('header [data-testid="staff-role-chip"]')).toEqual(['Administrator']);
            expect(navLabels('portal-sidebar')).toEqual(['Overview', 'Courses', 'Baskets', 'Syllabus uploads', 'Accounts']);
            expect(navLabels('portal-tab-bar')).toEqual(['Overview', 'Courses', 'Baskets', 'Syllabus uploads', 'Accounts']);
            expect(query('[data-testid="portal-sidebar"] a[aria-current="page"]')?.getAttribute('href')).toBe(ADMIN_HASH);
            expect(linkTo(PLANNER_HASH, 'Back to the planner')).toBeDefined();
        });

        it('shows a lecturer only the sections they can use', async () => {
            signInAs('FACULTY_REVIEWER');
            await renderAt(ADMIN_HASH);

            expect(textOf('header [data-testid="staff-role-chip"]')).toEqual(['Lecturer']);
            expect(navLabels('portal-sidebar')).toEqual(['Overview', 'Syllabus uploads']);
            expect(navLabels('portal-tab-bar')).toEqual(['Overview', 'Syllabus uploads']);
            expect(query(`a[href="${ADMIN_COURSES_HASH}"]`)).toBeNull();
        });

        it('marks the uploads section current while a review is open', async () => {
            signInAs('FACULTY_REVIEWER');
            await renderAt(MIS_UPLOADS_HASH);

            expect(byTestId('mis-ingestion-page')).not.toBeNull();
            expect(query('[data-testid="portal-tab-bar"] a[aria-current="page"]')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
            goTo(misReviewHash('job-1'));
            expect(query('[data-testid="portal-tab-bar"] a[aria-current="page"]')?.getAttribute('href')).toBe(MIS_UPLOADS_HASH);
        });

        it('returns to the sign-in page on sign out', async () => {
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);

            act(() => byTestId('staff-sign-out')!.click());

            expect(useAuthStore.getState().token).toBeNull();
            expect(byTestId('staff-portal')).toBeNull();
            expect(byTestId('staff-sign-in-page')).not.toBeNull();
        });

        it('falls back to the overview for unknown portal addresses', async () => {
            signInAs('ADMIN');
            await renderAt('#/admin/no-such-page');

            expect(query('h1')?.textContent).toBe('Welcome back, registrar');
        });
    });

    describe('role gating', () => {
        it('tells a lecturer at the courses address that only administrators edit courses', async () => {
            signInAs('FACULTY_REVIEWER');
            await renderAt(ADMIN_COURSES_HASH);

            expect(byTestId('portal-not-permitted')).not.toBeNull();
            expect(query('h1')?.textContent).toBe('Only administrators can edit courses');
            expect(linkTo(ADMIN_HASH, 'Back to the overview')).toBeDefined();
            expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/v1/courses'))).toBe(false);
        });

        it('opens the courses page for an administrator', async () => {
            signInAs('ADMIN');
            await renderAt(ADMIN_COURSES_HASH);

            expect(byTestId('portal-not-permitted')).toBeNull();
            expect(query('h1')?.textContent).toBe('Courses');
        });

        it('keeps an account without upload permission off the uploads page', async () => {
            act(() =>
                useAuthStore.setState({
                    token: 'token-1',
                    expiresAt: Date.now() + 60_000,
                    user: { username: 'auditor', role: 'FACULTY_REVIEWER', permissions: [] },
                })
            );
            await renderAt(MIS_UPLOADS_HASH);

            expect(byTestId('mis-ingestion-page')).toBeNull();
            expect(query('h1')?.textContent).toBe("Your account can't upload syllabi");
            expect(navLabels('portal-sidebar')).toEqual(['Overview']);
        });
    });

    describe('overview', () => {
        const jobs = [
            job('ready-1', 'EXTRACTED', 20),
            job('ready-2', 'EXTRACTED', 26),
            job('queued', 'PENDING', 21),
            job('running', 'PROCESSING', 25),
            job('broken', 'FAILED', 22),
            job('done-1', 'COMMITTED', 24),
            job('done-2', 'COMMITTED', 23),
        ];
        const countOf = (key: string) => query(`[data-testid="job-count-${key}"] [data-testid="job-count-value"]`)?.textContent;

        it('counts uploads by status from the jobs endpoint', async () => {
            fetchMock.mockImplementation(async () => jsonResponse({ success: true, data: jobs }));
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe('/api/v1/extraction/jobs?limit=200');
            expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
            expect(countOf('waitingForReview')).toBe('2');
            expect(countOf('processing')).toBe('2');
            expect(countOf('failed')).toBe('1');
            expect(countOf('committed')).toBe('2');
        });

        it('links the five most recent uploads to their review pages, newest first', async () => {
            fetchMock.mockImplementation(async () => jsonResponse({ success: true, data: jobs }));
            signInAs('FACULTY_REVIEWER');
            await renderAt(ADMIN_HASH);

            const recent = queryAll('[data-testid="recent-job"]');
            expect(recent.map((link) => link.getAttribute('href'))).toEqual(
                ['ready-2', 'running', 'done-1', 'done-2', 'broken'].map(misReviewHash)
            );
            expect(textOf('[data-testid="recent-job-status"]')).toEqual([
                'Ready for review',
                'Extracting',
                'Committed',
                'Committed',
                'Extraction failed',
            ]);
        });

        it('explains the lecturer role and offers only the actions a lecturer has', async () => {
            signInAs('FACULTY_REVIEWER');
            await renderAt(ADMIN_HASH);

            expect(query('main')?.textContent).toContain('As a lecturer you can upload syllabi and review what was extracted');
            expect(linkTo(MIS_UPLOADS_HASH, 'Upload a syllabus')).toBeDefined();
            expect(linkTo(ADMIN_COURSES_HASH, 'Manage courses')).toBeUndefined();
        });

        it('offers administrators both quick actions', async () => {
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);

            expect(query('main')?.textContent).toContain('As an administrator you can edit courses');
            expect(linkTo(MIS_UPLOADS_HASH, 'Upload a syllabus')).toBeDefined();
            expect(linkTo(ADMIN_COURSES_HASH, 'Manage courses')).toBeDefined();
        });

        it('shows a friendly empty state with the next step when nothing was uploaded', async () => {
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);

            expect(query('main')?.textContent).toContain('No syllabi uploaded yet.');
            expect(linkTo(MIS_UPLOADS_HASH, 'Go to syllabus uploads')).toBeDefined();
            expect(byTestId('job-count-waitingForReview')).toBeNull();
        });

        it('shows loading, then an error with a retry that loads again', async () => {
            let resolveJobs: (response: Response) => void = () => undefined;
            fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (resolveJobs = resolve)));
            signInAs('ADMIN');
            await renderAt(ADMIN_HASH);
            expect(query('[role="status"]')?.textContent).toContain('Loading your uploads');

            await act(async () => resolveJobs(jsonResponse({ detail: 'Database is asleep.' }, 503)));
            expect(query('[role="alert"]')?.textContent).toContain('Database is asleep.');

            fetchMock.mockImplementationOnce(async () => jsonResponse({ success: true, data: jobs }));
            const retry = queryAll('button').find((button) => button.textContent?.includes('Try again'))!;
            act(() => retry.click());
            await settle();

            expect(query('[role="alert"]')).toBeNull();
            expect(countOf('waitingForReview')).toBe('2');
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });
    });
});
