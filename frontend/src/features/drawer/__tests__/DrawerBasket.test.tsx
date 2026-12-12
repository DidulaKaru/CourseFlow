// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { useProgramCatalogStore } from '@/core/programCatalog';
import { usePlannerStore } from '@/core/store';
import { getProgram } from '@/data/mockCourses';
import { ModuleDetailsDrawer } from '../ModuleDetailsDrawer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const basketLine = () => document.querySelector('[data-testid="drawer-basket"]');

describe('course drawer basket line', () => {
    let root: Root;

    beforeEach(() => {
        document.body.innerHTML = '';
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        useProgramCatalogStore.setState({ livePrograms: {} });
        usePlannerStore.setState({ inspectedCourse: null, isDrawerOpen: false });
    });

    it.each(['computer-eng', 'electrical-eng'])('%s: says which basket a course counts toward', (programId) => {
        const program = getProgram(programId);
        const [inBasket] = program.courses.filter((course) => course.type === 'GENERAL_ELECTIVE');
        const outside = program.courses.find((course) => course.type === 'CORE');
        expect(outside).toBeDefined();
        if (!outside) return;
        const basket = { id: 1, name: 'Humanities and management', requiredCredits: 3, courseIds: [inBasket.id] };
        useProgramCatalogStore.setState({ livePrograms: { [programId]: { ...program, baskets: [basket] } } });
        usePlannerStore.setState({ activeProgramId: programId });

        act(() => {
            usePlannerStore.getState().openCourseDrawer(inBasket);
            root.render(<ModuleDetailsDrawer />);
        });
        expect(basketLine()?.textContent).toBe('Counts toward Humanities and management');
        expect(document.querySelector('[data-testid="drawer-mandatory-badge"]')?.textContent).toBe('General elective');

        act(() => usePlannerStore.getState().openCourseDrawer(outside));
        expect(basketLine()).toBeNull();
    });
});
