// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import App from '@/App';
import { LIVE_CATALOG_STORAGE_KEY, useProgramCatalogStore } from '@/core/programCatalog';
import { usePlannerStore } from '@/core/store';
import { getProgram } from '@/data/mockCourses';
import type { DegreeProgram } from '@/types/curriculum';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PROGRAM_IDS = ['computer-eng', 'electrical-eng'] as const;
const fetchMock = vi.fn<typeof fetch>();

function programResponse(program: DegreeProgram, source: 'database' | 'bundled' = 'database'): Response {
    return new Response(JSON.stringify(program), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Catalog-Source': source },
    });
}

/** The program as staff left it in the portal: its first course renamed. */
function editedByStaff(programId: string, title: string): DegreeProgram {
    const program = getProgram(programId);
    const [first, ...rest] = program.courses;
    return { ...program, courses: [{ ...first, title }, ...rest] };
}

const programRequests = (programId: string) =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith(`/api/programs/${programId}`)).length;

async function settle() {
    for (let i = 0; i < 3; i += 1) {
        await act(async () => {
            await Promise.resolve();
        });
    }
}

beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    localStorage.clear();
    useProgramCatalogStore.setState({ livePrograms: {} });
});

afterEach(() => {
    vi.unstubAllGlobals();
    useProgramCatalogStore.setState({ livePrograms: {} });
    localStorage.clear();
});

describe('students see staff edits', () => {
    let root: Root;

    beforeEach(() => {
        document.body.innerHTML = '';
        window.location.hash = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
    });

    it.each(PROGRAM_IDS)('%s: an open planner picks up an edit when the student returns to the tab', async (programId) => {
        // The list view keeps React Flow (which needs ResizeObserver) out of jsdom.
        usePlannerStore.setState({ activeProgramId: programId, mobileViewMode: 'list' });
        fetchMock.mockImplementation(async () => programResponse(getProgram(programId)));
        act(() => root.render(<App />));
        await settle();
        expect(programRequests(programId)).toBe(1);
        expect(document.body.textContent).not.toContain('Renamed by the faculty');

        fetchMock.mockImplementation(async () => programResponse(editedByStaff(programId, 'Renamed by the faculty')));
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await settle();

        expect(programRequests(programId)).toBe(2);
        expect(document.body.textContent).toContain('Renamed by the faculty');
    });
});

describe('live catalog storage', () => {
    it.each(PROGRAM_IDS)('%s: shows the program kept from the last visit before the backend answers', async (programId) => {
        localStorage.setItem(
            LIVE_CATALOG_STORAGE_KEY,
            JSON.stringify({ state: { livePrograms: { [programId]: editedByStaff(programId, 'Kept from last visit') } }, version: 1 })
        );
        await useProgramCatalogStore.persist.rehydrate();

        expect(useProgramCatalogStore.getState().livePrograms[programId]?.courses[0].title).toBe('Kept from last visit');
    });

    it('writes the live program to storage when it arrives', async () => {
        fetchMock.mockResolvedValue(programResponse(editedByStaff('computer-eng', 'Stored title')));
        await useProgramCatalogStore.getState().loadProgram('computer-eng');

        expect(localStorage.getItem(LIVE_CATALOG_STORAGE_KEY)).toContain('Stored title');
    });

    it('drops a stored program that no longer matches the schema instead of showing it', async () => {
        const program = getProgram('electrical-eng');
        const outdated = { ...program, courses: [{ ...program.courses[0], type: 'ELECTIVE' }] };
        localStorage.setItem(
            LIVE_CATALOG_STORAGE_KEY,
            JSON.stringify({ state: { livePrograms: { 'electrical-eng': outdated, 'computer-eng': { id: 'other' } } }, version: 1 })
        );
        await useProgramCatalogStore.persist.rehydrate();

        expect(useProgramCatalogStore.getState().livePrograms).toEqual({});
    });

    it('never keeps a response the backend served from its bundled fallback', async () => {
        fetchMock.mockResolvedValue(programResponse(editedByStaff('computer-eng', 'Real title')));
        await useProgramCatalogStore.getState().loadProgram('computer-eng');

        fetchMock.mockResolvedValue(programResponse(getProgram('computer-eng'), 'bundled'));
        await useProgramCatalogStore.getState().loadProgram('computer-eng');

        expect(useProgramCatalogStore.getState().livePrograms['computer-eng']?.courses[0].title).toBe('Real title');
    });
});
