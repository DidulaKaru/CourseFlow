// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { StaffAccount } from '@/features/admin/api/accounts';
import { AccountsPage } from '@/features/admin/portal/AccountsPage';
import { useAuthStore } from '@/features/admin/store/authStore';
import { jsonResponse, tokenResponse } from './authFixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();

const CONFIGURED_ADMIN: StaffAccount = { username: 'registrar', role: 'ADMIN', source: 'CONFIG', createdBy: null, createdAt: null };
const ADDED_LECTURER: StaffAccount = {
    username: 'j.perera',
    role: 'FACULTY_REVIEWER',
    source: 'DATABASE',
    createdBy: 'registrar',
    createdAt: '2026-11-02T09:00:00Z',
};

const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const queryAll = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const rows = () => queryAll('[data-testid="account-row"]');
const rowFor = (username: string) => rows().find((row) => row.textContent?.includes(username));
const buttonNamed = (name: string, scope: ParentNode = document) =>
    Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name
    );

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

async function submitForm() {
    await act(async () => {
        query<HTMLFormElement>('form')?.requestSubmit();
    });
    await settle();
}

/** Serves the account list and lets each test decide what POST and DELETE return. */
function serveAccounts(accounts: StaffAccount[], answers: { post?: () => Response; delete?: () => Response } = {}) {
    fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url === '/api/v1/accounts' && method === 'GET') return jsonResponse({ success: true, data: accounts });
        if (url === '/api/v1/accounts' && method === 'POST' && answers.post) return answers.post();
        if (url.startsWith('/api/v1/accounts/') && method === 'DELETE' && answers.delete) return answers.delete();
        throw new Error(`Unexpected ${method} ${url}`);
    });
}

const requests = (method: string) => fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);

describe('AccountsPage', () => {
    let root: Root;

    async function renderPage() {
        act(() => root.render(<AccountsPage />));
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

    it('lists who can sign in, and only offers to remove accounts added in the portal', async () => {
        serveAccounts([CONFIGURED_ADMIN, ADDED_LECTURER]);
        await renderPage();

        expect(rows()).toHaveLength(2);
        const registrar = rowFor('registrar');
        expect(registrar?.textContent).toContain('(you)');
        expect(registrar?.textContent).toContain('Administrator');
        expect(registrar?.textContent).toContain('Set in the deployment settings');
        expect(registrar?.querySelector('button')).toBeNull();

        const lecturer = rowFor('j.perera');
        expect(lecturer?.textContent).toContain('Lecturer');
        expect(lecturer?.textContent).toContain('Added by registrar on');
        expect(lecturer && buttonNamed('Remove j.perera', lecturer)).toBeDefined();
    });

    it('never offers to remove the signed-in account, even one added in the portal', async () => {
        useAuthStore.setState({ user: { username: 'j.perera', role: 'ADMIN', permissions: tokenResponse().user.permissions } });
        serveAccounts([CONFIGURED_ADMIN, { ...ADDED_LECTURER, role: 'ADMIN' }]);
        await renderPage();

        expect(rowFor('j.perera')?.querySelector('button')).toBeNull();
    });

    it('creates a lecturer account and adds it to the list', async () => {
        const created: StaffAccount = { ...ADDED_LECTURER, username: 'a.silva', createdAt: '2026-12-12T08:00:00Z' };
        serveAccounts([CONFIGURED_ADMIN], { post: () => jsonResponse({ success: true, data: created }, 201) });
        await renderPage();

        typeInto(query<HTMLInputElement>('#account-username') as HTMLInputElement, 'A.Silva');
        typeInto(query<HTMLInputElement>('#account-password') as HTMLInputElement, 'a long passphrase');
        await submitForm();

        const [, init] = requests('POST')[0];
        expect(JSON.parse(String(init?.body))).toEqual({ username: 'a.silva', password: 'a long passphrase', role: 'FACULTY_REVIEWER' });
        expect(rowFor('a.silva')).toBeDefined();
        expect(query('[role="status"]')?.textContent).toContain('a.silva can now sign in as lecturer');
        expect(query<HTMLInputElement>('#account-password')?.value).toBe('');
    });

    it('sends the administrator role when it is chosen', async () => {
        serveAccounts([CONFIGURED_ADMIN], {
            post: () => jsonResponse({ success: true, data: { ...ADDED_LECTURER, username: 'dean', role: 'ADMIN' } }, 201),
        });
        await renderPage();

        typeInto(query<HTMLInputElement>('#account-username') as HTMLInputElement, 'dean');
        typeInto(query<HTMLInputElement>('#account-password') as HTMLInputElement, 'a long passphrase');
        act(() => query<HTMLInputElement>('input[value="ADMIN"]')?.click());
        await submitForm();

        expect(JSON.parse(String(requests('POST')[0][1]?.body)).role).toBe('ADMIN');
    });

    it('catches mistakes before sending and moves focus to the first one', async () => {
        serveAccounts([CONFIGURED_ADMIN]);
        await renderPage();

        typeInto(query<HTMLInputElement>('#account-username') as HTMLInputElement, 'Registrar');
        typeInto(query<HTMLInputElement>('#account-password') as HTMLInputElement, 'short');
        await submitForm();

        expect(requests('POST')).toHaveLength(0);
        expect(query('#account-username-error')?.textContent).toBe('Someone already has this username.');
        expect(query('#account-password-error')?.textContent).toBe('Use at least 12 characters.');
        expect(document.activeElement?.id).toBe('account-username');
        expect(query('#account-password')?.getAttribute('aria-describedby')).toBe('account-password-hint account-password-error');
    });

    it('shows what the server rejected next to the field, and keeps what was typed', async () => {
        serveAccounts([CONFIGURED_ADMIN], {
            post: () => jsonResponse({ detail: [{ loc: ['body', 'password'], msg: 'Value error, Password is too long.' }] }, 422),
        });
        await renderPage();

        typeInto(query<HTMLInputElement>('#account-username') as HTMLInputElement, 'lecturer');
        typeInto(query<HTMLInputElement>('#account-password') as HTMLInputElement, 'a long passphrase');
        await submitForm();

        expect(query('#account-password-error')?.textContent).toBe('Password is too long.');
        expect(query<HTMLInputElement>('#account-username')?.value).toBe('lecturer');
    });

    it('removes an account only after it is confirmed', async () => {
        serveAccounts([CONFIGURED_ADMIN, ADDED_LECTURER], { delete: () => new Response(null, { status: 204 }) });
        await renderPage();

        act(() => buttonNamed('Remove j.perera')?.click());
        expect(requests('DELETE')).toHaveLength(0);
        act(() => buttonNamed('Keep it')?.click());
        expect(rowFor('j.perera')).toBeDefined();

        act(() => buttonNamed('Remove j.perera')?.click());
        const confirm = rowFor('j.perera')?.querySelectorAll('button')[0];
        expect(confirm?.textContent?.trim()).toBe('Remove j.perera');
        await act(async () => confirm?.click());
        await settle();

        expect(String(requests('DELETE')[0][0])).toBe('/api/v1/accounts/j.perera');
        expect(rowFor('j.perera')).toBeUndefined();
    });

    it('offers a retry when the list cannot load', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Database unavailable.' }, 503));
        await renderPage();

        expect(query('[role="alert"]')?.textContent).toContain('Database unavailable.');
        serveAccounts([CONFIGURED_ADMIN]);
        act(() => buttonNamed('Try again')?.click());
        await settle();

        expect(rows()).toHaveLength(1);
    });
});
