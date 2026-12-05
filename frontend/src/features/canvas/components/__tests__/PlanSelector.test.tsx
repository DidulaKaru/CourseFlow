// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { PlanSelector } from '../PlanSelector';
import { usePlannerStore } from '@/core/store';

describe('PlanSelector Component', () => {
    beforeEach(() => {
        localStorage.clear();
        usePlannerStore.getState().resetPlanner();
        usePlannerStore.getState().setActiveProgram('computer-eng');
    });

    it('renders the active study plan name', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<PlanSelector />);
        });

        expect(container.textContent).toContain('Default Plan');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('opens dropdown menu when clicked', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<PlanSelector />);
        });

        const toggleBtn = container.querySelector('button');
        expect(toggleBtn).not.toBeNull();

        act(() => {
            toggleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(container.textContent).toContain('Your plans');
        expect(container.textContent).toContain('Create a new plan');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('allows creating a new plan from dropdown', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<PlanSelector />);
        });

        // Open dropdown
        const toggleBtn = container.querySelector('button');
        act(() => {
            toggleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // Click create new plan button
        const createBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Create a new plan')
        );
        expect(createBtn).not.toBeUndefined();

        act(() => {
            createBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // Store should now have 2 plans
        const state = usePlannerStore.getState();
        const cePlans = state.plans['computer-eng'];
        expect(cePlans.length).toBe(2);

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('applies responsive width classes to prevent premature truncation of plan names', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<PlanSelector />);
        });

        const toggleBtn = container.querySelector('[data-testid="plan-selector-button"]') as HTMLButtonElement;
        expect(toggleBtn).not.toBeNull();
        expect(toggleBtn.className).toContain('w-auto');
        expect(toggleBtn.className).toContain('min-w-[90px]');
        expect(toggleBtn.className).toContain('sm:min-w-[130px]');
        expect(toggleBtn.className).toContain('max-w-[200px]');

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
            root.render(<PlanSelector />);
        });

        const toggleBtn = container.querySelector('[data-testid="plan-selector-button"]') as HTMLButtonElement;
        act(() => {
            toggleBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(container.textContent).toContain('Create a new plan');

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });

        expect(container.textContent).not.toContain('Create a new plan');

        act(() => {
            root.unmount();
        });
        container.remove();
    });
});
