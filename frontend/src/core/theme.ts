import { useCallback, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'courseflow-theme';

/** Browser chrome colors, kept equal to --color-canvas in index.css for each theme. */
const THEME_COLORS: Record<Theme, string> = { light: '#FAFAF9', dark: '#0C0A09' };

/** A saved choice wins; otherwise the device setting decides. */
export function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
    if (stored === 'light' || stored === 'dark') return stored;
    return prefersDark ? 'dark' : 'light';
}

function readInitialTheme(): Theme {
    let stored: string | null = null;
    try {
        stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
        // Storage can be blocked (private mode); the device setting still applies.
    }
    const prefersDark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return resolveTheme(stored, prefersDark);
}

export function applyTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
    listeners.add(onChange);
    return () => {
        listeners.delete(onChange);
    };
}

function currentTheme(): Theme {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(theme: Theme): void {
    applyTheme(theme);
    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        // The choice still applies for this visit.
    }
    listeners.forEach((listener) => listener());
}

/** Applies the saved or device theme once, as the app starts (index.html does it earlier, before first paint). */
export function initTheme(): void {
    applyTheme(readInitialTheme());
}

export function useTheme(): { theme: Theme; toggleTheme: () => void } {
    const theme = useSyncExternalStore(subscribe, currentTheme, () => 'light' as const);
    const toggleTheme = useCallback(() => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'), []);
    return { theme, toggleTheme };
}
