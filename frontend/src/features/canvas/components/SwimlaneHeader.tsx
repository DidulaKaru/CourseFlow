import { memo, useMemo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { SwimlaneHeaderLayoutNode } from '@/core/layout';
import { usePlannerStore, calculateSemesterCredits } from '@/core/store';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import type { Course } from '@/types/curriculum';

export interface SwimlaneHeaderProps {
    semesterIndex: number;
    credits: number;
    minCredits?: number;
    maxCredits?: number;
    courseCount?: number;
    className?: string;
    style?: React.CSSProperties;
}

type SemesterLoad = 'light' | 'good' | 'heavy';

const LOAD_STATUS: Record<
    SemesterLoad,
    { label: string; Icon: LucideIcon; chip: string; meter: string; testId: string }
> = {
    light: {
        label: 'Light load',
        Icon: CircleAlert,
        chip: 'bg-warning-soft text-warning',
        meter: 'bg-warning',
        testId: 'load-badge-underload',
    },
    good: {
        label: 'Good load',
        Icon: CircleCheck,
        chip: 'bg-success-soft text-success',
        meter: 'bg-success',
        testId: 'load-badge-valid',
    },
    heavy: {
        label: 'Heavy load',
        Icon: TriangleAlert,
        chip: 'bg-warning-soft text-warning',
        meter: 'bg-warning',
        testId: 'load-badge-overload',
    },
};

/** Semester heading row: title, course count, credit total and a load status with icon and label. */
export const SwimlaneHeader = memo(function SwimlaneHeader({
    semesterIndex,
    credits,
    minCredits = 18,
    maxCredits = 24,
    courseCount,
    className = '',
    style,
}: SwimlaneHeaderProps) {
    const load: SemesterLoad = credits < minCredits ? 'light' : credits > maxCredits ? 'heavy' : 'good';
    const status = LOAD_STATUS[load];
    const meterPercentage = Math.min(100, Math.max(0, Math.round((credits / maxCredits) * 100)));

    return (
        <div
            className={`flex select-none items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-2.5 font-sans text-ink shadow-sm ${className}`}
            style={style}
            data-testid={`swimlane-header-${semesterIndex}`}
        >
            <div className="flex shrink-0 items-baseline gap-3">
                <h2 className="font-display text-lg font-semibold leading-tight text-ink">
                    Semester {semesterIndex}
                </h2>
                {courseCount !== undefined && (
                    <span className="text-sm text-ink-muted">
                        {courseCount} {courseCount === 1 ? 'course' : 'courses'}
                    </span>
                )}
            </div>

            <div className="mx-4 hidden max-w-xs flex-1 md:block">
                <p className="mb-1 text-xs text-ink-subtle">
                    Aim for {minCredits}–{maxCredits} credits
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                    <div
                        className={`h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none ${status.meter}`}
                        style={{ width: `${meterPercentage}%` }}
                    />
                </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
                <span className="text-sm font-medium tabular-nums text-ink">{credits} credits</span>
                <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium ${status.chip}`}
                    data-testid={status.testId}
                >
                    <status.Icon className="h-4 w-4" aria-hidden="true" />
                    {status.label}
                </span>
            </div>
        </div>
    );
});

/**
 * React Flow Custom Node for rendering Swimlane Headers directly in the canvas.
 */
export const SwimlaneHeaderNode = memo(function SwimlaneHeaderNode({
    data,
}: NodeProps<SwimlaneHeaderLayoutNode>) {
    const { semesterIndex, courseCount, width } = data;
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);

    const activeCourses = useProgramCourses(activeProgramId);
    const credits = useMemo(() => {
        return calculateSemesterCredits(semesterIndex, activeCourses, selectedElectiveIds);
    }, [semesterIndex, activeCourses, selectedElectiveIds]);

    return (
        <div style={{ width: width ?? 1280 }} className="pointer-events-auto">
            <SwimlaneHeader
                semesterIndex={semesterIndex}
                credits={credits}
                courseCount={courseCount}
            />
        </div>
    );
});

export interface SwimlaneHeadersProps {
    courses: Course[];
    semestersCount?: number;
    minCredits?: number;
    maxCredits?: number;
    className?: string;
}

/**
 * SwimlaneHeaders container component for testing and standalone layout rendering.
 */
export function SwimlaneHeaders({
    courses,
    semestersCount = 8,
    minCredits = 18,
    maxCredits = 24,
    className = '',
}: SwimlaneHeadersProps) {
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);

    const semesterData = Array.from({ length: semestersCount }, (_, idx) => {
        const sem = idx + 1;
        const credits = calculateSemesterCredits(sem, courses, selectedElectiveIds);
        return {
            semesterIndex: sem,
            credits,
        };
    });

    return (
        <div
            className={`flex flex-col gap-4 p-4 ${className}`}
            data-testid="swimlane-headers-container"
        >
            {semesterData.map((data) => (
                <SwimlaneHeader
                    key={`swimlane-col-${data.semesterIndex}`}
                    semesterIndex={data.semesterIndex}
                    credits={data.credits}
                    minCredits={minCredits}
                    maxCredits={maxCredits}
                />
            ))}
        </div>
    );
}
