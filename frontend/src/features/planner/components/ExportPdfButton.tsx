import { memo, useMemo, useSyncExternalStore } from 'react';
import { PDFDownloadLink } from '@react-pdf/renderer';
import { Download } from 'lucide-react';

import { usePlannerStore } from '@/core/store';
import { useProgram } from '@/core/programCatalog';
import { StudyPlanPDF } from '@/features/planner/StudyPlanPDF';
import { getPdfFileName } from '@/features/planner/utils/pdfFilename';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import type { DegreeProgram } from '@/types/curriculum';

export interface ExportPdfButtonProps {
    program?: DegreeProgram;
    customFileName?: string;
    className?: string;
    /** Visible label; by default "PDF", widened to "Download PDF" from the lg breakpoint. */
    label?: string;
}

const emptySubscribe = () => () => {};

const BUTTON_CLASS =
    'inline-flex min-h-11 shrink-0 select-none items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium';

/**
 * Study plan PDF download (CF-116), linking to the client-compiled StudyPlanPDF document.
 * Safely guards against SSR hydration mismatch using useSyncExternalStore.
 */
export const ExportPdfButton = memo(function ExportPdfButton({
    program: injectedProgram,
    customFileName,
    className = '',
    label,
}: ExportPdfButtonProps) {
    // Client-side hydration guard
    const isClient = useSyncExternalStore(
        emptySubscribe,
        () => true,
        () => false
    );

    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const activePlanId = usePlannerStore((state) => state.activePlanId);
    const plans = usePlannerStore((state) => state.plans);
    const activePlan = plans[activeProgramId]?.find((p) => p.id === activePlanId);

    const liveProgram = useProgram(activeProgramId);
    const activeProgram = injectedProgram ?? liveProgram;
    const activeCourses = useProgramCourses(activeProgram.id);

    const dynamicFileName = useMemo(() => {
        if (customFileName) return customFileName;
        return getPdfFileName(activeProgram.name);
    }, [customFileName, activeProgram.name]);

    const visibleLabel = label ?? (
        <>
            <span className="hidden lg:inline">Download </span>PDF
        </>
    );

    // Initial server/static placeholder before mount
    if (!isClient) {
        return (
            <button
                type="button"
                disabled
                className={`${BUTTON_CLASS} cursor-not-allowed text-ink-muted ${className}`}
                data-testid="export-pdf-button-loading"
                aria-label="Preparing your study plan PDF"
            >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{visibleLabel}</span>
            </button>
        );
    }

    return (
        <PDFDownloadLink
            document={
                <StudyPlanPDF
                    program={activeProgram}
                    courses={activeCourses}
                    selectedElectiveIds={selectedElectiveIds}
                    totalCreditsRequired={activeProgram.totalCreditsRequired}
                    planName={activePlan?.name}
                />
            }
            fileName={dynamicFileName}
            className={`${BUTTON_CLASS} cursor-pointer text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
            data-testid="export-pdf-button"
            aria-label="Download your study plan as a PDF"
        >
            {({ loading }) => (
                <>
                    <Download className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span>{loading ? 'Preparing PDF…' : visibleLabel}</span>
                </>
            )}
        </PDFDownloadLink>
    );
});
