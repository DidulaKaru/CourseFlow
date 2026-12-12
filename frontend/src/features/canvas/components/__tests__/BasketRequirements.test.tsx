// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { isElective } from '@/core/courseTypes';
import { useProgramCatalogStore } from '@/core/programCatalog';
import { usePlannerStore } from '@/core/store';
import { getProgram } from '@/data/mockCourses';
import { TopNav } from '../TopNav';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PROGRAM_IDS = ['computer-eng', 'electrical-eng'] as const;

/** The live program with one basket over its general electives, needing all of them. */
function withGeneralElectiveBasket(programId: string) {
    const program = getProgram(programId);
    const generalElectives = program.courses.filter((course) => course.type === 'GENERAL_ELECTIVE');
    const basket = {
        id: 1,
        name: 'General electives',
        requiredCredits: generalElectives.reduce((sum, course) => sum + course.totalCredits, 0),
        courseIds: generalElectives.map((course) => course.id),
    };
    useProgramCatalogStore.setState({ livePrograms: { [programId]: { ...program, baskets: [basket] } } });
    return { program, basket };
}

const counter = () => document.querySelector<HTMLElement>('[data-testid="graduation-credit-counter"]');
const toggle = () => counter()?.querySelector<HTMLButtonElement>('button') ?? null;
const panel = () => document.querySelector<HTMLElement>('[data-testid="basket-requirements"]');

describe('credit basket requirements in the top bar', () => {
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
    });

    it('shows the plain credit meter when a program has no baskets', () => {
        usePlannerStore.setState({ activeProgramId: 'computer-eng', selectedElectiveIds: [] });
        act(() => root.render(<TopNav />));

        expect(counter()).not.toBeNull();
        expect(toggle()).toBeNull();
    });

    it.each(PROGRAM_IDS)('%s: opens the basket list from the meter and closes it with Escape', (programId) => {
        const { basket } = withGeneralElectiveBasket(programId);
        usePlannerStore.setState({ activeProgramId: programId, selectedElectiveIds: [] });
        act(() => root.render(<TopNav />));

        expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
        act(() => toggle()?.click());

        expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
        expect(toggle()?.getAttribute('aria-controls')).toBe(panel()?.id);
        expect(panel()?.textContent).toContain('General electives');
        expect(panel()?.textContent).toContain(`${basket.requiredCredits} more`);
        expect(panel()?.textContent).toContain(`0 of ${basket.requiredCredits} credits planned`);

        act(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        expect(panel()).toBeNull();
    });

    it.each(PROGRAM_IDS)('%s: names the baskets still short once the credit total is reached', (programId) => {
        const { program, basket } = withGeneralElectiveBasket(programId);
        const technicalIds = program.courses.filter((course) => course.type === 'TECHNICAL_ELECTIVE').map((c) => c.id);
        usePlannerStore.setState({ activeProgramId: programId, selectedElectiveIds: technicalIds });
        act(() => root.render(<TopNav />));

        expect(counter()?.textContent).toContain('1 basket to go');
        expect(counter()?.textContent).not.toContain('Fully planned');

        act(() => usePlannerStore.setState({ selectedElectiveIds: program.courses.filter(isElective).map((c) => c.id) }));
        expect(counter()?.textContent).toContain('Fully planned');
        act(() => toggle()?.click());
        expect(panel()?.textContent).toContain('Met');
        expect(panel()?.textContent).toContain(`${basket.requiredCredits} of ${basket.requiredCredits} credits planned`);
    });
});
