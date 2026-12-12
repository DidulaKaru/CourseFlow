// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { getProgram, getProgramCourses } from '@/data/mockCourses';
import { CoursesPage } from '@/features/admin/portal/CoursesPage';
import { useAuthStore } from '@/features/admin/store/authStore';
import { useCatalogEditsStore } from '@/features/admin/store/catalogEditsStore';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { jsonResponse, tokenResponse } from './authFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();
const PROGRAM_IDS = ['computer-eng', 'electrical-eng'] as const;
const OTHER = { 'computer-eng': 'electrical-eng', 'electrical-eng': 'computer-eng' } as const;

const adminCourses = (programId: string): AdminCourse[] =>
    getProgramCourses(programId).map((course) => ({ ...course, updatedAt: null }));

const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const rows = () => document.querySelectorAll('[data-testid="course-row"]');
const buttonStartingWith = (text: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent?.trim().startsWith(text));
const requests = (method: string) => fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);

function typeInto(input: HTMLInputElement | null, value: string) {
    if (!input) throw new Error('input missing');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        setValue?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function settle() {
    for (let i = 0; i < 3; i += 1) {
        await act(async () => {
            await Promise.resolve();
        });
    }
}

async function submit(form: HTMLFormElement | null | undefined) {
    await act(async () => {
        form?.requestSubmit();
    });
    await settle();
}

/** Course lists per program; catalog writes answer with `answers`. */
function serve(answers: { put?: () => Response; reset?: () => Response } = {}) {
    fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.startsWith('/api/v1/courses?') && method === 'GET') {
            const programId = new URL(url, 'http://localhost').searchParams.get('programId') ?? '';
            return jsonResponse({ success: true, data: adminCourses(programId) });
        }
        if (url.startsWith('/api/v1/catalog/') && method === 'PUT' && answers.put) return answers.put();
        if (url.endsWith('/reset') && method === 'POST' && answers.reset) return answers.reset();
        throw new Error(`Unexpected ${method} ${url}`);
    });
}

describe('catalog maintenance on the Courses page', () => {
    let root: Root;

    async function renderPage(programId: string) {
        act(() => root.render(<CoursesPage />));
        await settle();
        if (programId !== 'computer-eng') {
            act(() => buttonStartingWith(getProgram(programId).name)?.click());
            await settle();
        }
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

    it.each(PROGRAM_IDS)('%s: adds a course from the other program and lists it', async (programId) => {
        const own = new Set(adminCourses(programId).map((course) => course.id));
        const shared = adminCourses(OTHER[programId]).find((course) => !own.has(course.id));
        expect(shared).toBeDefined();
        if (!shared) return;
        serve({ put: () => jsonResponse({ success: true, data: shared }) });
        await renderPage(programId);
        const before = rows().length;

        typeInto(query<HTMLInputElement>('#share-course-code'), ` ${shared.code.toLowerCase()} `);
        await submit(query<HTMLInputElement>('#share-course-code')?.form);

        expect(String(requests('PUT')[0][0])).toBe(`/api/v1/catalog/${programId}/courses/${shared.code}`);
        expect(rows()).toHaveLength(before + 1);
        expect(query('[data-testid="share-course-outcome"]')?.textContent).toBe(
            `${shared.code} is now part of ${getProgram(programId).name} too.`
        );
    });

    it('explains when the course is not in the catalog yet', async () => {
        serve({ put: () => jsonResponse({ detail: "Course 'XX9999' is not in the catalog yet. Commit its syllabus to add it." }, 404) });
        await renderPage('computer-eng');

        typeInto(query<HTMLInputElement>('#share-course-code'), 'XX9999');
        await submit(query<HTMLInputElement>('#share-course-code')?.form);

        const outcome = query('[data-testid="share-course-outcome"]');
        expect(outcome?.getAttribute('role')).toBe('alert');
        expect(outcome?.textContent).toContain('Commit its syllabus');
    });

    it.each(PROGRAM_IDS)('%s: only resets after the program ID is typed, then shows the empty program', async (programId) => {
        serve({
            reset: () =>
                jsonResponse({
                    success: true,
                    data: { programId, coursesDetached: 32, coursesDeleted: 48, basketsDeleted: 1 },
                }),
        });
        await renderPage(programId);
        const resetButton = buttonStartingWith('Remove all');
        expect(resetButton?.disabled).toBe(true);

        typeInto(query<HTMLInputElement>('#reset-confirmation'), 'something else');
        expect(resetButton?.disabled).toBe(true);
        typeInto(query<HTMLInputElement>('#reset-confirmation'), programId);
        expect(resetButton?.disabled).toBe(false);
        await submit(query<HTMLInputElement>('#reset-confirmation')?.form);

        expect(JSON.parse(String(requests('POST')[0][1]?.body))).toEqual({ confirmProgramId: programId });
        expect(rows()).toHaveLength(0);
        expect(query('[data-testid="courses-empty"]')).not.toBeNull();
        expect(query('[data-testid="reset-outcome"]')?.textContent).toContain(
            '48 courses and 1 baskets were removed. 32 shared with another program were kept there.'
        );
    });

    it('keeps the courses and explains when the server refuses the reset', async () => {
        serve({ reset: () => jsonResponse({ detail: 'Other programs still depend on courses this reset would delete (EE2201 requires CE1101).' }, 409) });
        await renderPage('computer-eng');
        const before = rows().length;

        typeInto(query<HTMLInputElement>('#reset-confirmation'), 'computer-eng');
        await submit(query<HTMLInputElement>('#reset-confirmation')?.form);

        expect(rows()).toHaveLength(before);
        expect(query('[data-testid="reset-outcome"]')?.textContent).toContain('EE2201 requires CE1101');
    });
});
