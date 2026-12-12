import type { AuthenticatedUser } from '@/features/admin/store/authStore';

export type StaffRole = AuthenticatedUser['role'];

/** How each server role is named to staff. The only place role strings become words. */
export const ROLE_LABELS: Record<StaffRole, string> = {
    ADMIN: 'Administrator',
    FACULTY_REVIEWER: 'Lecturer',
};

/** What each role can do, in the voice of the overview greeting. */
export const ROLE_SUMMARIES: Record<StaffRole, string> = {
    ADMIN:
        'As an administrator you can edit courses, prerequisites and credit baskets, add staff accounts, and upload and review syllabi.',
    FACULTY_REVIEWER:
        'As a lecturer you can upload syllabi and review what was extracted before it reaches the catalog. Course and prerequisite edits are made by administrators.',
};
