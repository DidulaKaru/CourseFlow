// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { applyTheme } from '@/core/theme';
import { ThemeToggle } from '@/features/common/ThemeToggle';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const button = () => document.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;

describe('ThemeToggle', () => {
    let root: Root;

    beforeEach(() => {
        localStorage.clear();
        applyTheme('light');
        const container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        act(() => root.render(<ThemeToggle />));
    });

    afterEach(() => {
        act(() => root.unmount());
        document.body.innerHTML = '';
    });

    it('says what it will do, and switches the page theme both ways', () => {
        expect(button().getAttribute('aria-label')).toBe('Switch to dark mode');

        act(() => button().click());
        expect(document.documentElement.dataset.theme).toBe('dark');
        expect(button().getAttribute('aria-label')).toBe('Switch to light mode');
        expect(localStorage.getItem('courseflow-theme')).toBe('dark');

        act(() => button().click());
        expect(document.documentElement.dataset.theme).toBe('light');
        expect(button().getAttribute('aria-label')).toBe('Switch to dark mode');
    });

    it('is a touch-sized target', () => {
        expect(button().className).toContain('min-h-11');
        expect(button().className).toContain('min-w-11');
    });
});
