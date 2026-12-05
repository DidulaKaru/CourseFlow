import { describe, expect, it } from 'vitest';
import type { Edge } from '@xyflow/react';
import type { CourseLayoutNode } from '@/core/layout';
import {
    applyGraphHighlights,
    getDownstreamCourseIds,
    getUpstreamCourseIds,
} from '../utils/graphHighlight';

// Helper to create minimal test nodes
function createMockNode(id: string): CourseLayoutNode {
    return {
        id,
        type: 'courseNode',
        position: { x: 0, y: 0 },
        data: {
            course: {
                id,
                code: id,
                title: `Title for ${id}`,
                description: '',
                totalCredits: 3,
                durationSemesters: 1,
                recommendedSemester: 1,
                creditDistribution: [],
                type: 'CORE',
                prerequisiteRule: null,
                corequisites: [],
                offeredSemesters: ['FALL'],
            },
            isMultiSemester: false,
            durationSemesters: 1,
            spanWidth: 240,
            semesterIndex: 1,
            slotIndex: 0,
        },
    };
}

describe('Graph Dependency Highlighting Engine', () => {
    // Chain: A -> B -> C -> D, and branching E -> C
    const edges: Edge[] = [
        { id: 'e-A-B', source: 'A', target: 'B', type: 'smoothstep' },
        { id: 'e-B-C', source: 'B', target: 'C', type: 'smoothstep' },
        { id: 'e-C-D', source: 'C', target: 'D', type: 'smoothstep' },
        { id: 'e-E-C', source: 'E', target: 'C', type: 'smoothstep' },
    ];

    const nodes: CourseLayoutNode[] = [
        createMockNode('A'),
        createMockNode('B'),
        createMockNode('C'),
        createMockNode('D'),
        createMockNode('E'),
        createMockNode('UNCONNECTED'),
    ];

    describe('Upstream Prerequisite Traversal', () => {
        it('identifies direct and transitive upstream prerequisites', () => {
            const upstreamOfC = getUpstreamCourseIds('C', edges);
            expect(upstreamOfC).toContain('B');
            expect(upstreamOfC).toContain('A');
            expect(upstreamOfC).toContain('E');
            expect(upstreamOfC).not.toContain('C');
            expect(upstreamOfC).not.toContain('D');
            expect(upstreamOfC.size).toBe(3);
        });

        it('returns empty set if course has no upstream prerequisites', () => {
            const upstreamOfA = getUpstreamCourseIds('A', edges);
            expect(upstreamOfA.size).toBe(0);
        });
    });

    describe('Downstream Unlocked Module Traversal', () => {
        it('identifies direct and transitive downstream unlocked courses', () => {
            const downstreamOfA = getDownstreamCourseIds('A', edges);
            expect(downstreamOfA).toContain('B');
            expect(downstreamOfA).toContain('C');
            expect(downstreamOfA).toContain('D');
            expect(downstreamOfA).not.toContain('A');
            expect(downstreamOfA).not.toContain('E');
            expect(downstreamOfA.size).toBe(3);
        });

        it('returns empty set if course unlocks no downstream courses', () => {
            const downstreamOfD = getDownstreamCourseIds('D', edges);
            expect(downstreamOfD.size).toBe(0);
        });
    });

    describe('applyGraphHighlights', () => {
        it('resets all nodes to normal and edges to resting line-strong curves when activeId is null', () => {
            const result = applyGraphHighlights(null, nodes, edges);

            for (const node of result.nodes) {
                expect(node.data.highlightStatus).toBe('normal');
            }

            for (const edge of result.edges) {
                expect(edge.animated).toBe(false);
                expect(edge.style?.opacity).toBe(1);
                expect(edge.style?.stroke).toBe('var(--color-line-strong)');
                expect(edge.type).toBe('default');
            }
        });

        it('marks active, upstream, downstream, and dimmed nodes correctly', () => {
            const result = applyGraphHighlights('C', nodes, edges);

            const nodeMap = new Map(result.nodes.map((n) => [n.id, n.data.highlightStatus]));

            expect(nodeMap.get('C')).toBe('active');
            expect(nodeMap.get('B')).toBe('upstream');
            expect(nodeMap.get('A')).toBe('upstream');
            expect(nodeMap.get('E')).toBe('upstream');
            expect(nodeMap.get('D')).toBe('downstream');
            expect(nodeMap.get('UNCONNECTED')).toBe('dimmed');
        });

        it('highlights prerequisite edges in accent and unlock edges in success, without continuous animation', () => {
            const result = applyGraphHighlights('C', nodes, edges);

            const edgeMap = new Map(result.edges.map((e) => [e.id, e]));

            // Upstream edges: e-A-B, e-B-C, e-E-C
            expect(edgeMap.get('e-A-B')?.animated).toBe(false);
            expect(edgeMap.get('e-A-B')?.style?.stroke).toBe('var(--color-accent)');

            expect(edgeMap.get('e-B-C')?.animated).toBe(false);
            expect(edgeMap.get('e-B-C')?.style?.stroke).toBe('var(--color-accent)');

            expect(edgeMap.get('e-E-C')?.animated).toBe(false);
            expect(edgeMap.get('e-E-C')?.style?.stroke).toBe('var(--color-accent)');

            // Downstream edge: e-C-D
            expect(edgeMap.get('e-C-D')?.animated).toBe(false);
            expect(edgeMap.get('e-C-D')?.style?.stroke).toBe('var(--color-success)');

            for (const edge of result.edges) {
                expect(edge.style?.opacity).toBe(1);
                expect(edge.zIndex).toBe(1);
            }
        });

        it('fades edges outside the active path to 30% and keeps their dash pattern', () => {
            const dashedEdges: Edge[] = [
                ...edges,
                { id: 'e-coreq-D-UNCONNECTED', source: 'D', target: 'UNCONNECTED', style: { strokeDasharray: '5,5' } },
            ];
            const result = applyGraphHighlights('A', nodes, dashedEdges);

            const edgeMap = new Map(result.edges.map((e) => [e.id, e]));

            // E -> C is not on A's prerequisite or unlock path.
            expect(edgeMap.get('e-E-C')?.style?.opacity).toBe(0.3);
            expect(edgeMap.get('e-E-C')?.style?.stroke).toBe('var(--color-line-strong)');
            expect(edgeMap.get('e-E-C')?.zIndex).toBe(0);

            // A unlocks D, and D's co-requisite link stays dashed while highlighted.
            expect(edgeMap.get('e-coreq-D-UNCONNECTED')?.style?.stroke).toBe('var(--color-success)');
            expect(edgeMap.get('e-coreq-D-UNCONNECTED')?.style?.strokeDasharray).toBe('5,5');
        });
    });
});
