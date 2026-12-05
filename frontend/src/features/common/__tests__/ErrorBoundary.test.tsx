// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import { ErrorBoundary } from '../ErrorBoundary';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shouldThrow = true;

function FlakyPlanner() {
    if (shouldThrow) throw new Error('Plan failed to load');
    return <p data-testid="planner-content">Your semesters</p>;
}

describe('ErrorBoundary fallback', () => {
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        shouldThrow = true;
        vi.spyOn(console, 'error').mockImplementation(() => {});
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        vi.restoreAllMocks();
    });

    it('reassures the student that saved plans are safe and offers a retry', () => {
        act(() => root.render(<ErrorBoundary><FlakyPlanner /></ErrorBoundary>));

        const fallback = container.querySelector('[data-testid="error-boundary-fallback"]');
        expect(fallback?.getAttribute('role')).toBe('alert');
        expect(fallback?.textContent).toContain('Something went wrong loading your plan');
        expect(fallback?.textContent).toContain('Your saved plans are safe. Try again.');
        expect(fallback?.className).toContain('bg-canvas');
    });

    it('uses a custom title when given one', () => {
        act(() =>
            root.render(
                <ErrorBoundary fallbackTitle="Something went wrong showing your courses">
                    <FlakyPlanner />
                </ErrorBoundary>
            )
        );

        expect(container.querySelector('h1')?.textContent).toBe('Something went wrong showing your courses');
    });

    it('renders the children again when the student taps Try again', () => {
        act(() => root.render(<ErrorBoundary><FlakyPlanner /></ErrorBoundary>));
        const retry = Array.from(container.querySelectorAll('button')).find((button) =>
            button.textContent?.includes('Try again')
        );
        expect(retry).toBeDefined();

        shouldThrow = false;
        act(() => retry?.click());

        expect(container.querySelector('[data-testid="planner-content"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="error-boundary-fallback"]')).toBeNull();
    });
});
