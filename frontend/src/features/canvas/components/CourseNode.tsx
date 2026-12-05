import { memo, useMemo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { CalendarCheck, Lock, Plus } from 'lucide-react';

import { evaluatePlannedPrerequisite } from '@/core/algorithms/ast_evaluator';
import type { CourseLayoutNode } from '@/core/layout';
import { usePlannerStore } from '@/core/store';
import { EditCourseButton } from '@/features/admin/components/EditCourseButton';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import type { Course, CourseType } from '@/types/curriculum';

export type NodeHighlightStatus = 'normal' | 'active' | 'upstream' | 'downstream' | 'dimmed';

export interface ExtendedCourseNodeData {
    highlightStatus?: NodeHighlightStatus;
}

const TYPE_LABELS: Record<CourseType, string> = {
    CORE: 'Core',
    ELECTIVE: 'Elective',
    CAPSTONE: 'Capstone',
    LAB: 'Lab',
};

type CourseNodeState =
    | { kind: 'available' }
    | { kind: 'planned' }
    | { kind: 'locked'; label: string };

const STATE_CARD_STYLES: Record<CourseNodeState['kind'], string> = {
    available: 'bg-surface border-line',
    planned: 'bg-accent-soft/40 border-accent',
    locked: 'bg-surface-muted border-line',
};

// Graph focus wins over the course state so the selected path stays readable.
const HIGHLIGHT_CARD_STYLES: Record<NodeHighlightStatus, string> = {
    normal: '',
    active: 'border-accent ring-2 ring-accent ring-offset-2 ring-offset-canvas shadow-md',
    upstream: 'border-accent ring-1 ring-accent',
    downstream: 'border-success ring-1 ring-success',
    dimmed: 'opacity-30',
};

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const CHIP = 'inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium';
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
 * Course card on the prerequisite graph. The 240×110 box is fixed by the layout grid, so the
 * content is sized to fit: code · credits, a two-line title, then the type and state row.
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

    const isElective = course.type === 'ELECTIVE';
    const nodeState: CourseNodeState = !prereqEval.isSatisfied
        ? {
              kind: 'locked',
              label: getLockedLabel(prereqEval.missingCourseIds, prereqEval.creditDeficit, activeCourses),
          }
        : isElective && isSelectedElective
        ? { kind: 'planned' }
        : { kind: 'available' };

    const typeLabel = TYPE_LABELS[course.type] ?? TYPE_LABELS.CORE;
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
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openCourseDrawer(course);
                }
            }}
            className={`relative flex cursor-pointer select-none flex-col justify-between rounded-2xl border p-3 font-sans shadow-sm transition-[opacity,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none hover:shadow-md ${FOCUS_RING} ${STATE_CARD_STYLES[nodeState.kind]} ${HIGHLIGHT_CARD_STYLES[focusStatus]}`}
            style={{
                width: spanWidth ?? 240,
                height: 110,
            }}
            title={`${course.code}: ${course.title} — ${course.description || prereqEval.summary}`}
        >
            <Handle type="target" position={Position.Top} id="top" className={`${VISIBLE_HANDLE} !-top-1`} />
            <Handle type="target" position={Position.Left} id="left" className={HIDDEN_HANDLE} />

            <EditCourseButton course={course} placement="node" />

            <div className="flex items-baseline justify-between gap-2 text-sm leading-5">
                <span className="font-medium tabular-nums tracking-wide text-ink">{course.code}</span>
                <span className="shrink-0 tabular-nums text-ink-muted">
                    {course.totalCredits} cr
                    {isMultiSemester && ` · ${durationSemesters} semesters`}
                </span>
            </div>

            <p
                className={`line-clamp-2 text-sm font-semibold leading-snug ${
                    nodeState.kind === 'locked' ? 'text-ink-muted' : 'text-ink'
                }`}
            >
                {course.title}
            </p>

            <div className="flex items-center justify-between gap-2">
                {nodeState.kind === 'locked' ? (
                    <span
                        className={`${CHIP} border-line bg-surface text-ink-muted`}
                        title={prereqEval.summary}
                        data-testid="course-state-locked"
                    >
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{nodeState.label}</span>
                    </span>
                ) : (
                    <span className="text-xs font-medium text-ink-subtle">{typeLabel}</span>
                )}

                {isElective && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleElective(course.id);
                        }}
                        className={`${CHIP} shrink-0 cursor-pointer transition-colors duration-150 ease-out motion-reduce:transition-none ${FOCUS_RING} ${
                            isSelectedElective
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink'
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
                                <span>Add to plan</span>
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
