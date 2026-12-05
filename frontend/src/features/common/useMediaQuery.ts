import { useCallback, useSyncExternalStore } from 'react';

function matches(query: string): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** Live result of a CSS media query; false where matchMedia is unavailable (jsdom, SSR). */
export function useMediaQuery(query: string): boolean {
    const subscribe = useCallback(
        (onChange: () => void) => {
            if (typeof window.matchMedia !== 'function') return () => {};
            const mediaQueryList = window.matchMedia(query);
            mediaQueryList.addEventListener('change', onChange);
            return () => mediaQueryList.removeEventListener('change', onChange);
        },
        [query]
    );
    return useSyncExternalStore(subscribe, () => matches(query), () => false);
}
