// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { getProgram, getProgramCourses } from '@/data/mockCourses';
import { BasketsPage } from '@/features/admin/portal/BasketsPage';
import { useAuthStore } from '@/features/admin/store/authStore';
import type { CreditBasket } from '@/types/curriculum';
import { jsonResponse, tokenResponse } from './authFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();

const PROGRAMS = ['computer-eng', 'electrical-eng'].map((programId) => [programId, getProgram(programId).name] as const);

const generalElectives = (programId: string) =>
    getProgramCourses(programId).filter((course) => course.type === 'GENERAL_ELECTIVE');

const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const queryAll = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const rows = () => queryAll('[data-testid="basket-row"]');
const dialog = () => query('[role="dialog"]');
const buttonNamed = (name: string) =>
    queryAll('button').find((button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name);
const checkboxFor = (code: string) =>
    Array.from(document.querySelectorAll<HTMLLabelElement>('[role="dialog"] label'))
        .find((label) => label.textContent?.startsWith(code))
        ?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;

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
    await act(async () => {
        await Promise.resolve();
    });
}

/** Serves baskets and courses per program; write answers come from `answers`. */
function serve(baskets: Record<string, CreditBasket[]>, answers: { post?: () => Response; delete?: () => Response } = {}) {
    fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        const programId = new URL(url, 'http://localhost').searchParams.get('programId') ?? '';
        if (url.startsWith('/api/v1/baskets?') && method === 'GET') {
            return jsonResponse({ success: true, data: baskets[programId] ?? [] });
        }
        if (url.startsWith('/api/v1/courses?')) {
            const courses = getProgramCourses(programId).map((course) => ({ ...course, updatedAt: null }));
            return jsonResponse({ success: true, data: courses });
        }
        if (url === '/api/v1/baskets' && method === 'POST' && answers.post) return answers.post();
        if (url.startsWith('/api/v1/baskets/') && method === 'DELETE' && answers.delete) return answers.delete();
        throw new Error(`Unexpected ${method} ${url}`);
    });
}

const requests = (method: string) => fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);

describe('BasketsPage', () => {
    let root: Root;

    async function renderPage() {
        act(() => root.render(<BasketsPage />));
        await settle();
    }

    async function openProgram(programName: string) {
        act(() => buttonNamed(programName)?.click());
        await settle();
    }

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        localStorage.clear();
        useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 60_000, user: tokenResponse().user });
        document.body.innerHTML = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    });

    it.each(PROGRAMS)('suggests creating the first %s basket', async (programId, programName) => {
        serve({});
        await renderPage();
        await openProgram(programName);

        expect(query('[data-testid="baskets-empty"]')?.textContent).toContain(`No baskets for ${programName} yet`);
        expect(buttonNamed(programName)?.getAttribute('aria-pressed')).toBe('true');
        expect(fetchMock.mock.calls.some(([url]) => String(url).includes(`programId=${programId}`))).toBe(true);
    });

    it.each(PROGRAMS)('creates a %s basket from the chosen courses', async (programId, programName) => {
        const [first, second] = generalElectives(programId);
        const saved: CreditBasket = {
            id: 7,
            name: 'General electives',
            requiredCredits: first.totalCredits,
            courseIds: [first.id, second.id],
        };
        serve({}, { post: () => jsonResponse({ success: true, data: saved }, 201) });
        await renderPage();
        await openProgram(programName);

        act(() => buttonNamed('New basket')?.click());
        typeInto(query<HTMLInputElement>('#basket-name') as HTMLInputElement, 'General electives');
        typeInto(query<HTMLInputElement>('#basket-credits') as HTMLInputElement, String(first.totalCredits));
        act(() => checkboxFor(first.code)?.click());
        act(() => checkboxFor(second.code)?.click());
        expect(query('[data-testid="basket-selection"]')?.textContent).toContain(
            `2 courses chosen, ${first.totalCredits + second.totalCredits} credits`
        );
        await act(async () => buttonNamed('Create basket')?.click());
        await settle();

        expect(JSON.parse(String(requests('POST')[0][1]?.body))).toEqual({
            name: 'General electives',
            requiredCredits: first.totalCredits,
            courseIds: [first.id, second.id],
            programId,
        });
        expect(dialog()).toBeNull();
        expect(rows()).toHaveLength(1);
        expect(rows()[0].textContent).toContain(`${first.totalCredits} credits required · 2 courses`);
        expect(rows()[0].textContent).toContain(first.title);
    });

    it('keeps a course that already counts toward another basket out of reach', async () => {
        const [held] = generalElectives('computer-eng');
        serve({ 'computer-eng': [{ id: 1, name: 'Humanities', requiredCredits: held.totalCredits, courseIds: [held.id] }] });
        await renderPage();

        act(() => buttonNamed('New basket')?.click());

        expect(checkboxFor(held.code)?.disabled).toBe(true);
        expect(checkboxFor(held.code)?.closest('label')?.textContent).toContain('In Humanities');
    });

    it('explains mistakes in the form without sending anything, and closes on Escape', async () => {
        serve({});
        await renderPage();

        act(() => buttonNamed('New basket')?.click());
        await act(async () => buttonNamed('Create basket')?.click());

        expect(requests('POST')).toHaveLength(0);
        expect(dialog()?.textContent).toContain('Give the basket a name students will recognise.');
        expect(dialog()?.textContent).toContain('Choose at least one course for this basket.');

        act(() => {
            query('#basket-name')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        expect(dialog()).toBeNull();
    });

    it('deletes a basket only after it is confirmed', async () => {
        const [course] = generalElectives('electrical-eng');
        serve(
            { 'electrical-eng': [{ id: 4, name: 'Management', requiredCredits: course.totalCredits, courseIds: [course.id] }] },
            { delete: () => new Response(null, { status: 204 }) }
        );
        await renderPage();
        await openProgram(getProgram('electrical-eng').name);

        act(() => buttonNamed('Delete Management')?.click());
        expect(requests('DELETE')).toHaveLength(0);
        const confirm = queryAll('button').find((button) => button.textContent?.trim() === 'Delete Management');
        await act(async () => confirm?.click());
        await settle();

        expect(String(requests('DELETE')[0][0])).toBe('/api/v1/baskets/4');
        expect(query('[data-testid="baskets-empty"]')).not.toBeNull();
    });
});
