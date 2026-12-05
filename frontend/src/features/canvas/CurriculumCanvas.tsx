import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    PanOnScrollMode,
    ReactFlow,
    ReactFlowProvider,
    useEdgesState,
    useNodesState,
    useReactFlow,
} from '@xyflow/react';
import type { Edge, NodeMouseHandler } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Map as MapIcon } from 'lucide-react';

import { calculateLayout } from '@/core/layout';
import { usePlannerStore } from '@/core/store';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import type { Course } from '@/types/curriculum';
import { CourseNode } from './components/CourseNode';
import type { ExtendedCourseNodeData, NodeHighlightStatus } from './components/CourseNode';
import { SwimlaneHeaderNode } from './components/SwimlaneHeader';
import {
    applyGraphHighlights,
    getDownstreamCourseIds,
    getUpstreamCourseIds,
    type AnyCanvasNode,
} from './utils/graphHighlight';
import {
    calculateCanvasTranslateExtent,
    getResponsiveViewport,
} from './utils/viewport';

// Register node types at module level
const nodeTypes = {
    courseNode: CourseNode,
    swimlaneHeader: SwimlaneHeaderNode,
};

const defaultEdgeOptions: Partial<Edge> = {
    type: 'default',
    animated: false,
};

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const HUD_BUTTON = `inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface text-sm font-medium text-ink-muted transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-surface-muted hover:text-ink ${FOCUS_RING}`;

const MINIMAP_COLORS: Record<NodeHighlightStatus, string> = {
    normal: 'var(--color-line-strong)',
    active: 'var(--color-accent-strong)',
    upstream: 'var(--color-accent)',
    downstream: 'var(--color-success)',
    dimmed: 'var(--color-line)',
};

function getMiniMapNodeColor(node: AnyCanvasNode): string {
    if (node.type !== 'courseNode') return 'var(--color-line)';
    const status = (node.data as ExtendedCourseNodeData).highlightStatus ?? 'normal';
    return MINIMAP_COLORS[status];
}

/** Camera moves are instant for people who ask the OS for reduced motion. */
function cameraDuration(ms: number): number {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return ms;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
}

export interface CurriculumCanvasProps {
    courses?: Course[];
    programName?: string;
    className?: string;
}

function InnerCurriculumCanvas({
    courses: propCourses,
    programName: propProgramName,
    className = '',
}: CurriculumCanvasProps) {
    const { setViewport, getViewport, setCenter } = useReactFlow();

    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const programCourses = useProgramCourses(activeProgramId);
    const courses = propCourses ?? programCourses;
    const programName =
        propProgramName ??
        (activeProgramId === 'electrical-eng' ? 'Electrical Engineering' : 'Computer Engineering');

    // Zustand store action to inspect course in slide-over drawer
    const openCourseDrawer = usePlannerStore((state) => state.openCourseDrawer);
    const closeCourseDrawer = usePlannerStore((state) => state.closeCourseDrawer);
    const inspectedCourse = usePlannerStore((state) => state.inspectedCourse);

    // Selection state
    const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
    const [showMobileRadar, setShowMobileRadar] = useState(false);

    // Only a deliberate choice focuses the graph. Hover never does: fading every other node as the pointer
    // crossed the graph made the whole canvas flash (design-philosophy.md section 6).
    const activeCourseId = selectedCourseId || inspectedCourse?.id || null;

    // 1. Calculate deterministic top-to-bottom layout from courses
    const layout = useMemo(() => {
        return calculateLayout(courses);
    }, [courses]);

    // 2. Camera Translate Extent (Strictly bounds scrolling so viewport cannot scroll out of graph)
    const translateExtent = useMemo(() => {
        return calculateCanvasTranslateExtent(layout);
    }, [layout]);

    // 3. React Flow node and edge state collections
    const [nodes, setNodes, onNodesChange] = useNodesState<AnyCanvasNode>(layout.nodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(layout.edges);

    // Derived active dependency statistics for the HUD overlay
    const { upstreamCount, downstreamCount } = useMemo(() => {
        if (!activeCourseId) {
            return { upstreamCount: 0, downstreamCount: 0 };
        }
        const u = getUpstreamCourseIds(activeCourseId, layout.edges);
        const d = getDownstreamCourseIds(activeCourseId, layout.edges);
        return {
            upstreamCount: u.size,
            downstreamCount: d.size,
        };
    }, [activeCourseId, layout.edges]);

    // 3. Re-apply dependency illumination & dimming whenever active course or layout changes
    useEffect(() => {
        const { nodes: updatedNodes, edges: updatedEdges } = applyGraphHighlights(
            activeCourseId,
            layout.nodes,
            layout.edges
        );
        setNodes(updatedNodes);
        setEdges(updatedEdges);
    }, [activeCourseId, layout, setNodes, setEdges]);

    // Adjust local selection state during render when courses dataset changes
    const [prevCourses, setPrevCourses] = useState(courses);
    if (prevCourses !== courses) {
        setPrevCourses(courses);
        setSelectedCourseId(null);
    }

    // 4. Selection handlers (click node to toggle selection, click canvas pane to deselect)
    const handleNodeClick: NodeMouseHandler<AnyCanvasNode> = useCallback(
        (_, node) => {
            if (node.type === 'courseNode' && 'course' in node.data) {
                const course = (node.data as { course: Course }).course;
                setSelectedCourseId((prev) => (prev === node.id ? null : node.id));
                openCourseDrawer(course);
            }
        },
        [openCourseDrawer]
    );

    const handlePaneClick = useCallback(() => {
        setSelectedCourseId(null);
        closeCourseDrawer();
    }, [closeCourseDrawer]);

    // Center node on canvas when inspectedCourse changes (e.g. from search or drawer foundation chip)
    useEffect(() => {
        if (inspectedCourse) {
            const targetNode = layout.nodes.find((n) => n.id === inspectedCourse.id);
            if (targetNode) {
                setCenter(targetNode.position.x + 120, targetNode.position.y + 55, {
                    duration: cameraDuration(600),
                    zoom: Math.max(getViewport().zoom, 0.75),
                });
            }
        }
    }, [inspectedCourse, layout.nodes, setCenter, getViewport]);

    // 6. Initial Viewport Calculation for React Flow
    const initialViewport = useMemo(() => {
        if (typeof window === 'undefined') return { x: 40, y: 30, zoom: 0.95 };
        return getResponsiveViewport(window.innerWidth);
    }, []);

    // Live auto-fit on window resize or mobile orientation change
    useEffect(() => {
        const handleResize = () => {
            if (typeof window === 'undefined') return;
            const nextVp = getResponsiveViewport(window.innerWidth);
            const current = getViewport();
            setViewport({
                x: nextVp.x,
                y: current.y,
                zoom: nextVp.zoom,
            });
        };

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [getViewport, setViewport]);

    // Adapt viewport when courses dataset changes
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const nextVp = getResponsiveViewport(window.innerWidth);
            setViewport(nextVp);
        }
    }, [courses, setViewport]);

    // Fit Graph Width action
    const handleFitWidth = useCallback(() => {
        if (typeof window === 'undefined') return;
        const nextVp = getResponsiveViewport(window.innerWidth);
        setViewport(nextVp, { duration: cameraDuration(400) });
    }, [setViewport]);

    // 7. Smooth Jump to Semester Handler with responsive header offset
    const handleJumpToSemester = useCallback(
        (semesterY: number) => {
            const current = getViewport();
            const headerOffset =
                typeof window === 'undefined'
                    ? 85
                    : window.innerWidth < 640
                    ? 110
                    : window.innerWidth < 1280
                    ? 95
                    : 85;
            setViewport(
                {
                    x: current.x,
                    y: -semesterY * current.zoom + headerOffset,
                    zoom: current.zoom,
                },
                { duration: cameraDuration(400) }
            );
        },
        [getViewport, setViewport]
    );

    // Lookup active course model for the HUD info banner
    const activeCourse = useMemo(() => {
        if (!activeCourseId) return null;
        return courses.find((c) => c.id === activeCourseId) ?? null;
    }, [activeCourseId, courses]);

    return (
        <div className={`relative h-full w-full overflow-hidden bg-canvas font-sans text-ink ${className}`}>
            <div className="pointer-events-auto absolute left-2 right-16 top-2 z-10 flex max-w-[calc(100vw-5rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-sm sm:left-4 sm:right-auto sm:top-4 sm:max-w-none sm:px-4">
                <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate font-display text-sm font-semibold text-ink">{programName}</span>
                    <span className="shrink-0 text-sm tabular-nums text-ink-muted">{courses.length} courses</span>
                </div>

                <div className="hidden items-center gap-3 text-xs text-ink-muted sm:flex" aria-label="Graph legend">
                    <span className="flex items-center gap-1.5">
                        <span className="h-0.5 w-4 rounded-full bg-accent" aria-hidden="true" />
                        Prerequisite
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="h-0.5 w-4 rounded-full bg-success" aria-hidden="true" />
                        Unlocks
                    </span>
                </div>

                <div className="flex max-w-full items-center gap-1.5 overflow-x-auto scrollbar-none">
                    <button
                        type="button"
                        onClick={handleFitWidth}
                        className={`${HUD_BUTTON} px-3`}
                        title="Fit the whole graph to the screen width"
                    >
                        Fit width
                    </button>
                    {layout.semesters.map((sem) => (
                        <button
                            key={`jump-${sem.semesterIndex}`}
                            type="button"
                            onClick={() => handleJumpToSemester(sem.y)}
                            className={`${HUD_BUTTON} px-2 tabular-nums`}
                            title={`Jump to Semester ${sem.semesterIndex}`}
                            aria-label={`Jump to Semester ${sem.semesterIndex}`}
                        >
                            S{sem.semesterIndex}
                        </button>
                    ))}
                </div>
            </div>

            <div className="absolute right-2 top-2 z-10 md:hidden">
                <button
                    type="button"
                    onClick={() => setShowMobileRadar((prev) => !prev)}
                    className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface text-ink-muted shadow-sm hover:bg-surface-muted hover:text-ink ${FOCUS_RING}`}
                    title="Show or hide the minimap"
                    aria-label="Toggle minimap"
                    aria-pressed={showMobileRadar}
                >
                    <MapIcon className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>

            {activeCourse && (
                <div className="absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-2 text-sm shadow-lg sm:bottom-6">
                    <div className="flex min-w-0 items-baseline gap-2">
                        <span className="shrink-0 font-medium tabular-nums tracking-wide text-accent-strong">
                            {activeCourse.code}
                        </span>
                        <span className="max-w-[120px] truncate text-ink-muted sm:max-w-[220px]">
                            {activeCourse.title}
                        </span>
                    </div>
                    <div className="hidden shrink-0 items-center gap-3 text-xs text-ink-muted sm:flex">
                        <span className="flex items-center gap-1.5">
                            <span className="h-0.5 w-3 rounded-full bg-accent" aria-hidden="true" />
                            {upstreamCount} {upstreamCount === 1 ? 'prerequisite' : 'prerequisites'}
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="h-0.5 w-3 rounded-full bg-success" aria-hidden="true" />
                            Unlocks {downstreamCount}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => openCourseDrawer(activeCourse)}
                        className={`${HUD_BUTTON} shrink-0 border-accent bg-accent px-3 text-white hover:bg-accent-strong hover:text-white`}
                        title="Open full course details"
                    >
                        Details
                    </button>
                    {selectedCourseId && (
                        <button type="button" onClick={handlePaneClick} className={`${HUD_BUTTON} shrink-0 px-3`}>
                            Clear
                        </button>
                    )}
                </div>
            )}

            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeClick={handleNodeClick}
                onPaneClick={handlePaneClick}
                nodeTypes={nodeTypes}
                defaultEdgeOptions={defaultEdgeOptions}
                panOnScroll={true}
                panOnScrollMode={PanOnScrollMode.Vertical}
                zoomOnScroll={false}
                zoomOnPinch={true}
                panOnDrag={true}
                translateExtent={translateExtent}
                defaultViewport={initialViewport}
                minZoom={0.12}
                maxZoom={2.5}
                nodesConnectable={false}
                elementsSelectable={true}
                proOptions={{ hideAttribution: true }}
                className="h-full w-full"
            >
                <Controls
                    showInteractive={false}
                    className="!overflow-hidden !rounded-xl !border !border-line !bg-surface !shadow-sm [&>button]:!h-9 [&>button]:!w-9 [&>button]:!border-b [&>button]:!border-line [&>button]:!bg-surface [&>button]:!fill-ink-muted [&>button]:!text-ink-muted [&>button:hover]:!bg-surface-muted [&>button:last-child]:!border-b-0"
                />

                <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="var(--color-line-strong)" />

                <MiniMap
                    nodeColor={getMiniMapNodeColor}
                    nodeStrokeWidth={0}
                    nodeBorderRadius={8}
                    zoomable
                    pannable
                    bgColor="var(--color-surface)"
                    maskColor="color-mix(in srgb, var(--color-ink) 6%, transparent)"
                    className={`!overflow-hidden !rounded-2xl !border !border-line !shadow-sm ${
                        showMobileRadar ? '!block' : '!hidden md:!block'
                    }`}
                />
            </ReactFlow>
        </div>
    );
}

export function CurriculumCanvas(props: CurriculumCanvasProps) {
    return (
        <ReactFlowProvider>
            <InnerCurriculumCanvas {...props} />
        </ReactFlowProvider>
    );
}
