import type { Edge, Node } from '@xyflow/react';
import type { CourseLayoutNode, SwimlaneHeaderLayoutNode } from '@/core/layout';
import type { NodeHighlightStatus } from '../components/CourseNode';

export type AnyCanvasNode = CourseLayoutNode | SwimlaneHeaderLayoutNode | Node;

export interface GraphHighlightResult {
    nodes: AnyCanvasNode[];
    edges: Edge[];
    upstreamIds: Set<string>;
    downstreamIds: Set<string>;
}

/**
 * Traverses backward along directed prerequisite edges (source -> target)
 * to find all transitive upstream prerequisites for a given course.
 */
export function getUpstreamCourseIds(nodeId: string, edges: Edge[]): Set<string> {
    const upstream = new Set<string>();
    const queue = [nodeId];
    const visited = new Set<string>([nodeId]);

    // Build incoming adjacency map: target -> source[]
    const incomingMap = new Map<string, string[]>();
    for (const edge of edges) {
        const sources = incomingMap.get(edge.target) ?? [];
        sources.push(edge.source);
        incomingMap.set(edge.target, sources);
    }

    while (queue.length > 0) {
        const curr = queue.shift()!;
        const parents = incomingMap.get(curr) ?? [];
        for (const p of parents) {
            if (!visited.has(p)) {
                visited.add(p);
                upstream.add(p);
                queue.push(p);
            }
        }
    }

    return upstream;
}

/**
 * Traverses forward along directed prerequisite edges (source -> target)
 * to find all transitive downstream electives and modules unlocked by a given course.
 */
export function getDownstreamCourseIds(nodeId: string, edges: Edge[]): Set<string> {
    const downstream = new Set<string>();
    const queue = [nodeId];
    const visited = new Set<string>([nodeId]);

    // Build outgoing adjacency map: source -> target[]
    const outgoingMap = new Map<string, string[]>();
    for (const edge of edges) {
        const targets = outgoingMap.get(edge.source) ?? [];
        targets.push(edge.target);
        outgoingMap.set(edge.source, targets);
    }

    while (queue.length > 0) {
        const curr = queue.shift()!;
        const children = outgoingMap.get(curr) ?? [];
        for (const c of children) {
            if (!visited.has(c)) {
                visited.add(c);
                downstream.add(c);
                queue.push(c);
            }
        }
    }

    return downstream;
}

interface EdgeLook {
    stroke: string;
    strokeWidth: number;
    opacity: number;
    zIndex: number;
}

// Strokes reference design tokens so the accent follows the active department.
const RESTING_EDGE: EdgeLook = { stroke: 'var(--color-line-strong)', strokeWidth: 1.5, opacity: 1, zIndex: 0 };
const FADED_EDGE: EdgeLook = { ...RESTING_EDGE, opacity: 0.3 };
const PREREQUISITE_EDGE: EdgeLook = { stroke: 'var(--color-accent)', strokeWidth: 2, opacity: 1, zIndex: 1 };
const UNLOCK_EDGE: EdgeLook = { stroke: 'var(--color-success)', strokeWidth: 2, opacity: 1, zIndex: 1 };

function styleEdge(edge: Edge, { stroke, strokeWidth, opacity, zIndex }: EdgeLook): Edge {
    return {
        ...edge,
        // Bezier curves read as gentle connections; highlighting never animates.
        type: 'default',
        animated: false,
        zIndex,
        style: {
            stroke,
            strokeWidth,
            opacity,
            strokeDasharray: edge.style?.strokeDasharray,
        },
    };
}

/**
 * Highlights the active course's prerequisites (accent) and the courses it unlocks (success),
 * and fades everything else.
 */
export function applyGraphHighlights(
    activeId: string | null,
    nodes: AnyCanvasNode[],
    edges: Edge[]
): GraphHighlightResult {
    if (!activeId) {
        const resetNodes: AnyCanvasNode[] = nodes.map((n) => {
            if (n.type !== 'courseNode') {
                return n;
            }
            return {
                ...n,
                data: {
                    ...n.data,
                    highlightStatus: 'normal' as NodeHighlightStatus,
                },
            };
        });

        return {
            nodes: resetNodes,
            edges: edges.map((e) => styleEdge(e, RESTING_EDGE)),
            upstreamIds: new Set<string>(),
            downstreamIds: new Set<string>(),
        };
    }

    const upstreamIds = getUpstreamCourseIds(activeId, edges);
    const downstreamIds = getDownstreamCourseIds(activeId, edges);

    const updatedNodes: AnyCanvasNode[] = nodes.map((n) => {
        if (n.type !== 'courseNode') {
            return n;
        }

        let status: NodeHighlightStatus = 'dimmed';
        if (n.id === activeId) {
            status = 'active';
        } else if (upstreamIds.has(n.id)) {
            status = 'upstream';
        } else if (downstreamIds.has(n.id)) {
            status = 'downstream';
        }

        return {
            ...n,
            data: {
                ...n.data,
                highlightStatus: status,
            },
        };
    });

    const updatedEdges: Edge[] = edges.map((e) => {
        const isUpstreamEdge =
            (upstreamIds.has(e.source) || e.source === activeId) &&
            (upstreamIds.has(e.target) || e.target === activeId);

        const isDownstreamEdge =
            (downstreamIds.has(e.source) || e.source === activeId) &&
            (downstreamIds.has(e.target) || e.target === activeId);

        if (isUpstreamEdge) {
            return styleEdge(e, PREREQUISITE_EDGE);
        }
        if (isDownstreamEdge) {
            return styleEdge(e, UNLOCK_EDGE);
        }
        return styleEdge(e, FADED_EDGE);
    });

    return {
        nodes: updatedNodes,
        edges: updatedEdges,
        upstreamIds,
        downstreamIds,
    };
}
