// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { usePlannerStore } from '@/core/store';
import { getProgram, getProgramCourses } from '@/data/mockCourses';
import { CurriculumCanvas } from '@/features/canvas/CurriculumCanvas';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

const dimmedNodes = () => document.querySelectorAll('[role="article"].opacity-30');
const courseNodes = () => document.querySelectorAll<HTMLElement>('.react-flow__node-courseNode');

describe.each(['computer-eng', 'electrical-eng'])('CurriculumCanvas hover (%s)', (programId) => {
    let root: Root;

    beforeAll(() => {
        globalThis.ResizeObserver ??= NoopResizeObserver as unknown as typeof ResizeObserver;
    });

    afterEach(() => {
        act(() => root.unmount());
        document.body.innerHTML = '';
    });

    function renderCanvas() {
        usePlannerStore.setState({ activeProgramId: programId, inspectedCourse: null, isDrawerOpen: false });
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        act(() =>
            root.render(<CurriculumCanvas courses={getProgramCourses(programId)} programName={getProgram(programId).name} />)
        );
    }

    // Regression: hovering highlighted the hovered course's path and faded every other node to 30%, so moving the
    // pointer across the graph made the whole canvas flash. Highlighting follows selection only (design-philosophy §6).
    it('does not dim the graph when the pointer moves over a course', () => {
        renderCanvas();
        const nodes = courseNodes();
        expect(nodes.length).toBeGreaterThan(1);

        act(() => {
            nodes[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            nodes[0].dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
        });
        expect(dimmedNodes()).toHaveLength(0);
    });

    it('still dims unrelated courses when a course is selected', () => {
        renderCanvas();
        act(() => courseNodes()[0].click());
        expect(dimmedNodes().length).toBeGreaterThan(0);
    });

    // Regression: nodes were draggable, so a touch scroll that started on a course moved it across the map.
    it('keeps every course and semester header fixed so a drag pans the map instead', () => {
        renderCanvas();
        const allNodes = document.querySelectorAll('.react-flow__node');
        expect(allNodes.length).toBeGreaterThan(1);
        expect(document.querySelectorAll('.react-flow__node.draggable')).toHaveLength(0);
    });

    it('has no fit-width or semester jump buttons over the map', () => {
        renderCanvas();
        const labels = [...document.querySelectorAll('button')].map((b) => b.textContent?.trim());
        expect(labels).not.toContain('Fit width');
        expect(document.querySelector('[aria-label^="Jump to Semester"]')).toBeNull();
    });

    // Regression: the legend was hidden below the md breakpoint and the bar floated over the graph, covering the
    // Semester 1 title once the map was scrolled to the top.
    it('lists the legend at every width and keeps it out of the map area', () => {
        renderCanvas();
        const legend = document.querySelector('[aria-label="Graph legend"]') as HTMLElement;
        expect(legend).not.toBeNull();
        expect(legend.className).not.toMatch(/\bhidden\b/);
        expect(legend.textContent).toContain('Prerequisite');

        const bar = legend.parentElement as HTMLElement;
        expect(bar.className).not.toMatch(/\babsolute\b/);
        expect(bar.parentElement?.querySelector('.react-flow')).not.toBeNull();
        expect(bar.contains(document.querySelector('.react-flow'))).toBe(false);
    });

    // Regression: the 200x150 minimap left empty bands on both sides of a tall, narrow curriculum and wasted space.
    // It is now small, thin and tall; viewport.test.ts keeps the bottom padding large enough to clear it.
    it('draws a small thin, tall minimap', () => {
        renderCanvas();
        const minimap = document.querySelector('[data-testid="rf__minimap"]') as HTMLElement;
        const width = Number.parseInt(minimap.style.width, 10);
        const height = Number.parseInt(minimap.style.height, 10);
        expect(width).toBeLessThan(height / 2);
        expect(height).toBeLessThanOrEqual(220);
    });
});
