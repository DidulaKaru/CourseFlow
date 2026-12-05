// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { getProgram, getProgramCourses } from '@/data/mockCourses';
import { UNKNOWN_PROGRAM_MESSAGE } from '@/features/admin/api/courses';
import { CoursesPage } from '@/features/admin/portal/CoursesPage';
import { useAuthStore } from '@/features/admin/store/authStore';
import { useCatalogEditsStore } from '@/features/admin/store/catalogEditsStore';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { jsonResponse, tokenResponse } from './authFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();

const adminCourses = (programId: string): AdminCourse[] =>
    getProgramCourses(programId).map((course) => ({ ...course, updatedAt: null }));

const ceCourses = adminCourses('computer-eng');
const eeCourses = adminCourses('electrical-eng');

const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const queryAll = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const rows = () => queryAll('[data-testid="course-row"]');
const rowFor = (code: string) => rows().find((row) => row.textContent?.includes(code));
const buttonNamed = (name: string) => queryAll('button').find((button) => button.textContent?.trim() === name);
const requestedUrls = () => fetchMock.mock.calls.map(([url]) => String(url));

function typeInto(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        setValue?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function settle() {
    await act(async () => {
        await Promise.resolve();
    });
}

/** Answers course list requests per program; anything else falls through to `otherwise`. */
function serveCourses(byProgram: Record<string, Response | (() => Response)>, otherwise?: (url: string, init?: RequestInit) => Response) {
    fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const programId = new URL(url, 'http://localhost').searchParams.get('programId');
        if (url.startsWith('/api/v1/courses?') && programId !== null && programId in byProgram) {
            const answer = byProgram[programId];
            return typeof answer === 'function' ? answer() : answer.clone();
        }
        if (otherwise) return otherwise(url, init);
        throw new Error(`Unexpected request to ${url}`);
    });
}

describe('CoursesPage (CF-215)', () => {
    let root: Root;

    async function renderPage() {
        act(() => root.render(<CoursesPage />));
        await settle();
    }

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        localStorage.clear();
        useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 60_000, user: tokenResponse().user });
        useCatalogEditsStore.setState({ courseEdits: {} });
        document.body.innerHTML = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    });

    it('loads the Computer Engineering courses with the staff token and groups them by semester', async () => {
        serveCourses({ 'computer-eng': jsonResponse({ success: true, data: ceCourses }) });
        await renderPage();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/v1/courses?programId=computer-eng');
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
        expect(rows()).toHaveLength(ceCourses.length);
        expect(query('[data-testid="course-count"]')?.textContent).toBe(`${ceCourses.length} courses`);

        const semesters = [...new Set(ceCourses.map((course) => course.recommendedSemester))].sort((a, b) => a - b);
        expect(queryAll('section h2').map((heading) => heading.firstChild?.textContent)).toEqual(
            semesters.map((semester) => `Semester ${semester}`)
        );
    });

    it('shows code, title, credits, type, prerequisites and last update on each course', async () => {
        const withRule = ceCourses.find((course) => course.prerequisiteRule?.type === 'COURSE');
        if (!withRule || withRule.prerequisiteRule?.type !== 'COURSE') throw new Error('fixture needs a single-course rule');
        const edited = { ...withRule, updatedAt: '2026-11-22T10:00:00Z' };
        serveCourses({
            'computer-eng': jsonResponse({ success: true, data: ceCourses.map((course) => (course.id === edited.id ? edited : course)) }),
        });
        await renderPage();

        const row = rowFor(edited.code)!.textContent;
        expect(row).toContain(edited.title);
        expect(row).toContain(`${edited.totalCredits} credits`);
        expect(row).toContain(withRule.prerequisiteRule.courseId);
        expect(row).not.toContain('Not edited yet');
        const untouched = ceCourses.find((course) => course.prerequisiteRule === null)!;
        expect(rowFor(untouched.code)?.textContent).toContain('No prerequisites');
        expect(rowFor(untouched.code)?.textContent).toContain('Not edited yet');
    });

    it('filters by code or title and offers to clear a search with no matches', async () => {
        serveCourses({ 'computer-eng': jsonResponse({ success: true, data: ceCourses }) });
        await renderPage();
        const search = query<HTMLInputElement>('#course-search')!;
        const sample = ceCourses[0];

        typeInto(search, sample.code.toLowerCase());
        expect(rows().every((row) => row.textContent?.toLowerCase().includes(sample.code.toLowerCase()))).toBe(true);
        expect(rowFor(sample.code)).toBeDefined();
        expect(query('[data-testid="course-count"]')?.textContent).toBe(`${rows().length} of ${ceCourses.length} courses match`);

        typeInto(search, 'zzz no such course');
        expect(rows()).toHaveLength(0);
        expect(document.body.textContent).toContain('No courses match “zzz no such course”.');

        act(() => buttonNamed('Clear search')!.click());
        expect(search.value).toBe('');
        expect(rows()).toHaveLength(ceCourses.length);
    });

    it('switches to the Electrical program and loads its courses', async () => {
        serveCourses({
            'computer-eng': jsonResponse({ success: true, data: ceCourses }),
            'electrical-eng': jsonResponse({ success: true, data: eeCourses }),
        });
        await renderPage();
        const ee = buttonNamed(getProgram('electrical-eng').name)!;
        expect(ee.getAttribute('aria-pressed')).toBe('false');

        act(() => ee.click());
        await settle();

        expect(requestedUrls()).toContain('/api/v1/courses?programId=electrical-eng');
        expect(ee.getAttribute('aria-pressed')).toBe('true');
        expect(buttonNamed(getProgram('computer-eng').name)?.getAttribute('aria-pressed')).toBe('false');
        expect(rows()).toHaveLength(eeCourses.length);
        expect(rowFor(eeCourses[0].code)).toBeDefined();
    });

    it('explains that an empty database needs seeding', async () => {
        serveCourses({ 'computer-eng': () => jsonResponse({ success: true, data: [] }) });
        await renderPage();

        const empty = query('[data-testid="courses-empty"]')?.textContent;
        expect(empty).toContain('No Computer Engineering courses in the database yet');
        expect(empty).toContain('seed script');
        expect(rows()).toHaveLength(0);
    });

    it('shows a friendly error for an unknown program and retries', async () => {
        let calls = 0;
        serveCourses({
            'computer-eng': () => {
                calls += 1;
                return calls === 1
                    ? jsonResponse({ detail: 'Program not found' }, 404)
                    : jsonResponse({ success: true, data: ceCourses });
            },
        });
        await renderPage();

        expect(query('[role="alert"]')?.textContent).toContain(UNKNOWN_PROGRAM_MESSAGE);
        expect(rows()).toHaveLength(0);

        act(() => buttonNamed('Try again')!.click());
        expect(query('[role="status"]')?.textContent).toContain('Loading Computer Engineering courses');
        await settle();

        expect(query('[role="alert"]')).toBeNull();
        expect(rows()).toHaveLength(ceCourses.length);
    });

    it('edits a course in the existing editor and refreshes the row from the server', async () => {
        const target = ceCourses[0];
        const saved: AdminCourse = { ...target, title: 'Renamed by the registrar', updatedAt: '2026-12-01T08:00:00Z' };
        serveCourses({ 'computer-eng': jsonResponse({ success: true, data: ceCourses }) }, (url, init) => {
            expect(url).toBe(`/api/v1/courses/${target.id}`);
            expect(init?.method).toBe('PUT');
            return jsonResponse({ success: true, data: saved });
        });
        await renderPage();

        act(() => query<HTMLButtonElement>(`button[aria-label="Edit details for ${target.code}"]`)!.click());
        const dialog = query('[role="dialog"][aria-labelledby="course-editor-title"]');
        expect(dialog?.textContent).toContain(target.code);

        typeInto(query<HTMLInputElement>('#course-title')!, 'Renamed by the registrar');
        await act(async () => {
            query<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click();
        });

        expect(query('[role="dialog"]')).toBeNull();
        expect(rowFor(target.code)?.textContent).toContain('Renamed by the registrar');
        expect(rowFor(target.code)?.textContent).not.toContain('Not edited yet');
        expect(useCatalogEditsStore.getState().courseEdits['computer-eng']?.[target.id]?.title).toBe('Renamed by the registrar');
    });

    it('edits prerequisites in the existing rule editor and shows the rule the server stored', async () => {
        const target = ceCourses.find((course) => course.prerequisiteRule !== null)!;
        const saved: AdminCourse = { ...target, prerequisiteRule: null, updatedAt: '2026-12-01T08:00:00Z' };
        serveCourses({ 'computer-eng': jsonResponse({ success: true, data: ceCourses }) }, (url, init) => {
            expect(url).toBe(`/api/v1/courses/${target.id}/prerequisites`);
            expect(init?.method).toBe('PUT');
            return jsonResponse({ success: true, data: saved });
        });
        await renderPage();
        expect(rowFor(target.code)?.textContent).not.toContain('No prerequisites');

        act(() => query<HTMLButtonElement>(`button[aria-label="Edit prerequisites for ${target.code}"]`)!.click());
        expect(query('[role="dialog"][aria-labelledby="prerequisite-editor-title"]')?.textContent).toContain(target.code);

        await act(async () => {
            query<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click();
        });

        expect(query('[role="dialog"]')).toBeNull();
        expect(rowFor(target.code)?.textContent).toContain('No prerequisites');
    });

    it('hides the prerequisite action from accounts without that permission', async () => {
        useAuthStore.setState({ user: { username: 'editor', role: 'ADMIN', permissions: ['courses:write'] } });
        serveCourses({ 'computer-eng': jsonResponse({ success: true, data: ceCourses }) });
        await renderPage();

        expect(queryAll('button[aria-label^="Edit details for"]')).toHaveLength(ceCourses.length);
        expect(queryAll('button[aria-label^="Edit prerequisites for"]')).toHaveLength(0);
    });
});
