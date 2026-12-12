import { ADMIN_ACCOUNTS_HASH, ADMIN_BASKETS_HASH, ADMIN_COURSES_HASH, ADMIN_HASH, MIS_UPLOADS_HASH } from '@/core/hashRoute';
import type { AdminRoute } from '@/core/hashRoute';
import { hasPermission, useAuthStore } from '@/features/admin/store/authStore';
import type { AdminPermission } from '@/features/admin/store/authStore';

export type PortalPage = AdminRoute['name'];

type AuthState = ReturnType<typeof useAuthStore.getState>;

/**
 * The permission each portal page needs. The server enforces the same rules; this only keeps
 * staff away from screens whose every action would be refused.
 */
const PAGE_PERMISSION: Record<PortalPage, AdminPermission | null> = {
    'admin-overview': null,
    'admin-courses': 'courses:write',
    'admin-baskets': 'baskets:write',
    'admin-accounts': 'accounts:manage',
    'mis-uploads': 'extraction:upload',
    'mis-review': 'extraction:review',
};

export const canOpenPage =
    (page: PortalPage) =>
    (state: AuthState): boolean => {
        const permission = PAGE_PERMISSION[page];
        return permission === null || hasPermission(permission)(state);
    };

export interface PortalNavItem {
    page: PortalPage;
    label: string;
    href: string;
}

export const PORTAL_NAV: readonly PortalNavItem[] = [
    { page: 'admin-overview', label: 'Overview', href: ADMIN_HASH },
    { page: 'admin-courses', label: 'Courses', href: ADMIN_COURSES_HASH },
    { page: 'admin-baskets', label: 'Baskets', href: ADMIN_BASKETS_HASH },
    { page: 'mis-uploads', label: 'Syllabus uploads', href: MIS_UPLOADS_HASH },
    { page: 'admin-accounts', label: 'Accounts', href: ADMIN_ACCOUNTS_HASH },
];

export const selectVisibleNav = (state: AuthState): PortalNavItem[] =>
    PORTAL_NAV.filter((item) => canOpenPage(item.page)(state));

/** The navigation entry a page sits under; a review belongs to the uploads section. */
export function navPageFor(page: PortalPage): PortalPage {
    return page === 'mis-review' ? 'mis-uploads' : page;
}
