import { CheckCheck, CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StatusTone, UploadStatus } from '@/features/mis/utils/uploadRules';

const TONE_CLASSES: Record<StatusTone, string> = {
    progress: 'bg-accent-soft text-accent-strong',
    success: 'bg-success-soft text-success',
    danger: 'bg-danger-soft text-danger',
    neutral: 'bg-surface-muted text-ink-muted',
};

const TONE_ICONS: Record<StatusTone, ReactNode> = {
    progress: <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />,
    success: <CircleCheck className="h-4 w-4" aria-hidden="true" />,
    danger: <CircleAlert className="h-4 w-4" aria-hidden="true" />,
    neutral: <CheckCheck className="h-4 w-4" aria-hidden="true" />,
};

/** An upload or job state as color, icon and word. */
export function UploadStatusChip({ status }: { status: UploadStatus }) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${TONE_CLASSES[status.tone]}`}
            data-testid="mis-status"
        >
            {TONE_ICONS[status.tone]}
            {status.label}
        </span>
    );
}
