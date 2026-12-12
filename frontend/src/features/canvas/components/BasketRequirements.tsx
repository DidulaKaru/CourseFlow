import { Circle, CircleCheck } from 'lucide-react';
import type { BasketProgress } from '@/core/store';

interface BasketRequirementsPanelProps {
    id: string;
    baskets: readonly BasketProgress[];
}

/** One row per credit basket: name, planned of required credits, a meter and a met / still-needed state. */
export function BasketRequirementsPanel({ id, baskets }: BasketRequirementsPanelProps) {
    return (
        <div
            id={id}
            className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface p-3 font-sans text-ink shadow-lg"
            data-testid="basket-requirements"
        >
            <p className="px-1 pb-2 text-sm font-medium text-ink-muted">Credit baskets</p>
            <ul className="space-y-3">
                {baskets.map((basket) => {
                    const fraction = Math.min(1, basket.plannedCredits / basket.requiredCredits);
                    const missing = Math.max(0, basket.requiredCredits - basket.plannedCredits);
                    return (
                        <li key={basket.basketId} className="space-y-1.5 px-1">
                            <div className="flex items-start justify-between gap-3">
                                <span className="min-w-0 text-base font-medium leading-snug">{basket.name}</span>
                                {basket.isSatisfied ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-success">
                                        <CircleCheck className="h-4 w-4" aria-hidden="true" />
                                        Met
                                    </span>
                                ) : (
                                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink-muted">
                                        <Circle className="h-4 w-4" aria-hidden="true" />
                                        {missing} more
                                    </span>
                                )}
                            </div>
                            <div
                                role="progressbar"
                                aria-label={`${basket.name} credits`}
                                aria-valuemin={0}
                                aria-valuemax={basket.requiredCredits}
                                aria-valuenow={Math.min(basket.plannedCredits, basket.requiredCredits)}
                                aria-valuetext={`${basket.plannedCredits} of ${basket.requiredCredits} credits planned`}
                                className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
                            >
                                <div
                                    className={`h-full w-full origin-left rounded-full transition-transform duration-250 ease-out motion-reduce:transition-none ${
                                        basket.isSatisfied ? 'bg-success' : 'bg-accent'
                                    }`}
                                    style={{ transform: `scaleX(${fraction})` }}
                                />
                            </div>
                            <p className="text-sm tabular-nums text-ink-muted">
                                {basket.plannedCredits} of {basket.requiredCredits} credits planned
                            </p>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
