import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Copy, Pencil, Plus, Trash2, Check } from 'lucide-react';
import { usePlannerStore } from '@/core/store';
import type { StudyPlan } from '@/core/store';

// A stable fallback: a fresh `[]` per read would make the store selector loop forever.
const NO_PLANS: StudyPlan[] = [];

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const ICON_BUTTON_BASE = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`;
const ICON_BUTTON = `${ICON_BUTTON_BASE} hover:text-ink`;

export function PlanSelector() {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const plans = usePlannerStore((state) => state.plans[activeProgramId] ?? NO_PLANS);
    const activePlanId = usePlannerStore((state) => state.activePlanId);
    const setActivePlan = usePlannerStore((state) => state.setActivePlan);
    const createPlan = usePlannerStore((state) => state.createPlan);
    const duplicatePlan = usePlannerStore((state) => state.duplicatePlan);
    const renamePlan = usePlannerStore((state) => state.renamePlan);
    const deletePlan = usePlannerStore((state) => state.deletePlan);

    const [isOpen, setIsOpen] = useState(false);
    const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const dropdownRef = useRef<HTMLDivElement>(null);

    const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];

    // Close on click outside or Escape key
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsOpen(false);
                setEditingPlanId(null);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsOpen(false);
                setEditingPlanId(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const handleCreateNew = () => {
        createPlan(`Plan ${plans.length + 1}`);
        setIsOpen(false);
    };

    const handleDelete = (planId: string) => {
        if (plans.length <= 1) return;
        deletePlan(planId);
    };

    const handleStartRename = (planId: string, currentName: string) => {
        setEditingPlanId(planId);
        setEditName(currentName);
    };

    const handleSaveRename = (planId: string, e: React.FormEvent) => {
        e.preventDefault();
        if (editName.trim()) {
            renamePlan(planId, editName.trim());
        }
        setEditingPlanId(null);
    };

    const activePlanName = activePlan ? activePlan.name : 'Study plan';

    return (
        <div className="relative inline-flex min-w-0 items-center" ref={dropdownRef} data-testid="plan-selector">
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`inline-flex min-h-11 w-auto min-w-[90px] max-w-[200px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-left text-sm font-medium text-ink hover:bg-surface-muted sm:min-w-[130px] ${FOCUS_RING}`}
                title="Switch or manage your study plans"
                aria-haspopup="true"
                aria-expanded={isOpen}
                aria-label={`Study plan: ${activePlanName}. Switch or manage plans`}
                data-testid="plan-selector-button"
            >
                <span className="min-w-0 flex-1 truncate">{activePlanName}</span>
                <ChevronDown
                    className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                />
            </button>

            {isOpen && (
                <div
                    className="absolute left-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface p-2 font-sans text-ink shadow-lg"
                    data-testid="plan-selector-menu"
                >
                    <div className="flex items-baseline justify-between px-2 pt-1 pb-2 text-sm">
                        <span className="font-medium text-ink-muted">Your plans</span>
                        <span className="tabular-nums text-ink-subtle">
                            {plans.length} {plans.length === 1 ? 'plan' : 'plans'}
                        </span>
                    </div>

                    <ul className="max-h-72 space-y-1 overflow-y-auto">
                        {plans.map((plan) => {
                            const isCurrent = plan.id === activePlanId;
                            const isEditing = editingPlanId === plan.id;
                            const electiveCount = plan.selectedElectiveIds.length;

                            return (
                                <li
                                    key={plan.id}
                                    className={`flex items-center gap-1 rounded-xl ${isCurrent ? 'bg-accent-soft/60' : ''}`}
                                >
                                    {isEditing ? (
                                        <form
                                            onSubmit={(e) => handleSaveRename(plan.id, e)}
                                            className="flex flex-1 items-center gap-1 p-1"
                                        >
                                            <input
                                                type="text"
                                                value={editName}
                                                onChange={(e) => setEditName(e.target.value)}
                                                autoFocus
                                                aria-label="Plan name"
                                                className="min-h-11 w-full min-w-0 rounded-xl border border-ink-subtle bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                            />
                                            <button type="submit" className={ICON_BUTTON} aria-label="Save plan name">
                                                <Check className="h-5 w-5 text-success" aria-hidden="true" />
                                            </button>
                                        </form>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActivePlan(plan.id);
                                                    setIsOpen(false);
                                                }}
                                                aria-current={isCurrent ? 'true' : undefined}
                                                className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1 text-left ${FOCUS_RING}`}
                                            >
                                                {isCurrent ? (
                                                    <Check className="h-4 w-4 shrink-0 text-accent-strong" aria-hidden="true" />
                                                ) : (
                                                    <span className="w-4 shrink-0" aria-hidden="true" />
                                                )}
                                                <span className="min-w-0">
                                                    <span
                                                        className={`block truncate text-base ${isCurrent ? 'font-semibold text-accent-strong' : 'font-medium text-ink'}`}
                                                    >
                                                        {plan.name}
                                                    </span>
                                                    <span className="block text-sm tabular-nums text-ink-muted">
                                                        {electiveCount} {electiveCount === 1 ? 'elective' : 'electives'}
                                                    </span>
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => handleStartRename(plan.id, plan.name)}
                                                className={ICON_BUTTON}
                                                title="Rename plan"
                                                aria-label={`Rename ${plan.name}`}
                                            >
                                                <Pencil className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => duplicatePlan(plan.id)}
                                                className={ICON_BUTTON}
                                                title="Duplicate plan"
                                                aria-label={`Duplicate ${plan.name}`}
                                            >
                                                <Copy className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                            {plans.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(plan.id)}
                                                    className={`${ICON_BUTTON_BASE} hover:text-danger`}
                                                    title="Delete plan"
                                                    aria-label={`Delete ${plan.name}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </button>
                                            )}
                                        </>
                                    )}
                                </li>
                            );
                        })}
                    </ul>

                    <div className="mt-2 border-t border-line pt-2">
                        <button
                            type="button"
                            onClick={handleCreateNew}
                            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        >
                            <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
                            <span>Create a new plan</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
