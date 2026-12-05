// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY, applyTheme, initTheme, resolveTheme, setTheme } from '@/core/theme';

function stubDeviceScheme(prefersDark: boolean) {
    window.matchMedia = ((query: string) => ({ matches: prefersDark && query.includes('dark'), media: query })) as typeof window.matchMedia;
}

describe('resolveTheme', () => {
    it('follows the device when nothing is saved', () => {
        expect(resolveTheme(null, true)).toBe('dark');
        expect(resolveTheme(null, false)).toBe('light');
    });

    it('lets a saved choice win over the device setting', () => {
        expect(resolveTheme('light', true)).toBe('light');
        expect(resolveTheme('dark', false)).toBe('dark');
    });

    it('ignores a saved value it does not recognise', () => {
        expect(resolveTheme('sepia', true)).toBe('dark');
    });
});

describe('theme on the page', () => {
    beforeEach(() => {
        localStorage.clear();
        delete document.documentElement.dataset.theme;
        document.head.innerHTML = '<meta name="theme-color" content="#FAFAF9" />';
    });

    afterEach(() => localStorage.clear());

    it('marks the page and the browser chrome with the theme', () => {
        applyTheme('dark');
        expect(document.documentElement.dataset.theme).toBe('dark');
        expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#0C0A09');

        applyTheme('light');
        expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#FAFAF9');
    });

    it('starts in dark on a dark device and in light otherwise', () => {
        stubDeviceScheme(true);
        initTheme();
        expect(document.documentElement.dataset.theme).toBe('dark');

        stubDeviceScheme(false);
        initTheme();
        expect(document.documentElement.dataset.theme).toBe('light');
    });

    it('remembers the visitor\'s choice over the device setting', () => {
        stubDeviceScheme(true);
        setTheme('light');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

        initTheme();
        expect(document.documentElement.dataset.theme).toBe('light');
    });
});
