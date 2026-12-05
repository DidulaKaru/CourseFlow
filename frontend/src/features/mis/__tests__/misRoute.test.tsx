// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import App from '@/App';
import { ADMIN_COURSES_HASH, ADMIN_HASH, MIS_UPLOADS_HASH, PLANNER_HASH, misReviewHash } from '@/core/hashRoute';
import { usePlannerStore } from '@/core/store';
import { REVIEWER_PERMISSIONS, jsonResponse, tokenResponse } from '@/features/admin/__tests__/authFixtures';
import { useAuthStore } from '@/features/admin/store/authStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();

const uploadsPage = () => document.querySelector('[data-testid="mis-ingestion-page"]');
const signInPage = () => document.querySelector('[data-testid="staff-sign-in-page"]');
const portal = () => document.querySelector('[data-testid="staff-portal"]');
const planner = () => document.querySelector('[data-testid="top-nav"]');

function goTo(hash: string) {
    act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
}

function typeInto(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        setValue?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

describe('staff portal routes (CF-214, CF-215)', () => {
    let root: Root;

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [] }));
        localStorage.clear();
        useAuthStore.getState().logout();
        // The list view keeps React Flow (which needs ResizeObserver) out of jsdom.
        usePlannerStore.setState({ activeProgramId: 'computer-eng', mobileViewMode: 'list' });
        window.location.hash = '';
        document.body.innerHTML = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        act(() => root.render(<App />));
    });

    afterEach(() => {
        act(() => root.unmount());
        window.location.hash = '';
        vi.unstubAllGlobals();
    });

    it('shows signed-out visitors the staff sign-in page at the uploads address, never the uploads page', () => {
        goTo(MIS_UPLOADS_HASH);

        expect(uploadsPage()).toBeNull();
        expect(signInPage()).not.toBeNull();
        expect(planner()).toBeNull();
    });

    it.each([ADMIN_HASH, ADMIN_COURSES_HASH, misReviewHash('job-1'), '#/admin/not-a-page'])(
        'asks a signed-out visitor at %s to sign in',
        (hash) => {
            goTo(hash);

            expect(signInPage()).not.toBeNull();
            expect(portal()).toBeNull();
            expect(uploadsPage()).toBeNull();
            expect(planner()).toBeNull();
        }
    );

    it('shows the planner, not the sign-in page, at #/', () => {
        goTo(MIS_UPLOADS_HASH);
        goTo(PLANNER_HASH);

        expect(planner()).not.toBeNull();
        expect(signInPage()).toBeNull();
        expect(portal()).toBeNull();
    });

    it('opens the uploads page for a faculty reviewer and goes back to the planner', () => {
        act(() =>
            useAuthStore.setState({
                token: 'token-1',
                expiresAt: Date.now() + 60_000,
                user: { username: 'reviewer', role: 'FACULTY_REVIEWER', permissions: REVIEWER_PERMISSIONS },
            })
        );
        goTo(MIS_UPLOADS_HASH);
        expect(uploadsPage()).not.toBeNull();
        expect(signInPage()).toBeNull();

        goTo(PLANNER_HASH);
        expect(uploadsPage()).toBeNull();
        expect(planner()).not.toBeNull();
    });

    it('returns to the sign-in page when the session ends on the uploads page', () => {
        act(() => useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 60_000, user: tokenResponse().user }));
        goTo(MIS_UPLOADS_HASH);
        expect(uploadsPage()).not.toBeNull();

        act(() => useAuthStore.getState().logout());

        expect(uploadsPage()).toBeNull();
        expect(signInPage()).not.toBeNull();
        expect(window.location.hash).toBe(MIS_UPLOADS_HASH);
    });

    it('stays on the requested page after signing in', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse()));
        goTo(MIS_UPLOADS_HASH);

        typeInto(document.querySelector<HTMLInputElement>('#staff-username')!, 'registrar');
        typeInto(document.querySelector<HTMLInputElement>('#staff-password')!, 'secret');
        await act(async () => {
            document.querySelector<HTMLButtonElement>('[data-testid="staff-sign-in-page"] button[type="submit"]')!.click();
        });

        expect(signInPage()).toBeNull();
        expect(uploadsPage()).not.toBeNull();
        expect(window.location.hash).toBe(MIS_UPLOADS_HASH);
    });
});
