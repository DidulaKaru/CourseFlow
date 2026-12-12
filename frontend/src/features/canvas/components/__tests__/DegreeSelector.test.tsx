// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { usePlannerStore } from '@/core/store';
import type { DegreeProgram } from '@/types/curriculum';
import { DegreeSelector } from '../DegreeSelector';

// Configure act environment for React 19 testing in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('DegreeSelector Component (CF-115)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        usePlannerStore.setState({
            activeProgramId: 'computer-eng',
            selectedElectiveIds: ['CS4001'],
            inspectedCourse: null,
            isDrawerOpen: false,
        });
    });

    it('renders degree dropdown with available engineering degree options', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<DegreeSelector />);
        });

        const select = container.querySelector('select') as HTMLSelectElement;
        expect(select).not.toBeNull();
        expect(select.getAttribute('aria-label')).toBe('Select Degree Program');

        const options = Array.from(select.querySelectorAll('option')).map((o) => ({
            value: o.value,
            text: o.textContent?.trim(),
        }));

        expect(options).toEqual([
            {
                value: 'computer-eng',
                text: 'Computer Engineering',
            },
            {
                value: 'electrical-eng',
                text: 'Electrical and Information Engineering',
            },
        ]);

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('changes active program in store and invokes onChange callback', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        let selectedId = '';

        act(() => {
            root.render(
                <DegreeSelector
                    onChange={(id) => {
                        selectedId = id;
                    }}
                />
            );
        });

        const select = container.querySelector('select') as HTMLSelectElement;

        // Change select value to electrical and information engineering
        act(() => {
            select.value = 'electrical-eng';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });

        // Verification
        expect(selectedId).toBe('electrical-eng');
        const state = usePlannerStore.getState();
        expect(state.activeProgramId).toBe('electrical-eng');
        expect(state.selectedElectiveIds).toEqual([]);

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('supports custom degree programs list via props', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        const customPrograms: DegreeProgram[] = [
            {
                id: 'mechanical-eng',
                name: 'Mechanical Engineering',
                department: 'Department of Mechanical Engineering',
                totalCreditsRequired: 150,
                minCreditsPerSemester: 18,
                maxCreditsPerSemester: 24,
                semestersCount: 8,
                baskets: [],
                courses: [],
            },
        ];

        act(() => {
            root.render(<DegreeSelector programs={customPrograms} />);
        });

        const select = container.querySelector('select') as HTMLSelectElement;
        expect(select).not.toBeNull();

        const options = Array.from(select.querySelectorAll('option'));
        expect(options).toHaveLength(1);
        expect(options[0].value).toBe('mechanical-eng');
        expect(options[0].textContent?.trim()).toBe('Mechanical Engineering');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('ellipsizes a long program name in the app bar and keeps the degree menu inside a 320px screen', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<DegreeSelector />);
        });

        // The program name ends in an ellipsis instead of wrapping the app bar
        const label = container.querySelector('[data-testid="degree-selector-label"]') as HTMLSpanElement;
        expect(label).not.toBeNull();
        expect(label.className).toContain('min-w-0');

        // Open custom dropdown
        const triggerBtn = container.querySelector('[data-testid="degree-selector-button"]') as HTMLButtonElement;
        act(() => {
            triggerBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // The menu fits full program names but is never wider than the viewport
        const dropdownMenu = container.querySelector('[data-testid="degree-selector-menu"]') as HTMLDivElement;
        expect(dropdownMenu).not.toBeNull();
        expect(dropdownMenu.className).toContain('w-80');
        expect(dropdownMenu.className).toContain('max-w-[calc(100vw-1.5rem)]');
        expect(dropdownMenu.querySelector('[aria-checked="true"]')?.textContent).toBe('Computer Engineering');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('closes dropdown when Escape key is pressed', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<DegreeSelector />);
        });

        const triggerBtn = container.querySelector('[data-testid="degree-selector-button"]') as HTMLButtonElement;
        act(() => {
            triggerBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(container.querySelector('[data-testid="degree-selector-menu"]')).not.toBeNull();

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });

        expect(container.querySelector('[data-testid="degree-selector-menu"]')).toBeNull();

        act(() => {
            root.unmount();
        });
        container.remove();
    });
});
