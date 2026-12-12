import { useSyncExternalStore } from 'react';

/**
 * Minimal hash routing for the faculty screens. The student planner stays at the root, so a
 * plain URL (and every existing link or bookmark) keeps opening it. Every `#/admin…` address
 * belongs to the staff portal; one it doesn't recognise opens the portal overview.
 */
export type AppRoute =
    | { name: 'planner' }
    | { name: 'admin-overview' }
    | { name: 'admin-courses' }
    | { name: 'admin-baskets' }
    | { name: 'admin-accounts' }
    | { name: 'mis-uploads' }
    | { name: 'mis-review'; jobId: string };

export type AdminRoute = Exclude<AppRoute, { name: 'planner' }>;

export const PLANNER_HASH = '#/';
export const ADMIN_HASH = '#/admin';
export const ADMIN_COURSES_HASH = '#/admin/courses';
export const ADMIN_BASKETS_HASH = '#/admin/baskets';
export const ADMIN_ACCOUNTS_HASH = '#/admin/accounts';
export const MIS_UPLOADS_HASH = '#/admin/uploads';
export const misReviewHash = (jobId: string) => `${MIS_UPLOADS_HASH}/${encodeURIComponent(jobId)}/review`;

export function parseHashRoute(hash: string): AppRoute {
    const path = hash.replace(/^#/, '').replace(/\/+$/, '');
    if (path !== '/admin' && !path.startsWith('/admin/')) return { name: 'planner' };

    if (path === '/admin/courses') return { name: 'admin-courses' };
    if (path === '/admin/baskets') return { name: 'admin-baskets' };
    if (path === '/admin/accounts') return { name: 'admin-accounts' };
    if (path === '/admin/uploads') return { name: 'mis-uploads' };
    const review = /^\/admin\/uploads\/([^/]+)\/review$/.exec(path);
    if (review) {
        try {
            return { name: 'mis-review', jobId: decodeURIComponent(review[1]) };
        } catch {
            return { name: 'admin-overview' };
        }
    }
    return { name: 'admin-overview' };
}

function subscribe(onChange: () => void) {
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
}

const readHash = () => window.location.hash;

export function useHashRoute(): AppRoute {
    const hash = useSyncExternalStore(subscribe, readHash, () => '');
    return parseHashRoute(hash);
}
