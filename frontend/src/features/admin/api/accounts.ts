import { jsonBody, sendAdminRequest } from '@/features/admin/api/request';
import type { AdminRequestResult } from '@/features/admin/api/request';
import type { components } from '@/types/api';

export type StaffAccount = components['schemas']['StaffAccountSummary'];
export type StaffAccountCreate = components['schemas']['StaffAccountCreate'];

// Mirror backend/app/schemas/auth.py.
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;
export const MIN_PASSWORD_LENGTH = 12;

/** GET /api/v1/accounts. */
export function fetchAccounts(): Promise<AdminRequestResult<StaffAccount[]>> {
    return sendAdminRequest('/api/v1/accounts');
}

/** POST /api/v1/accounts. */
export function createAccount(account: StaffAccountCreate): Promise<AdminRequestResult<StaffAccount>> {
    return sendAdminRequest('/api/v1/accounts', { method: 'POST', ...jsonBody(account) });
}

/** DELETE /api/v1/accounts/{username}. */
export function deleteAccount(username: string): Promise<AdminRequestResult<null>> {
    return sendAdminRequest(`/api/v1/accounts/${encodeURIComponent(username)}`, { method: 'DELETE' });
}
