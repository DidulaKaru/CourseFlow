import { CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ConfidenceBand } from '@/features/mis/utils/reviewForm';

const BADGES: Record<ConfidenceBand, { label: string; className: string; icon: ReactNode }> = {
    high: {
        label: 'High confidence',
        className: 'bg-success-soft text-success',
        icon: <CircleCheck className="h-4 w-4 shrink-0" aria-hidden="true" />,
    },
    check: {
        label: 'Check this',
        className: 'bg-warning-soft text-warning',
        icon: <CircleHelp className="h-4 w-4 shrink-0" aria-hidden="true" />,
    },
    low: {
        label: 'Low confidence — please verify',
        className: 'bg-warning-soft text-warning',
        icon: <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />,
    },
};

/** How sure the extractor was about one field, as color, icon and words. */
export function ConfidenceBadge({ band, id }: { band: ConfidenceBand; id?: string }) {
    const badge = BADGES[band];
    return (
        <span
            id={id}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ${badge.className}`}
            data-testid="confidence-badge"
        >
            {badge.icon}
            {badge.label}
        </span>
    );
}
