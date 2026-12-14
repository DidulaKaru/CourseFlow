import { ArrowLeft, Lock } from 'lucide-react';
import { ADMIN_HASH, useHashRoute } from '@/core/hashRoute';
import type { AdminRoute } from '@/core/hashRoute';
import { AccountsPage } from '@/features/admin/portal/AccountsPage';
import { BasketsPage } from '@/features/admin/portal/BasketsPage';
import { CoursesPage } from '@/features/admin/portal/CoursesPage';
import { OverviewPage } from '@/features/admin/portal/OverviewPage';
import { PortalShell } from '@/features/admin/portal/PortalShell';
import { StaffSignInPage } from '@/features/admin/portal/StaffSignInPage';
import { selectIsAdminMode, useAuthStore } from '@/features/admin/store/authStore';
import { canOpenPage } from '@/features/admin/utils/portalAccess';
import type { PortalPage } from '@/features/admin/utils/portalAccess';
import { ExtractionReviewPage } from '@/features/mis/pages/ExtractionReviewPage';
import { MisIngestionPage } from '@/features/mis/pages/MisIngestionPage';

/**
 * Entry point for every `#/admin…` route. Signed-out visitors get the staff sign-in page at
 * whatever portal address they opened; once signed in, that same address opens its page.
 */
export function AdminPortal() {
    const route = useHashRoute();
    const isSignedIn = useAuthStore(selectIsAdminMode);
    if (!isSignedIn) return <StaffSignInPage />;

    const portalRoute: AdminRoute = route.name === 'planner' ? { name: 'admin-overview' } : route;
    return (
        <PortalShell page={portalRoute.name}>
            <PortalPageContent route={portalRoute} />
        </PortalShell>
    );
}

function PortalPageContent({ route }: { route: AdminRoute }) {
    const isAllowed = useAuthStore(canOpenPage(route.name));
    if (!isAllowed) return <NotPermittedPanel page={route.name} />;

    switch (route.name) {
        case 'admin-overview':
            return <OverviewPage />;
        case 'admin-courses':
            return <CoursesPage />;
        case 'admin-baskets':
            return <BasketsPage />;
        case 'admin-accounts':
            return <AccountsPage />;
        case 'mis-uploads':
            return <MisIngestionPage />;
        case 'mis-review':
            return <ExtractionReviewPage jobId={route.jobId} />;
    }
}

const NOT_PERMITTED_COPY: Record<Exclude<PortalPage, 'admin-overview'>, { title: string; body: string }> = {
    'admin-courses': {
        title: 'Only administrators can edit courses',
        body: 'Your account can upload syllabi and review what was extracted. If a course needs a change, ask a curriculum administrator.',
    },
    'admin-baskets': {
        title: 'Only administrators can manage credit baskets',
        body: 'You can still set whether a course is core, a general elective or a technical elective while reviewing its syllabus.',
    },
    'admin-accounts': {
        title: 'Only administrators can manage staff accounts',
        body: 'Ask a curriculum administrator if a colleague needs an account or a password reset.',
    },
    'mis-uploads': {
        title: "Your account can't upload syllabi",
        body: 'Ask a curriculum administrator if you need access to syllabus uploads.',
    },
    'mis-review': {
        title: "Your account can't review extractions",
        body: 'Ask a curriculum administrator if you need access to syllabus reviews.',
    },
};

function NotPermittedPanel({ page }: { page: PortalPage }) {
    if (page === 'admin-overview') return null;
    const { title, body } = NOT_PERMITTED_COPY[page];
    return (
        <div className="mx-auto max-w-xl px-4 py-10 sm:px-6" data-testid="portal-not-permitted">
            <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-sm">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                </span>
                <h1 className="mt-3 font-display text-xl font-bold">{title}</h1>
                <p className="mt-2 text-base text-ink-muted">{body}</p>
                <a
                    href={ADMIN_HASH}
                    className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-base font-semibold text-on-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back to the overview
                </a>
            </div>
        </div>
    );
}
