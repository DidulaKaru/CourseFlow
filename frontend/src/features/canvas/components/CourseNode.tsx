import { memo, useMemo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { CalendarCheck, Lock, Plus } from 'lucide-react';

import { evaluatePlannedPrerequisite } from '@/core/algorithms/ast_evaluator';
import { COURSE_TYPE_LABELS, isElective } from '@/core/courseTypes';
import { DEFAULT_LAYOUT_CONFIG } from '@/core/layout';
import type { CourseLayoutNode } from '@/core/layout';
import { usePlannerStore } from '@/core/store';
import { EditCourseButton } from '@/features/admin/components/EditCourseButton';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import type { Course, CourseType } from '@/types/curriculum';

export type NodeHighlightStatus = 'normal' | 'active' | 'upstream' | 'downstream' | 'dimmed';

export interface ExtendedCourseNodeData {
    highlightStatus?: NodeHighlightStatus;
}


type CourseNodeState =
    | { kind: 'available' }
    | { kind: 'planned' }
    | { kind: 'locked'; label: string };

// One hue per type on the stripe; the legend names them (the minimap uses the same tokens).
const TYPE_STRIPES: Record<CourseType, string> = {
    CORE: 'bg-type-core',
    TECHNICAL_ELECTIVE: 'bg-type-technical',
    GENERAL_ELECTIVE: 'bg-type-general',
    CAPSTONE: 'bg-type-capstone',
    LAB: 'bg-type-lab',
};

// An elective is see-through until the student adds it to the plan; required courses are always in the plan.
const CARD_FILL = {
    inPlan: 'bg-surface',
    electiveNotInPlan: 'bg-surface/40',
    locked: 'bg-surface-muted',
    lockedElectiveNotInPlan: 'bg-surface-muted/40',
} as const;

// Graph focus wins over the course state so the selected path stays readable.
const HIGHLIGHT_CARD_STYLES: Record<NodeHighlightStatus, string> = {
    normal: '',
    active: 'border-accent ring-2 ring-accent ring-offset-2 ring-offset-canvas shadow-md',
    upstream: 'border-accent ring-1 ring-accent',
    downstream: 'border-success ring-1 ring-success',
    dimmed: 'opacity-30',
};

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const CHIP = 'inline-flex h-6 min-w-0 items-center gap-1 rounded-full border px-2 text-xs font-medium';
const HIDDEN_HANDLE = '!h-1.5 !w-1.5 !min-h-0 !min-w-0 !border-0 !bg-transparent hover:!shadow-none';
const VISIBLE_HANDLE = '!h-2 !w-2 !min-h-0 !min-w-0 !rounded-full !border-0 !bg-line-strong hover:!shadow-none';

function getLockedLabel(
    missingCourseIds: readonly string[],
    creditDeficit: number,
    courses: readonly Course[]
): string {
    const [firstMissingId] = missingCourseIds;
    if (firstMissingId !== undefined) {
        const code = courses.find((c) => c.id === firstMissingId || c.code === firstMissingId)?.code ?? firstMissingId;
        const others = missingCourseIds.length - 1;
        return others > 0 ? `Needs ${code} +${others}` : `Needs ${code}`;
    }
    if (creditDeficit > 0) {
        return `Needs ${creditDeficit} more credits`;
    }
    return 'Needs prerequisites';
}

/**
 * Course card on the prerequisite graph. The box is fixed by the layout grid, so the content is sized
 * to fit: a two-line title, then the credits and state row. The type shows as the stripe colour and the
 * code stays in the accessible name and the tooltip.
 */
export const CourseNode = memo(function CourseNode({
    data,
    selected,
}: NodeProps<CourseLayoutNode>) {
    const { course, isMultiSemester, durationSemesters, spanWidth } = data;
    const highlightStatus = (data as ExtendedCourseNodeData).highlightStatus ?? 'normal';

    const isSelectedElective = usePlannerStore((state) => state.isElectiveSelected(course.id));
    const toggleElective = usePlannerStore((state) => state.toggleElective);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const openCourseDrawer = usePlannerStore((state) => state.openCourseDrawer);

    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const activeCourses = useProgramCourses(activeProgramId);

    const prereqEval = useMemo(() => {
        return evaluatePlannedPrerequisite(course, activeCourses, selectedElectiveIds);
    }, [course, activeCourses, selectedElectiveIds]);

    const isCourseElective = isElective(course);
    const nodeState: CourseNodeState = !prereqEval.isSatisfied
        ? {
              kind: 'locked',
              label: getLockedLabel(prereqEval.missingCourseIds, prereqEval.creditDeficit, activeCourses),
          }
        : isCourseElective && isSelectedElective
        ? { kind: 'planned' }
        : { kind: 'available' };

    const typeLabel = COURSE_TYPE_LABELS[course.type] ?? COURSE_TYPE_LABELS.CORE;
    const typeStripe = TYPE_STRIPES[course.type] ?? TYPE_STRIPES.CORE;
    const isNotInPlan = isCourseElective && !isSelectedElective;
    const cardFill =
        nodeState.kind === 'locked'
            ? isNotInPlan
                ? CARD_FILL.lockedElectiveNotInPlan
                : CARD_FILL.locked
            : isNotInPlan
            ? CARD_FILL.electiveNotInPlan
            : CARD_FILL.inPlan;
    const cardBorder = nodeState.kind === 'planned' ? 'border-accent' : 'border-line';
    const stateLabel =
        nodeState.kind === 'locked' ? nodeState.label : nodeState.kind === 'planned' ? 'Planned' : null;
    const focusStatus: NodeHighlightStatus = selected && highlightStatus === 'normal' ? 'active' : highlightStatus;

    return (
        <div
            role="article"
            tabIndex={0}
            aria-label={`${course.code}: ${course.title}, ${course.totalCredits} credits, ${typeLabel}${
                stateLabel ? `, ${stateLabel}` : ''
            }`}
            data-state={nodeState.kind}
            data-in-plan={!isNotInPlan}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openCourseDrawer(course);
                }
            }}
            className={`relative flex cursor-pointer select-none flex-col justify-between gap-1 rounded-2xl border py-2 pr-3 pl-4 font-sans shadow-sm transition-[opacity,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none hover:shadow-md ${FOCUS_RING} ${cardFill} ${cardBorder} ${HIGHLIGHT_CARD_STYLES[focusStatus]}`}
            style={{
                width: spanWidth ?? 240,
                height: DEFAULT_LAYOUT_CONFIG.nodeHeight,
            }}
            title={`${course.code}: ${course.title} — ${course.description || prereqEval.summary}`}
        >
            <Handle type="target" position={Position.Top} id="top" className={`${VISIBLE_HANDLE} !-top-1`} />
            <Handle type="target" position={Position.Left} id="left" className={HIDDEN_HANDLE} />

            <EditCourseButton course={course} placement="node" />

            <span
                className={`absolute top-3 bottom-3 left-1.5 w-1 rounded-full ${typeStripe}`}
                aria-hidden="true"
                data-testid="course-type-stripe"
            />

            <p
                className={`line-clamp-2 text-sm font-semibold leading-snug ${
                    nodeState.kind === 'locked' ? 'text-ink-muted' : 'text-ink'
                }`}
            >
                {course.title}
            </p>

            <div className="flex min-w-0 items-center gap-2">
                <span className="flex min-w-0 flex-1 items-baseline gap-1.5 text-xs leading-6">
                    <span className="truncate tabular-nums text-ink-muted">
                        {course.totalCredits} cr
                        {isMultiSemester && ` · ${durationSemesters} semesters`}
                    </span>
                </span>

                {nodeState.kind === 'locked' && (
                    <span
                        className={`${CHIP} border-line bg-surface text-ink-muted`}
                        title={prereqEval.summary}
                        data-testid="course-state-locked"
                    >
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{nodeState.label}</span>
                    </span>
                )}

                {isCourseElective && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleElective(course.id);
                        }}
                        className={`${CHIP} shrink-0 cursor-pointer transition-colors duration-150 ease-out motion-reduce:transition-none ${FOCUS_RING} ${
                            isSelectedElective
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'w-6 justify-center border-line bg-surface px-0 text-ink-muted hover:bg-surface-muted hover:text-ink'
                        }`}
                        title={isSelectedElective ? 'Remove elective from plan' : 'Add elective to plan'}
                        aria-pressed={isSelectedElective}
                    >
                        {isSelectedElective ? (
                            <>
                                <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Planned</span>
                            </>
                        ) : (
                            <>
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="sr-only">Add to plan</span>
                            </>
                        )}
                    </button>
                )}
            </div>

            <Handle type="source" position={Position.Bottom} id="bottom" className={`${VISIBLE_HANDLE} !-bottom-1`} />
            <Handle type="source" position={Position.Right} id="right" className={HIDDEN_HANDLE} />
        </div>
    );
});
