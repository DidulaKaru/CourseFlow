import { jsonBody, sendAdminRequest } from '@/features/admin/api/request';
import type { AdminRequestResult } from '@/features/admin/api/request';
import type { components } from '@/types/api';
import type { CreditBasket } from '@/types/curriculum';

// The generated schema marks courseIds optional because it has a default; responses always include it.
export type { CreditBasket };
export type BasketWrite = components['schemas']['BasketWrite'];

/** GET /api/v1/baskets?programId=… */
export function fetchBaskets(programId: string): Promise<AdminRequestResult<CreditBasket[]>> {
    return sendAdminRequest(`/api/v1/baskets?${new URLSearchParams({ programId }).toString()}`);
}

/** POST /api/v1/baskets for a new basket, PUT /api/v1/baskets/{id} to replace one. */
export function saveBasket(
    programId: string,
    basketId: number | null,
    basket: BasketWrite
): Promise<AdminRequestResult<CreditBasket>> {
    return basketId === null
        ? sendAdminRequest('/api/v1/baskets', { method: 'POST', ...jsonBody({ ...basket, programId }) })
        : sendAdminRequest(`/api/v1/baskets/${basketId}`, { method: 'PUT', ...jsonBody(basket) });
}

/** DELETE /api/v1/baskets/{id}. */
export function deleteBasket(basketId: number): Promise<AdminRequestResult<null>> {
    return sendAdminRequest(`/api/v1/baskets/${basketId}`, { method: 'DELETE' });
}
