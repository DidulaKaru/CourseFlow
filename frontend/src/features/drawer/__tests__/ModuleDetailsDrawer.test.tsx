// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { usePlannerStore } from '@/core/store';
import { getProgramCourses } from '@/data/mockCourses';
import type { Course } from '@/types/curriculum';
import { ModuleDetailsDrawer } from '../ModuleDetailsDrawer';

// Configure act environment for React 19 testing in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ModuleDetailsDrawer Component (CF-113)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        usePlannerStore.getState().resetPlanner();
    });

    const mockCourse: Course = {
        id: 'CO544',
        code: 'CO544',
        title: 'Machine Learning',
        description: 'Supervised, unsupervised, and deep learning architectures.',
        totalCredits: 3,
        durationSemesters: 1,
        recommendedSemester: 7,
        creditDistribution: [{ semesterIndex: 7, creditsAllocated: 3 }],
        type: 'TECHNICAL_ELECTIVE',
        prerequisiteRule: {
            type: 'COURSE',
            courseId: 'CO2001',
        },
        corequisites: ['CO544L'],
        offeredSemesters: ['FALL'],
    };

    const mockCoreCourse: Course = {
        id: 'EE6302',
        code: 'EE6302',
        title: 'Control Systems Design',
        description: 'Root locus design, Bode and Nyquist stability criteria.',
        totalCredits: 3,
        durationSemesters: 1,
        recommendedSemester: 6,
        creditDistribution: [{ semesterIndex: 6, creditsAllocated: 3 }],
        type: 'CORE',
        prerequisiteRule: null,
        corequisites: [],
        offeredSemesters: [],
    };

    const mockCapstone: Course = {
        id: 'CE4001',
        code: 'CE4001',
        title: 'Comprehensive Design Project',
        description: 'Year-long capstone engineering research.',
        totalCredits: 6,
        durationSemesters: 2,
        recommendedSemester: 7,
        creditDistribution: [
            { semesterIndex: 7, creditsAllocated: 3 },
            { semesterIndex: 8, creditsAllocated: 3 },
        ],
        type: 'CAPSTONE',
        prerequisiteRule: null,
        corequisites: [],
        offeredSemesters: ['FALL'],
    };

    it('renders nothing when inspectedCourse is null', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<ModuleDetailsDrawer />);
        });

        expect(container.innerHTML).toBe('');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('renders course code, title, credits, and syllabus description when opened', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        expect(container.textContent).toContain('CO544');
        expect(container.textContent).toContain('Machine Learning');
        expect(container.textContent).toContain('3 Credits');
        expect(container.textContent).toContain('Supervised, unsupervised, and deep learning architectures.');
        expect(container.textContent).toContain('Technical elective');
        expect(container.querySelector('[data-testid="drawer-mandatory-badge"]')?.textContent).toBe('Technical elective');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('renders prerequisite AST rule and dependency component chips with status', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        // Formatted rule expression
        expect(container.textContent).toContain('CO2001');
        // Unmet initially because CO2001 is missing from the plan
        expect(container.textContent).toContain('Not planned');
        expect(container.textContent).toContain("You'll need CO2001 first.");

        // Now plan CO2001 as an elective
        act(() => {
            usePlannerStore.getState().toggleElective('CO2001');
            root.render(<ModuleDetailsDrawer />);
        });

        expect(container.textContent).toContain('Everything it needs is in your plan.');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('renders co-requisite chips and multi-semester credit distribution timeline', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCapstone);
            root.render(<ModuleDetailsDrawer />);
        });

        expect(container.textContent).toContain('Runs across 2 semesters');
        expect(container.textContent).toContain('Semester 7');
        expect(container.textContent).toContain('Semester 8');
        expect(container.textContent).toContain('3 Credits');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('allows toggling elective study plan selection', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        const electiveBtn = container.querySelector('[data-testid="drawer-elective-toggle"]') as HTMLButtonElement;
        expect(electiveBtn).toBeDefined();

        // Add elective to plan
        act(() => {
            electiveBtn.click();
        });
        expect(usePlannerStore.getState().isElectiveSelected('CO544')).toBe(true);

        // Remove elective from plan
        act(() => {
            root.render(<ModuleDetailsDrawer />);
        });
        const updatedBtn = container.querySelector('[data-testid="drawer-elective-toggle"]') as HTMLButtonElement;
        expect(updatedBtn.textContent).toContain('Remove from plan');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('renders mandatory core curriculum badge for core course', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCoreCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        const mandatoryBadge = container.querySelector('[data-testid="drawer-mandatory-badge"]');
        expect(mandatoryBadge).not.toBeNull();
        expect(mandatoryBadge?.textContent).toContain('Core course');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('closes drawer on backdrop click and on close button click', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        // Backdrop click test
        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(true);

        const backdrop = container.querySelector('[data-testid="drawer-backdrop"]') as HTMLDivElement;
        act(() => {
            backdrop.click();
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

        // Close button click test
        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(true);

        const closeBtn = container.querySelector('[data-testid="drawer-close-button"]') as HTMLButtonElement;
        act(() => {
            closeBtn.click();
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('closes drawer when Escape key is pressed', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.getState().openCourseDrawer(mockCourse);
            root.render(<ModuleDetailsDrawer />);
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(true);

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        });

        expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('applies accessibility attributes and visibility classes to prevent off-screen focus leak when closed with inspected course', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            usePlannerStore.setState({ inspectedCourse: mockCourse, isDrawerOpen: true });
            root.render(<ModuleDetailsDrawer />);
        });

        const openDrawer = container.querySelector('[data-testid="module-details-drawer"]') as HTMLElement;
        expect(openDrawer).not.toBeNull();
        expect(openDrawer.getAttribute('aria-hidden')).toBe('false');
        // Bottom sheet on phones, right-side panel from md up
        expect(openDrawer.className).toContain('translate-y-0');
        expect(openDrawer.className).toContain('md:translate-x-0');
        expect(openDrawer.className).toContain('pointer-events-auto');
        expect(openDrawer.className).not.toContain('invisible');

        // Transition to closed state while retaining inspectedCourse (e.g. during slide-out animation)
        act(() => {
            usePlannerStore.setState({ inspectedCourse: mockCourse, isDrawerOpen: false });
            root.render(<ModuleDetailsDrawer />);
        });

        const closedDrawer = container.querySelector('[data-testid="module-details-drawer"]') as HTMLElement;
        expect(closedDrawer).not.toBeNull();
        expect(closedDrawer.getAttribute('aria-hidden')).toBe('true');
        expect(closedDrawer.className).toContain('translate-y-full');
        expect(closedDrawer.className).toContain('md:translate-x-full');
        expect(closedDrawer.className).toContain('pointer-events-none');
        expect(closedDrawer.className).toContain('invisible');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    describe('bottom sheet behaviour (phone first)', () => {
        const eeCourses = getProgramCourses('electrical-eng');
        const eeCourse = (code: string): Course => {
            const course = eeCourses.find((candidate) => candidate.code === code);
            if (!course) throw new Error(`${code} missing from the EE catalog`);
            return course;
        };

        function pointer(type: string, clientY: number): Event {
            const init = { bubbles: true, clientY, pointerId: 1, pointerType: 'touch' };
            return typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init);
        }

        function renderOpen(course: Course) {
            const container = document.createElement('div');
            document.body.appendChild(container);
            const root = createRoot(container);
            act(() => {
                usePlannerStore.getState().openCourseDrawer(course);
                root.render(<ModuleDetailsDrawer />);
            });
            const cleanup = () => {
                act(() => root.unmount());
                container.remove();
            };
            return { container, cleanup };
        }

        function swipe(container: HTMLElement, distance: number) {
            const dragArea = container.querySelector('[data-testid="drawer-drag-area"]') as HTMLElement;
            act(() => {
                dragArea.dispatchEvent(pointer('pointerdown', 100));
                dragArea.dispatchEvent(pointer('pointermove', 100 + distance));
                dragArea.dispatchEvent(pointer('pointerup', 100 + distance));
            });
        }

        it('closes on a swipe down and stays open on a short drag', () => {
            const { container, cleanup } = renderOpen(mockCourse);

            swipe(container, 30);
            expect(usePlannerStore.getState().isDrawerOpen).toBe(true);
            const sheet = container.querySelector('[data-testid="module-details-drawer"]') as HTMLElement;
            expect(sheet.style.transform).toBe('');

            swipe(container, 120);
            expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

            cleanup();
        });

        it('slides in about 250ms, respects reduced motion and pads the footer for the home indicator', () => {
            const { container, cleanup } = renderOpen(mockCourse);
            const sheet = container.querySelector('[data-testid="module-details-drawer"]') as HTMLElement;

            expect(sheet.className).toContain('duration-250');
            expect(sheet.className).toContain('motion-reduce:transition-none');
            expect(sheet.className).toContain('rounded-t-2xl');
            expect(container.innerHTML).toContain('env(safe-area-inset-bottom)');

            cleanup();
        });

        it('moves focus to the close button, keeps Tab inside and returns focus to the opener', () => {
            const opener = document.createElement('button');
            document.body.appendChild(opener);
            opener.focus();

            const container = document.createElement('div');
            document.body.appendChild(container);
            const root = createRoot(container);
            act(() => root.render(<ModuleDetailsDrawer />));
            act(() => usePlannerStore.getState().openCourseDrawer(mockCourse));

            const closeButton = container.querySelector('[data-testid="drawer-close-button"]') as HTMLButtonElement;
            expect(document.activeElement).toBe(closeButton);

            const toggle = container.querySelector('[data-testid="drawer-elective-toggle"]') as HTMLButtonElement;
            toggle.focus();
            act(() => {
                toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
            });
            expect(document.activeElement).toBe(closeButton);

            act(() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            });
            expect(document.activeElement).toBe(opener);

            act(() => root.unmount());
            container.remove();
            opener.remove();
        });

        it('explains how to unlock a locked EE elective and opens the prerequisite from its chip', () => {
            usePlannerStore.getState().setActiveProgram('electrical-eng');
            const { container, cleanup } = renderOpen(eeCourse('EEE8211'));

            expect(container.textContent).toContain('Needs EEE7214');
            expect(container.textContent).toContain("You'll need EEE7214 first.");

            const chip = container.querySelector('button[aria-label^="EEE7214"]') as HTMLButtonElement;
            expect(chip.getAttribute('aria-label')).toBe('EEE7214, not planned. Show details');
            act(() => chip.click());

            expect(usePlannerStore.getState().inspectedCourse?.code).toBe('EEE7214');
            expect(container.querySelector('#drawer-course-title')?.textContent).toBe(eeCourse('EEE7214').title);

            cleanup();
        });

        it('lists what a course unlocks as tappable chips and keeps core courses free of a plan action', () => {
            usePlannerStore.getState().setActiveProgram('electrical-eng');
            const { container, cleanup } = renderOpen(eeCourse('EE1301'));

            const unlocks = container.querySelector('[data-testid="drawer-unlocks"]');
            expect(unlocks?.textContent).toContain('EE2201');
            expect(unlocks?.textContent).toContain('EE3204');
            expect(container.querySelector('[data-testid="drawer-elective-toggle"]')).toBeNull();
            expect(container.textContent).toContain("Required for your degree, so it's already in your plan.");

            const unlockChip = unlocks?.querySelector('button');
            expect(unlockChip).toBeTruthy();
            act(() => unlockChip?.click());
            expect(usePlannerStore.getState().inspectedCourse?.code).toBe('EE2201');

            cleanup();
        });
    });
});
