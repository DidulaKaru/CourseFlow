import { memo, useState, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, CircleCheck, EllipsisVertical, GraduationCap, List, Network, Search } from 'lucide-react';
import { usePlannerStore, calculateGraduationProgress } from '@/core/store';
import type { BasketProgress } from '@/core/store';
import { useProgram } from '@/core/programCatalog';
import { AdminAccessControl } from '@/features/admin/components/AdminAccessControl';
import { ThemeToggle } from '@/features/common/ThemeToggle';
import { ExportPdfButton } from '@/features/planner/components/ExportPdfButton';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import { useMediaQuery } from '@/features/common/useMediaQuery';
import type { Course, DegreeProgram } from '@/types/curriculum';
import { DegreeSelector } from './DegreeSelector';
import { PlanSelector } from './PlanSelector';
import { BasketRequirementsPanel } from './BasketRequirements';
import { CourseSearchModal } from './CourseSearchModal';

export interface TopNavProps {
    courses?: Course[];
    program?: DegreeProgram;
    totalCreditsRequired?: number;
    className?: string;
    children?: React.ReactNode;
}

type ViewMode = 'list' | 'canvas';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const ICON_BUTTON = `inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl text-ink hover:bg-surface-muted ${FOCUS_RING}`;

interface CreditProgressProps {
    plannedCredits: number;
    targetCredits: number;
    isEligible: boolean;
    baskets: readonly BasketProgress[];
    testId: string;
    className?: string;
}

function CreditProgress({ plannedCredits, targetCredits, isEligible, baskets, testId, className = '' }: CreditProgressProps) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const fraction = Math.min(1, Math.max(0, plannedCredits / targetCredits));
    const remaining = Math.max(0, targetCredits - plannedCredits);
    const basketsShort = baskets.filter((basket) => !basket.isSatisfied).length;
    const panelId = `${testId}-baskets`;

    useEffect(() => {
        if (!isOpen) return;
        const closeOnOutsidePointer = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsidePointer);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsidePointer);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [isOpen]);

    const meter = (
        <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm tabular-nums">
                <span>
                    <span className="font-semibold">{plannedCredits}</span>
                    <span className="text-ink-muted"> of {targetCredits} credits</span>
                </span>
                {isEligible ? (
                    <span className="inline-flex items-center gap-1 font-medium">
                        <CircleCheck className="h-4 w-4" aria-hidden="true" />
                        Fully planned
                    </span>
                ) : remaining > 0 ? (
                    <span className="hidden text-ink-muted sm:inline">{remaining} to go</span>
                ) : (
                    <span className="text-ink-muted">
                        {basketsShort} {basketsShort === 1 ? 'basket' : 'baskets'} to go
                    </span>
                )}
            </div>
            <div
                role="progressbar"
                aria-label="Planned credits"
                aria-valuemin={0}
                aria-valuemax={targetCredits}
                aria-valuenow={plannedCredits}
                aria-valuetext={`${plannedCredits} of ${targetCredits} credits planned`}
                className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
            >
                <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-250 ease-out ${isEligible ? 'bg-success' : 'bg-accent'}`}
                    style={{ transform: `scaleX(${fraction})` }}
                />
            </div>
        </>
    );

    const tone = isEligible ? 'text-success' : 'text-ink';
    if (baskets.length === 0) {
        return (
            <div className={`flex min-w-0 flex-col gap-1.5 ${tone} ${className}`} data-testid={testId}>
                {meter}
            </div>
        );
    }

    return (
        <div ref={containerRef} className={`relative min-w-0 ${className}`} data-testid={testId}>
            <button
                type="button"
                onClick={() => setIsOpen((open) => !open)}
                aria-expanded={isOpen}
                aria-controls={panelId}
                title="Show credit basket requirements"
                className={`flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2 text-left hover:bg-surface-muted ${FOCUS_RING} ${tone}`}
            >
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">{meter}</span>
                <ChevronDown
                    className={`h-4 w-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                />
            </button>
            {isOpen && <BasketRequirementsPanel id={panelId} baskets={baskets} />}
        </div>
    );
}

function ViewToggle({ mode, onChange, labelClassName }: { mode: ViewMode; onChange: (mode: ViewMode) => void; labelClassName: string }) {
    const options: { value: ViewMode; label: string; ariaLabel: string; Icon: typeof List }[] = [
        { value: 'list', label: 'List', ariaLabel: 'Semester list view', Icon: List },
        { value: 'canvas', label: 'Map', ariaLabel: 'Prerequisite map view', Icon: Network },
    ];
    return (
        <div role="group" aria-label="View" className="inline-flex shrink-0 gap-1 rounded-xl bg-surface-muted p-1">
            {options.map(({ value, label, ariaLabel, Icon }) => {
                const isActive = mode === value;
                return (
                    <button
                        key={value}
                        type="button"
                        onClick={() => onChange(value)}
                        aria-pressed={isActive}
                        aria-label={ariaLabel}
                        title={ariaLabel}
                        className={`inline-flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors ${FOCUS_RING} ${
                            isActive ? 'bg-surface text-accent-strong shadow-sm' : 'text-ink-muted hover:text-ink'
                        }`}
                    >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span className={labelClassName}>{label}</span>
                    </button>
                );
            })}
        </div>
    );
}

/** Phone overflow menu: view switch, PDF export and the faculty entry, so the app bar never wraps at 320px. */
function MoreMenu({
    mode,
    onModeChange,
    children,
}: {
    mode: ViewMode;
    onModeChange: (mode: ViewMode) => void;
    children?: React.ReactNode;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        const closeOnOutsidePointer = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsidePointer);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsidePointer);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [isOpen]);

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setIsOpen((open) => !open)}
                className={ICON_BUTTON}
                aria-expanded={isOpen}
                aria-controls="top-nav-more-menu"
                aria-label="More options"
                data-testid="top-nav-more-button"
            >
                <EllipsisVertical className="h-5 w-5" aria-hidden="true" />
            </button>
            {isOpen && (
                <div
                    id="top-nav-more-menu"
                    className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-1.5rem)] space-y-3 rounded-2xl border border-line bg-surface p-3 text-ink shadow-lg"
                    data-testid="top-nav-more-menu"
                >
                    <div className="space-y-2">
                        <p className="text-sm font-medium text-ink-muted">View</p>
                        <div className="flex">
                            <ViewToggle
                                mode={mode}
                                onChange={(next) => {
                                    onModeChange(next);
                                    setIsOpen(false);
                                }}
                                labelClassName=""
                            />
                        </div>
                    </div>
                    <ExportPdfButton className="w-full" label="Download plan as PDF" />
                    {children}
                    <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                        <span className="text-sm text-ink-muted">Appearance</span>
                        <ThemeToggle />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-ink-muted">Faculty staff</span>
                        <AdminAccessControl />
                    </div>
                </div>
            )}
        </div>
    );
}

export const TopNav = memo(function TopNav({
    courses,
    program,
    totalCreditsRequired = 150,
    className = '',
    children,
}: TopNavProps) {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const mobileViewMode = usePlannerStore((state) => state.mobileViewMode);
    const setMobileViewMode = usePlannerStore((state) => state.setMobileViewMode);

    const [isSearchOpen, setIsSearchOpen] = useState(false);
    // Phones get one compact row plus an overflow menu; each control still renders only once.
    const isCompact = useMediaQuery('(max-width: 639.98px)');
    // Below lg the top row has no room for the plan switcher beside the actions, so it joins the credit row.
    const isNarrow = useMediaQuery('(max-width: 1023.98px)');
    const isPlanInSecondRow = isCompact || isNarrow;

    // Global keyboard shortcut: Cmd+K / Ctrl+K or '/' to toggle search dialog
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const isEditingText =
                e.target instanceof HTMLInputElement ||
                e.target instanceof HTMLTextAreaElement ||
                (e.target instanceof HTMLElement && e.target.isContentEditable);

            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setIsSearchOpen((prev) => !prev);
            } else if (e.key === '/' && !isEditingText) {
                e.preventDefault();
                setIsSearchOpen(true);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const liveProgram = useProgram(activeProgramId);
    const currentProgram = program ?? liveProgram;
    const programCourses = useProgramCourses(activeProgramId);
    const activeCourses = courses ?? programCourses;
    const targetCredits = totalCreditsRequired ?? currentProgram.totalCreditsRequired ?? 150;

    const progress = useMemo(() => {
        return calculateGraduationProgress(activeCourses, selectedElectiveIds, targetCredits, currentProgram.baskets);
    }, [activeCourses, selectedElectiveIds, targetCredits, currentProgram.baskets]);

    return (
        <>
            <header
                className={`relative z-30 w-full shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] font-sans text-ink ${className}`}
                data-testid="top-nav"
            >
                <div className="flex min-h-14 items-center gap-2 px-3 py-1.5 sm:gap-3 sm:px-6">
                    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3" data-testid="top-nav-leading">
                        <div className="hidden shrink-0 items-center gap-2 md:flex">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-on-accent">
                                <GraduationCap className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <span className="sr-only font-display text-base font-bold text-ink 2xl:not-sr-only">CourseFlow</span>
                        </div>

                        <DegreeSelector />
                        {!isPlanInSecondRow && <PlanSelector />}
                    </div>

                    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                        <div className="hidden w-64 xl:flex">
                            <CreditProgress
                                plannedCredits={progress.plannedCredits}
                                targetCredits={targetCredits}
                                isEligible={progress.isEligible}
                                baskets={progress.baskets}
                                testId="graduation-credit-counter"
                                className="w-full"
                            />
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsSearchOpen(true)}
                            className={`${ICON_BUTTON} px-2.5`}
                            title="Search courses (Ctrl+K)"
                            aria-label="Search courses"
                        >
                            <Search className="h-5 w-5" aria-hidden="true" />
                            <span className="hidden text-sm font-medium 2xl:inline">Search</span>
                        </button>

                        {isCompact ? (
                            <MoreMenu mode={mobileViewMode} onModeChange={setMobileViewMode}>
                                {children}
                            </MoreMenu>
                        ) : (
                            <>
                                <ViewToggle mode={mobileViewMode} onChange={setMobileViewMode} labelClassName="hidden lg:inline" />
                                {children}
                                <ExportPdfButton />
                                <ThemeToggle />
                                <AdminAccessControl />
                            </>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-3 border-t border-line px-3 py-2 sm:px-6 xl:hidden">
                    {isPlanInSecondRow && <PlanSelector />}
                    <CreditProgress
                        plannedCredits={progress.plannedCredits}
                        targetCredits={targetCredits}
                        isEligible={progress.isEligible}
                        baskets={progress.baskets}
                        testId="graduation-credit-counter-mobile"
                        className="flex-1 sm:max-w-md"
                    />
                </div>
            </header>

            <CourseSearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        </>
    );
});
