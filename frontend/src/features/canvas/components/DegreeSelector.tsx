import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { usePlannerStore } from '@/core/store';
import { AVAILABLE_PROGRAMS } from '@/data/mockCourses';
import type { DegreeProgram } from '@/types/curriculum';

export interface DegreeSelectorProps {
    className?: string;
    programs?: DegreeProgram[];
    onChange?: (programId: string) => void;
}

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** The program name in the app bar, doubling as the degree switcher. */
export function DegreeSelector({
    className = '',
    programs = AVAILABLE_PROGRAMS,
    onChange,
}: DegreeSelectorProps) {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const setActiveProgram = usePlannerStore((state) => state.setActiveProgram);
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const activeProgram = programs.find((p) => p.id === activeProgramId) || programs[0];

    // Sync root dataset attribute on program change
    useEffect(() => {
        if (typeof document !== 'undefined') {
            document.documentElement.dataset.department =
                activeProgramId === 'electrical-eng' ? 'ee' : 'ce';
        }
    }, [activeProgramId]);

    // Close on click outside or Escape key
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const handleSelect = (nextId: string) => {
        setActiveProgram(nextId);
        if (typeof document !== 'undefined') {
            document.documentElement.dataset.department =
                nextId === 'electrical-eng' ? 'ee' : 'ce';
        }
        onChange?.(nextId);
        setIsOpen(false);
    };

    const handleNativeChange = (e: ChangeEvent<HTMLSelectElement>) => {
        handleSelect(e.target.value);
    };

    return (
        <div
            ref={dropdownRef}
            className={`relative flex min-w-0 items-center ${className}`}
            data-testid="degree-selector"
        >
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`-ml-2 inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-xl px-2 text-left hover:bg-surface-muted ${FOCUS_RING}`}
                title={`${activeProgram.name}: switch degree`}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-label={`Degree: ${activeProgram.name}. Switch degree`}
                data-testid="degree-selector-button"
            >
                <span
                    className="min-w-0 truncate font-display text-lg font-bold leading-tight text-ink"
                    data-testid="degree-selector-label"
                >
                    {activeProgram.name}
                </span>
                <ChevronDown
                    className={`h-5 w-5 shrink-0 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                />
            </button>

            {/* Hidden native select for form accessibility and test harness compatibility */}
            <select
                aria-label="Select Degree Program"
                value={activeProgramId}
                onChange={handleNativeChange}
                className="sr-only pointer-events-none"
                tabIndex={-1}
                aria-hidden="true"
            >
                {programs.map((program) => (
                    <option key={program.id} value={program.id}>
                        {program.name}
                    </option>
                ))}
            </select>

            {isOpen && (
                <div
                    role="menu"
                    aria-label="Choose your degree"
                    className="absolute left-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface p-2 font-sans shadow-lg"
                    data-testid="degree-selector-menu"
                >
                    <p className="px-3 pt-1 pb-2 text-sm font-medium text-ink-muted">Choose your degree</p>
                    {programs.map((prog) => {
                        const isSelected = activeProgramId === prog.id;
                        return (
                            <button
                                key={prog.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isSelected}
                                onClick={() => handleSelect(prog.id)}
                                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-base ${FOCUS_RING} ${
                                    isSelected
                                        ? 'bg-accent-soft font-semibold text-accent-strong'
                                        : 'text-ink hover:bg-surface-muted'
                                }`}
                            >
                                <span>{prog.name}</span>
                                {isSelected && <Check className="h-5 w-5 shrink-0" aria-hidden="true" />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
