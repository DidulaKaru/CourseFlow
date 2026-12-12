import { useEffect } from 'react';
import { useHashRoute } from '@/core/hashRoute';
import { usePlannerStore } from '@/core/store';
import { useProgram, useProgramCatalogStore } from '@/core/programCatalog';
import { CourseEditorModal } from '@/features/admin/components/CourseEditorModal';
import { PrerequisiteEditorModal } from '@/features/admin/components/PrerequisiteEditorModal';
import { useAdminSessionLifecycle } from '@/features/admin/hooks/useAdminSessionLifecycle';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import { AdminPortal } from '@/features/admin/portal/AdminPortal';
import { CurriculumCanvas } from '@/features/canvas/CurriculumCanvas';
import { TopNav } from '@/features/canvas/components/TopNav';
import { SemesterFeed } from '@/features/canvas/components/SemesterFeed';
import { ErrorBoundary } from '@/features/common/ErrorBoundary';
import { ModuleDetailsDrawer } from '@/features/drawer/ModuleDetailsDrawer';

export default function App() {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const mobileViewMode = usePlannerStore((state) => state.mobileViewMode);
    const setMobileViewMode = usePlannerStore((state) => state.setMobileViewMode);
    const activeProgram = useProgram(activeProgramId);
    const loadProgram = useProgramCatalogStore((state) => state.loadProgram);
    const activeCourses = useProgramCourses(activeProgramId);
    const route = useHashRoute();
    // Runs on every screen so a faculty session refreshes and expires on time wherever the user is.
    useAdminSessionLifecycle();

    // Fetch again whenever the student returns to the tab or reconnects, so staff edits show up without a reload.
    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState === 'visible') void loadProgram(activeProgramId);
        };
        refresh();
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('online', refresh);
        return () => {
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('online', refresh);
        };
    }, [activeProgramId, loadProgram]);

    // The department accent tokens in index.css switch on this attribute (ce teal, ee orange).
    useEffect(() => {
        if (typeof document !== 'undefined') {
            document.documentElement.dataset.department =
                activeProgramId === 'electrical-eng' ? 'ee' : 'ce';
        }
    }, [activeProgramId]);

    // Phones open on the semester list; the prerequisite map is an optional view there.
    useEffect(() => {
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
            setMobileViewMode('list');
        }
    }, [setMobileViewMode]);

    // Every faculty route belongs to the portal, which handles sign-in and role checks itself.
    if (route.name !== 'planner') {
        return (
            <ErrorBoundary fallbackTitle="Something went wrong in the staff portal">
                <AdminPortal />
            </ErrorBoundary>
        );
    }

    return (
        <ErrorBoundary>
            <div className="flex min-h-dvh w-full flex-col bg-canvas font-sans text-ink">
                <TopNav
                    courses={activeCourses}
                    program={activeProgram}
                    totalCreditsRequired={activeProgram.totalCreditsRequired}
                />
                <main className="relative min-h-64 w-full flex-1">
                    {/* Absolutely filled so the map gets a definite size and the list scrolls inside it. */}
                    <div className="absolute inset-0">
                        <ErrorBoundary fallbackTitle="Something went wrong showing your courses">
                            {mobileViewMode === 'list' ? (
                                <SemesterFeed />
                            ) : (
                                <CurriculumCanvas
                                    key={activeProgram.id}
                                    courses={activeCourses}
                                    programName={activeProgram.name}
                                />
                            )}
                        </ErrorBoundary>
                    </div>
                    <ModuleDetailsDrawer />
                    <CourseEditorModal />
                    <PrerequisiteEditorModal />
                </main>
            </div>
        </ErrorBoundary>
    );
}
