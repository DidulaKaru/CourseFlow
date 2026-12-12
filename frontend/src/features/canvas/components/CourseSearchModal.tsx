import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, X, ChevronRight, Plus, CalendarCheck } from 'lucide-react';
import { COURSE_TYPE_LABELS, isElective } from '@/core/courseTypes';
import { usePlannerStore } from '@/core/store';
import { useProgramCourses } from '@/features/admin/store/catalogEditsStore';
import { useDialogFocus } from '@/features/common/useDialogFocus';
import type { Course, CourseType } from '@/types/curriculum';

interface CourseSearchModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectCourse?: (course: Course) => void;
}

const TYPE_FILTERS: { label: string; value: 'ALL' | CourseType }[] = [
    { label: 'All courses', value: 'ALL' },
    { label: 'Core', value: 'CORE' },
    { label: 'Technical electives', value: 'TECHNICAL_ELECTIVE' },
    { label: 'General electives', value: 'GENERAL_ELECTIVE' },
    { label: 'Lab', value: 'LAB' },
    { label: 'Capstone', value: 'CAPSTONE' },
];

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function CourseSearchModal({ isOpen, onClose, onSelectCourse }: CourseSearchModalProps) {
    const activeProgramId = usePlannerStore((state) => state.activeProgramId);
    const selectedElectiveIds = usePlannerStore((state) => state.selectedElectiveIds);
    const toggleElective = usePlannerStore((state) => state.toggleElective);
    const openCourseDrawer = usePlannerStore((state) => state.openCourseDrawer);

    const [query, setQuery] = useState('');
    const [selectedType, setSelectedType] = useState<'ALL' | CourseType>('ALL');
    const dialogRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const { onKeyDown } = useDialogFocus(isOpen, dialogRef, inputRef);

    const courses = useProgramCourses(activeProgramId);

    const handleClose = useCallback(() => {
        setQuery('');
        setSelectedType('ALL');
        onClose();
    }, [onClose]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                handleClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, handleClose]);

    const filteredCourses = useMemo(() => {
        const cleanQuery = query.toLowerCase().trim();
        return courses.filter((course) => {
            if (selectedType !== 'ALL' && course.type !== selectedType) {
                return false;
            }
            if (!cleanQuery) return true;
            return (
                course.code.toLowerCase().includes(cleanQuery) ||
                course.title.toLowerCase().includes(cleanQuery) ||
                course.description.toLowerCase().includes(cleanQuery)
            );
        });
    }, [courses, query, selectedType]);

    if (!isOpen) return null;

    const handleSelect = (course: Course) => {
        openCourseDrawer(course);
        onSelectCourse?.(course);
        handleClose();
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4 sm:pt-20"
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    handleClose();
                }
            }}
            data-testid="search-modal-backdrop"
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label="Course search"
                onKeyDown={onKeyDown}
                className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface font-sans text-ink shadow-lg"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center gap-2 border-b border-line p-3">
                    <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-ink-subtle bg-surface pl-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
                        <Search className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && filteredCourses.length > 0) {
                                    e.preventDefault();
                                    handleSelect(filteredCourses[0]);
                                }
                            }}
                            aria-label="Search courses by code or title"
                            placeholder="Search by code or title"
                            className="min-w-0 flex-1 bg-transparent py-2 text-base text-ink placeholder:text-ink-subtle focus:outline-none"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:text-ink ${FOCUS_RING}`}
                                aria-label="Clear search"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        )}
                    </label>

                    <button
                        type="button"
                        onClick={handleClose}
                        className={`inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        aria-label="Close search dialog"
                        data-testid="search-modal-close"
                        title="Close (Esc)"
                    >
                        Close
                    </button>
                </div>

                <div className="flex gap-2 overflow-x-auto border-b border-line px-3 py-2" role="group" aria-label="Filter by course type">
                    {TYPE_FILTERS.map((f) => {
                        const isActive = selectedType === f.value;
                        return (
                            <button
                                key={f.value}
                                type="button"
                                onClick={() => setSelectedType(f.value)}
                                aria-pressed={isActive}
                                className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors ${FOCUS_RING} ${
                                    isActive
                                        ? 'border-accent bg-accent text-white'
                                        : 'border-line bg-surface text-ink hover:bg-surface-muted'
                                }`}
                            >
                                {f.label}
                            </button>
                        );
                    })}
                </div>

                <p className="px-4 pt-3 text-sm tabular-nums text-ink-muted" aria-live="polite">
                    {filteredCourses.length} {filteredCourses.length === 1 ? 'course' : 'courses'}
                </p>

                <div className="flex-1 overflow-y-auto overscroll-contain p-2">
                    {filteredCourses.length === 0 ? (
                        <p className="px-4 py-10 text-center text-base text-ink-muted">
                            No courses match "{query}". Try a course code or a word from the title.
                        </p>
                    ) : (
                        filteredCourses.map((course) => {
                            const isSelected = selectedElectiveIds.includes(course.id);
                            return (
                                <div
                                    key={course.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleSelect(course)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleSelect(course);
                                        }
                                    }}
                                    className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 transition-colors hover:bg-surface-muted ${FOCUS_RING}`}
                                >
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <p className="text-sm font-medium tabular-nums text-ink-muted">
                                            <span className="tracking-wide text-ink">{course.code}</span>
                                            {` · ${course.totalCredits} credits · Semester ${course.recommendedSemester} · ${COURSE_TYPE_LABELS[course.type] ?? course.type}`}
                                        </p>
                                        <p className="line-clamp-2 text-base font-semibold leading-snug text-ink">
                                            {course.title}
                                        </p>
                                        <p className="line-clamp-1 text-sm text-ink-muted">{course.description}</p>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-1">
                                        {isElective(course) && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleElective(course.id);
                                                }}
                                                onKeyDown={(e) => e.stopPropagation()}
                                                aria-pressed={isSelected}
                                                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors ${FOCUS_RING} ${
                                                    isSelected
                                                        ? 'border-accent bg-accent-soft text-accent-strong'
                                                        : 'border-line bg-surface text-ink hover:bg-surface-muted'
                                                }`}
                                                data-testid={`search-toggle-elective-${course.id}`}
                                                title={isSelected ? `Remove ${course.code} from plan` : `Add ${course.code} to plan`}
                                            >
                                                {isSelected ? (
                                                    <>
                                                        <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                                                        <span>Planned</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                                        <span>Add to plan</span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                        <ChevronRight className="h-5 w-5 text-ink-subtle" aria-hidden="true" />
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}
