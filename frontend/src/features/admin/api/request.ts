import { adminFetch } from '@/features/admin/store/authStore';

export type FieldErrors = Record<string, string>;

/** What an admin request came to: the body on success, or a message (and per-field messages) to show. */
export type AdminRequestResult<T> =
    | { ok: true; data: T }
    | { ok: false; message: string | null; fieldErrors: FieldErrors };

const SESSION_ENDED = 'Your session has ended. Sign in again to continue.';
const NOT_PERMITTED = "Your account isn't permitted to do this.";
const NETWORK_ERROR = "We couldn't reach the server, so nothing changed. Check your connection and try again.";
const FAILED = 'Something went wrong. Please try again.';

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

/** 422 `detail[]` entries keyed by their last `loc` segment (the field); anything else is a form message. */
function mapValidationDetail(detail: unknown): { message: string | null; fieldErrors: FieldErrors } {
    const fieldErrors: FieldErrors = {};
    const general: string[] = [];
    for (const entry of Array.isArray(detail) ? detail : []) {
        if (typeof entry !== 'object' || entry === null) continue;
        const { loc, msg } = entry as { loc?: unknown; msg?: unknown };
        if (typeof msg !== 'string') continue;
        const field = Array.isArray(loc) ? loc.filter((step) => typeof step === 'string').at(-1) : undefined;
        if (typeof field === 'string' && field !== 'body') fieldErrors[field] ??= msg.replace(/^Value error, /, '');
        else general.push(msg);
    }
    const message = general.length > 0 ? general.join(' ') : Object.keys(fieldErrors).length > 0 ? null : FAILED;
    return { message, fieldErrors };
}

/**
 * Sends an admin request and unwraps the `{ success, data }` envelope (or returns null data for 204).
 * A 401 has already signed the user out inside adminFetch.
 */
export async function sendAdminRequest<T>(path: string, init: RequestInit = {}): Promise<AdminRequestResult<T>> {
    let response: Response;
    try {
        response = await adminFetch(path, init);
    } catch {
        return { ok: false, message: NETWORK_ERROR, fieldErrors: {} };
    }
    if (response.status === 204) return { ok: true, data: null as T };

    const body = await readJson(response);
    if (response.ok && typeof body === 'object' && body !== null && 'data' in body) {
        return { ok: true, data: (body as { data: T }).data };
    }
    const detail = typeof body === 'object' && body !== null ? (body as { detail?: unknown }).detail : undefined;
    switch (response.status) {
        case 401:
            return { ok: false, message: SESSION_ENDED, fieldErrors: {} };
        case 403:
            return { ok: false, message: NOT_PERMITTED, fieldErrors: {} };
        case 422:
            return { ok: false, ...mapValidationDetail(detail) };
        default:
            return { ok: false, message: typeof detail === 'string' ? detail : FAILED, fieldErrors: {} };
    }
}

export const jsonBody = (payload: unknown): RequestInit => ({
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
});
