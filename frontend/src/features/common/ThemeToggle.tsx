import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/core/theme';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Switches between the light and dark themes. The label says what the button will do. */
export function ThemeToggle({ className = '' }: { className?: string }) {
    const { theme, toggleTheme } = useTheme();
    const isDark = theme === 'dark';
    const Icon = isDark ? Sun : Moon;
    const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    return (
        <button
            type="button"
            onClick={toggleTheme}
            aria-label={label}
            title={label}
            data-testid="theme-toggle"
            className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING} ${className}`}
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
    );
}
