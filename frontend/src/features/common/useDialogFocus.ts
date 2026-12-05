import { useEffect } from 'react';
import type { KeyboardEvent, RefObject } from 'react';

const FOCUSABLE =
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Focus handling for a dialog that stays mounted while it opens and closes: focus moves into the
 * dialog when it opens, Tab and Shift+Tab cycle inside it, and focus returns to whatever opened it
 * (usually a course card) when it closes. Spread `onKeyDown` onto the dialog element.
 */
export function useDialogFocus(
    isOpen: boolean,
    containerRef: RefObject<HTMLElement | null>,
    initialFocusRef?: RefObject<HTMLElement | null>
) {
    useEffect(() => {
        if (!isOpen) return;
        const opener = document.activeElement;
        (initialFocusRef?.current ?? containerRef.current)?.focus();
        return () => {
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        };
    }, [isOpen, containerRef, initialFocusRef]);

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (event.key !== 'Tab') return;
        const focusable = containerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === containerRef.current)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };

    return { onKeyDown };
}
