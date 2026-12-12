import { MIN_PASSWORD_LENGTH, USERNAME_PATTERN } from '@/features/admin/api/accounts';
import type { StaffAccountCreate } from '@/features/admin/api/accounts';
import type { StaffRole } from '@/features/admin/utils/staffRoles';

export interface AccountFormValues {
    username: string;
    password: string;
    role: StaffRole;
}

export type AccountFormField = keyof AccountFormValues;
export type AccountFormErrors = Partial<Record<AccountFormField, string>>;

export const EMPTY_ACCOUNT_FORM: AccountFormValues = { username: '', password: '', role: 'FACULTY_REVIEWER' };

// bcrypt reads at most 72 bytes (backend/app/schemas/auth.py).
const MAX_PASSWORD_BYTES = 72;

export const normalizeUsername = (username: string) => username.trim().toLowerCase();

/** The same rules the server applies, so most mistakes are caught before sending. */
export function validateAccountForm(values: AccountFormValues, takenUsernames: readonly string[]): AccountFormErrors {
    const errors: AccountFormErrors = {};
    const username = normalizeUsername(values.username);
    if (!USERNAME_PATTERN.test(username)) {
        errors.username = 'Use 3 to 64 characters: letters, numbers, dots, hyphens or underscores, starting with a letter or number.';
    } else if (takenUsernames.includes(username)) {
        errors.username = 'Someone already has this username.';
    }

    if (values.password.length < MIN_PASSWORD_LENGTH) {
        errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    } else if (new TextEncoder().encode(values.password).length > MAX_PASSWORD_BYTES) {
        errors.password = 'This password is too long. Use fewer characters.';
    }
    return errors;
}

export function toAccountCreate(values: AccountFormValues): StaffAccountCreate {
    return { username: normalizeUsername(values.username), password: values.password, role: values.role };
}
