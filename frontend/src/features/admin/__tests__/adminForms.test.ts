// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProgramCourses } from '@/data/mockCourses';
import { sendAdminRequest } from '@/features/admin/api/request';
import { useAuthStore } from '@/features/admin/store/authStore';
import { EMPTY_ACCOUNT_FORM, toAccountCreate, validateAccountForm } from '@/features/admin/utils/accountForm';
import {
    basketToFormValues,
    coursesInOtherBaskets,
    selectedCredits,
    toBasketWrite,
    validateBasketForm,
} from '@/features/admin/utils/basketForm';
import type { CreditBasket } from '@/types/curriculum';
import { jsonResponse, tokenResponse } from './authFixtures';

const PROGRAM_IDS = ['computer-eng', 'electrical-eng'] as const;

describe('basket form rules', () => {
    it.each(PROGRAM_IDS)('accepts a %s basket the chosen courses can satisfy', (programId) => {
        const electives = getProgramCourses(programId).filter((course) => course.type === 'GENERAL_ELECTIVE').slice(0, 3);
        const credits = selectedCredits(electives.map((course) => course.id), getProgramCourses(programId));
        const values = { name: ' General electives ', requiredCredits: String(credits), courseIds: electives.map((c) => c.id) };

        expect(validateBasketForm(values, getProgramCourses(programId), [])).toEqual({});
        expect(toBasketWrite(values)).toEqual({
            name: 'General electives',
            requiredCredits: credits,
            courseIds: electives.map((course) => course.id),
        });
    });

    it('asks for a name, a whole credit count and at least one course', () => {
        const errors = validateBasketForm({ name: '  ', requiredCredits: '2.5', courseIds: [] }, [], []);
        expect(Object.keys(errors).sort()).toEqual(['courseIds', 'name', 'requiredCredits']);
    });

    it('refuses a requirement the chosen courses cannot reach, naming what they add up to', () => {
        const courses = [
            { id: 'IS1', totalCredits: 3 },
            { id: 'IS2', totalCredits: 2 },
        ];
        const errors = validateBasketForm({ name: 'GE', requiredCredits: '6', courseIds: ['IS1', 'IS2'] }, courses, []);
        expect(errors.requiredCredits).toContain('add up to 5 credits');
    });

    it('refuses a name another basket in the program already uses', () => {
        const errors = validateBasketForm({ name: 'GE', requiredCredits: '1', courseIds: ['IS1'] }, [{ id: 'IS1', totalCredits: 3 }], ['GE']);
        expect(errors.name).toBe('Another basket in this program already has this name.');
    });

    it('lists courses held by other baskets, but not by the one being edited', () => {
        const baskets: CreditBasket[] = [
            { id: 1, name: 'General', requiredCredits: 3, courseIds: ['IS1'] },
            { id: 2, name: 'Technical', requiredCredits: 3, courseIds: ['EE1'] },
        ];
        expect([...coursesInOtherBaskets(baskets, 2)]).toEqual([['IS1', 'General']]);
        expect(coursesInOtherBaskets(baskets, null).get('EE1')).toBe('Technical');
        expect(basketToFormValues(baskets[0])).toEqual({ name: 'General', requiredCredits: '3', courseIds: ['IS1'] });
    });
});

describe('account form rules', () => {
    it('accepts a valid lecturer and sends the username in lower case', () => {
        const values = { username: '  J.Perera ', password: 'correct horse battery', role: 'FACULTY_REVIEWER' as const };
        expect(validateAccountForm(values, [])).toEqual({});
        expect(toAccountCreate(values)).toEqual({ username: 'j.perera', password: 'correct horse battery', role: 'FACULTY_REVIEWER' });
    });

    it.each([
        ['too short', 'ab'],
        ['starting with a dot', '.registrar'],
        ['with a space', 'jane doe'],
    ])('refuses a username %s', (_case, username) => {
        expect(validateAccountForm({ ...EMPTY_ACCOUNT_FORM, username, password: 'long enough pass' }, []).username).toBeDefined();
    });

    it('refuses a username someone already has, whatever its case', () => {
        const errors = validateAccountForm({ ...EMPTY_ACCOUNT_FORM, username: 'Registrar', password: 'long enough pass' }, ['registrar']);
        expect(errors.username).toBe('Someone already has this username.');
    });

    it('refuses passwords shorter than 12 characters or longer than bcrypt can read', () => {
        expect(validateAccountForm({ ...EMPTY_ACCOUNT_FORM, username: 'lecturer', password: 'short' }, []).password).toBe(
            'Use at least 12 characters.'
        );
        // 40 two-byte characters: 80 bytes, past bcrypt's 72.
        expect(validateAccountForm({ ...EMPTY_ACCOUNT_FORM, username: 'lecturer', password: 'é'.repeat(40) }, []).password).toBe(
            'This password is too long. Use fewer characters.'
        );
    });
});

describe('admin request results', () => {
    const fetchMock = vi.fn<typeof fetch>();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        localStorage.clear();
        useAuthStore.setState({ token: 'token-1', expiresAt: Date.now() + 60_000, user: tokenResponse().user });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('unwraps the success envelope and treats 204 as done', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [{ username: 'registrar' }] }));
        expect(await sendAdminRequest('/api/v1/accounts')).toEqual({ ok: true, data: [{ username: 'registrar' }] });

        fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
        expect(await sendAdminRequest('/api/v1/accounts/x', { method: 'DELETE' })).toEqual({ ok: true, data: null });
    });

    it('maps 422 details onto the fields they name', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(
                {
                    detail: [
                        { loc: ['body', 'password'], msg: 'Value error, Password is too long.' },
                        { loc: ['body'], msg: 'Body is malformed.' },
                    ],
                },
                422
            )
        );
        expect(await sendAdminRequest('/api/v1/accounts', { method: 'POST' })).toEqual({
            ok: false,
            message: 'Body is malformed.',
            fieldErrors: { password: 'Password is too long.' },
        });
    });

    it('shows the server explanation for a conflict, and a reassuring message when offline', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "Username 'registrar' is already taken." }, 409));
        expect(await sendAdminRequest('/api/v1/accounts', { method: 'POST' })).toMatchObject({
            ok: false,
            message: "Username 'registrar' is already taken.",
        });

        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const offline = await sendAdminRequest('/api/v1/accounts');
        expect(offline.ok).toBe(false);
        if (!offline.ok) expect(offline.message).toContain('nothing changed');
    });

    it('explains a forbidden request in plain words', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Not enough permissions' }, 403));
        expect(await sendAdminRequest('/api/v1/baskets?programId=computer-eng')).toMatchObject({
            ok: false,
            message: "Your account isn't permitted to do this.",
        });
    });
});
