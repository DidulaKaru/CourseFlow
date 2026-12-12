import type { ReactNode } from 'react';
import { ArrowLeft, BookOpen, FileUp, Layers, LayoutDashboard, LogOut, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { ADMIN_HASH, PLANNER_HASH } from '@/core/hashRoute';
import { RoleChip } from '@/features/admin/portal/RoleChip';
import { useAuthStore } from '@/features/admin/store/authStore';
import { ThemeToggle } from '@/features/common/ThemeToggle';
import { navPageFor, selectVisibleNav } from '@/features/admin/utils/portalAccess';
import type { PortalPage } from '@/features/admin/utils/portalAccess';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const NAV_ICONS: Record<PortalPage, LucideIcon> = {
    'admin-overview': LayoutDashboard,
    'admin-courses': BookOpen,
    'admin-baskets': Layers,
    'admin-accounts': Users,
    'mis-uploads': FileUp,
    'mis-review': FileUp,
};

interface PortalShellProps {
    page: PortalPage;
    children: ReactNode;
}

/**
 * Staff portal frame: a header with the account and sign-out, then navigation filtered by
 * permission, as a sidebar on desktop and a bottom tab bar in the thumb zone on phones.
 */
export function PortalShell({ page, children }: PortalShellProps) {
    const user = useAuthStore((state) => state.user);
    const logout = useAuthStore((state) => state.logout);
    const navItems = useAuthStore(useShallow(selectVisibleNav));
    const currentNavPage = navPageFor(page);

    return (
        <div className="flex h-dvh flex-col bg-canvas text-ink" data-testid="staff-portal">
            <header className="shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
                <div className="flex items-center gap-2 px-4 py-2 sm:px-6">
                    <a href={ADMIN_HASH} className={`min-w-0 flex-1 rounded-xl py-1 ${FOCUS_RING}`}>
                        <span className="block truncate font-display text-lg font-bold text-accent-strong">CourseFlow</span>
                        <span className="block truncate text-sm text-ink-muted">Staff portal</span>
                    </a>
                    {user && (
                        <div className="hidden min-w-0 items-center gap-2 sm:flex">
                            <span className="truncate text-sm font-medium text-ink" data-testid="staff-username">
                                {user.username}
                            </span>
                            <RoleChip role={user.role} />
                        </div>
                    )}
                    <a
                        href={PLANNER_HASH}
                        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted lg:hidden ${FOCUS_RING}`}
                        aria-label="Back to the planner"
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </a>
                    <ThemeToggle />
                    <button
                        type="button"
                        onClick={logout}
                        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        aria-label="Sign out"
                        data-testid="staff-sign-out"
                    >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Sign out</span>
                    </button>
                </div>
            </header>

            <div className="flex min-h-0 flex-1">
                <nav
                    aria-label="Staff portal"
                    className="hidden w-64 shrink-0 flex-col gap-1 border-r border-line bg-surface p-4 lg:flex"
                    data-testid="portal-sidebar"
                >
                    <ul className="space-y-1">
                        {navItems.map((item) => {
                            const Icon = NAV_ICONS[item.page];
                            const isCurrent = item.page === currentNavPage;
                            return (
                                <li key={item.page}>
                                    <a
                                        href={item.href}
                                        aria-current={isCurrent ? 'page' : undefined}
                                        className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-base font-medium ${FOCUS_RING} ${
                                            isCurrent ? 'bg-accent-soft text-accent-strong' : 'text-ink hover:bg-surface-muted'
                                        }`}
                                    >
                                        <Icon className="h-5 w-5" aria-hidden="true" />
                                        {item.label}
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                    <a
                        href={PLANNER_HASH}
                        className={`mt-auto flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`}
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        Back to the planner
                    </a>
                </nav>

                <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
            </div>

            <nav
                aria-label="Staff portal"
                className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
                data-testid="portal-tab-bar"
            >
                <ul className="flex">
                    {navItems.map((item) => {
                        const Icon = NAV_ICONS[item.page];
                        const isCurrent = item.page === currentNavPage;
                        return (
                            <li key={item.page} className="min-w-0 flex-1">
                                <a
                                    href={item.href}
                                    aria-current={isCurrent ? 'page' : undefined}
                                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-xs font-medium ${FOCUS_RING} ${
                                        isCurrent ? 'text-accent-strong' : 'text-ink-muted'
                                    }`}
                                >
                                    <span
                                        className={`flex h-7 w-12 items-center justify-center rounded-full ${isCurrent ? 'bg-accent-soft' : ''}`}
                                    >
                                        <Icon className="h-5 w-5" aria-hidden="true" />
                                    </span>
                                    {item.label}
                                </a>
                            </li>
                        );
                    })}
                </ul>
            </nav>
        </div>
    );
}
