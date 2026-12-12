// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import type { CourseLayoutNode } from '@/core/layout';
import { usePlannerStore } from '@/core/store';
import { isElective } from '@/core/courseTypes';
import { getProgramCourses } from '@/data/mockCourses';
import type { Course } from '@/types/curriculum';
import { CourseNode } from '../CourseNode';

// Configure act environment for React 19 testing in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setupNodeContainer(
    courseData: Partial<Course>,
    nodeDataOverrides: Partial<CourseLayoutNode['data']> = {}
) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const defaultCourse: Course = {
        id: 'CO544',
        code: 'CO544',
        title: 'Machine Learning',
        description: 'Supervised and unsupervised learning paradigms.',
        totalCredits: 3,
        durationSemesters: 1,
        recommendedSemester: 7,
        creditDistribution: [{ semesterIndex: 7, creditsAllocated: 3 }],
        type: 'TECHNICAL_ELECTIVE',
        prerequisiteRule: null,
        corequisites: [],
        offeredSemesters: ['FALL'],
        ...courseData,
    };

    const nodeData: CourseLayoutNode['data'] = {
        course: defaultCourse,
        isMultiSemester: (defaultCourse.durationSemesters ?? 1) > 1,
        durationSemesters: defaultCourse.durationSemesters,
        spanWidth: 240,
        semesterIndex: defaultCourse.recommendedSemester,
        slotIndex: 0,
        ...nodeDataOverrides,
    };

    act(() => {
        root.render(
            <ReactFlowProvider>
                <CourseNode
                    id={defaultCourse.id}
                    type="courseNode"
                    data={nodeData}
                    selected={false}
                    zIndex={1}
                    isConnectable={true}
                    positionAbsoluteX={0}
                    positionAbsoluteY={0}
                    dragging={false}
                    deletable={false}
                    selectable={true}
                    draggable={false}
                />
            </ReactFlowProvider>
        );
    });

    return {
        container,
        cleanup: () => {
            act(() => {
                root.unmount();
            });
            container.remove();
        },
    };
}

describe('CourseNode Component (CF-112)', () => {
    beforeEach(() => {
        usePlannerStore.getState().resetPlanner();
        document.body.innerHTML = '';
    });

    it('renders title and credits, keeping the code and type in the accessible name only', () => {
        const { container, cleanup } = setupNodeContainer({
            code: 'CO1002',
            title: 'Programming Methodology',
            totalCredits: 3,
            type: 'CORE',
        });

        const card = container.querySelector('[role="article"]') as HTMLDivElement;
        expect(card.getAttribute('aria-label')).toContain('CO1002');
        expect(container.textContent).not.toContain('CO1002');
        expect(container.textContent).toContain('Programming Methodology');
        expect(container.textContent).toContain('3 cr');
        expect(container.textContent).not.toContain('Core');
        expect(card.getAttribute('aria-label')).toContain('Core');

        cleanup();
    });

    it.each([
        ['CORE', 'Core', 'type-core'],
        ['TECHNICAL_ELECTIVE', 'TE', 'type-technical'],
        ['GENERAL_ELECTIVE', 'GE', 'type-general'],
        ['CAPSTONE', 'Capstone', 'type-capstone'],
        ['LAB', 'Lab', 'type-lab'],
    ] as const)('colors the %s stripe with its own type token and prints no tag', (type, label, token) => {
        const { container, cleanup } = setupNodeContainer({ type });

        const stripe = container.querySelector('[data-testid="course-type-stripe"]');
        expect(stripe?.classList.contains(`bg-${token}`)).toBe(true);
        expect([...container.querySelectorAll('span')].some((el) => el.textContent === label)).toBe(false);

        cleanup();
    });

    it('renders multi-semester spanning banner when durationSemesters > 1', () => {
        const { container, cleanup } = setupNodeContainer({
            code: 'CE4001',
            title: 'Comprehensive Design Project',
            totalCredits: 6,
            durationSemesters: 2,
            type: 'CAPSTONE',
        });

        expect(container.textContent).toContain('6 cr · 2 semesters');

        cleanup();
    });

    it('renders direct elective toggle button and updates store on click', () => {
        const { container, cleanup } = setupNodeContainer({
            id: 'CO544',
            code: 'CO544',
            type: 'TECHNICAL_ELECTIVE',
        });

        const toggleBtn = container.querySelector('button[title="Add elective to plan"]') as HTMLButtonElement;
        expect(toggleBtn).toBeDefined();

        act(() => {
            toggleBtn.click();
        });

        expect(usePlannerStore.getState().isElectiveSelected('CO544')).toBe(true);

        cleanup();
    });

    it('renders a locked "Needs <code>" chip when prerequisite rules are unmet in plan', () => {
        const { container, cleanup } = setupNodeContainer({
            id: 'MA1002',
            code: 'MA1002',
            type: 'CORE',
            recommendedSemester: 2,
            prerequisiteRule: { type: 'COURSE', courseId: 'NON_EXISTENT_PREREQ' },
        });

        const lockedChip = container.querySelector('[data-testid="course-state-locked"]');
        expect(lockedChip?.textContent).toBe('Needs NON_EXISTENT_PREREQ');
        expect(lockedChip?.querySelector('svg')).not.toBeNull();
        expect(container.querySelector('[role="article"]')?.getAttribute('data-state')).toBe('locked');

        cleanup();
    });

    it('renders the available state without a locked chip when course has no prerequisite requirements', () => {
        const { container, cleanup } = setupNodeContainer({
            id: 'CO1001',
            code: 'CO1001',
            type: 'CORE',
            prerequisiteRule: null,
        });

        expect(container.querySelector('[role="article"]')?.getAttribute('data-state')).toBe('available');
        expect(container.querySelector('[data-testid="course-state-locked"]')).toBeNull();

        cleanup();
    });

    it('renders target handle on left and source handle on right', () => {
        const { container, cleanup } = setupNodeContainer({
            code: 'CO2001',
            type: 'CORE',
        });

        const targetHandle = container.querySelector('.react-flow__handle-left');
        const sourceHandle = container.querySelector('.react-flow__handle-right');

        expect(targetHandle).toBeDefined();
        expect(sourceHandle).toBeDefined();

        cleanup();
    });

    it('applies high contrast text styling on course title and credit badge', () => {
        const { container, cleanup } = setupNodeContainer({
            code: 'CO3001',
            title: 'Computer Architecture',
            totalCredits: 3,
            type: 'CORE',
        });

        const titleEl = container.querySelector('p');
        expect(titleEl).not.toBeNull();
        expect(titleEl?.classList.contains('text-ink')).toBe(true);
        expect(titleEl?.classList.contains('font-semibold')).toBe(true);

        cleanup();
    });

    it.each(['TECHNICAL_ELECTIVE', 'GENERAL_ELECTIVE'] as const)(
        'makes a %s see-through until it is added to the plan, then opaque',
        (type) => {
            const { container, cleanup } = setupNodeContainer({ type });
            const card = container.querySelector('[role="article"]') as HTMLDivElement;

            expect(card.getAttribute('data-in-plan')).toBe('false');
            expect(card.classList.contains('bg-surface/40')).toBe(true);
            expect(card.classList.contains('bg-surface')).toBe(false);

            act(() => {
                (container.querySelector('button[aria-pressed]') as HTMLButtonElement).click();
            });

            expect(card.getAttribute('data-in-plan')).toBe('true');
            expect(card.classList.contains('bg-surface')).toBe(true);
            expect(card.classList.contains('bg-surface/40')).toBe(false);

            cleanup();
        }
    );

    it.each(['CORE', 'CAPSTONE'] as const)('keeps a %s course opaque because it is always in the plan', (type) => {
        const { container, cleanup } = setupNodeContainer({ type });
        const card = container.querySelector('[role="article"]') as HTMLDivElement;

        expect(card.getAttribute('data-in-plan')).toBe('true');
        expect(card.classList.contains('bg-surface')).toBe(true);

        cleanup();
    });

    it('shows the Planned state with an accent border once the elective is added to the plan', () => {
        const { container, cleanup } = setupNodeContainer({ id: 'CO544', code: 'CO544', type: 'TECHNICAL_ELECTIVE' });

        const card = container.querySelector('[role="article"]') as HTMLDivElement;
        expect(card.getAttribute('data-state')).toBe('available');

        const toggleBtn = container.querySelector('button[title="Add elective to plan"]') as HTMLButtonElement;
        expect(toggleBtn.textContent).toBe('Add to plan');
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

        act(() => {
            toggleBtn.click();
        });

        expect(card.getAttribute('data-state')).toBe('planned');
        expect(card.classList.contains('border-accent')).toBe(true);
        expect(card.getAttribute('aria-label')).toBe('CO544: Machine Learning, 3 credits, Technical elective, Planned');
        expect(toggleBtn.textContent).toBe('Planned');
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
        expect(toggleBtn.title).toBe('Remove elective from plan');

        cleanup();
    });

    it('fades dimmed nodes to 30% and rings the active node in the department accent', () => {
        const dimmed = setupNodeContainer({ code: 'CO2001', type: 'CORE' }, { highlightStatus: 'dimmed' });
        const dimmedCard = dimmed.container.querySelector('[role="article"]') as HTMLDivElement;
        expect(dimmedCard.classList.contains('opacity-30')).toBe(true);
        dimmed.cleanup();

        const active = setupNodeContainer({ code: 'CO2001', type: 'CORE' }, { highlightStatus: 'active' });
        const activeCard = active.container.querySelector('[role="article"]') as HTMLDivElement;
        expect(activeCard.classList.contains('ring-accent')).toBe(true);
        expect(activeCard.classList.contains('opacity-30')).toBe(false);
        active.cleanup();

        const unlocked = setupNodeContainer({ code: 'CO2001', type: 'CORE' }, { highlightStatus: 'downstream' });
        const unlockedCard = unlocked.container.querySelector('[role="article"]') as HTMLDivElement;
        expect(unlockedCard.classList.contains('border-success')).toBe(true);
        unlocked.cleanup();
    });

    it.each(['computer-eng', 'electrical-eng'])(
        'names the missing %s catalog prerequisite in the locked chip until it is planned',
        (programId) => {
            usePlannerStore.getState().setActiveProgram(programId);
            const elective = getProgramCourses(programId).find(isElective);
            expect(elective).toBeDefined();
            if (!elective) return;

            const { container, cleanup } = setupNodeContainer({
                id: 'TEST_DEPENDENT',
                code: 'TEST_DEPENDENT',
                type: 'CORE',
                recommendedSemester: 8,
                prerequisiteRule: { type: 'COURSE', courseId: elective.id },
            });

            const card = container.querySelector('[role="article"]') as HTMLDivElement;
            expect(card.getAttribute('data-state')).toBe('locked');
            expect(container.querySelector('[data-testid="course-state-locked"]')?.textContent).toBe(
                `Needs ${elective.code}`
            );
            expect(card.getAttribute('aria-label')).toContain(`Needs ${elective.code}`);

            act(() => {
                usePlannerStore.getState().toggleElective(elective.id);
            });

            expect(card.getAttribute('data-state')).toBe('available');
            expect(container.querySelector('[data-testid="course-state-locked"]')).toBeNull();

            cleanup();
        }
    );

    it('opens course drawer when Enter or Space key is pressed on the card', () => {
        const { container, cleanup } = setupNodeContainer({
            id: 'CO544',
            code: 'CO544',
            title: 'Machine Learning',
            type: 'TECHNICAL_ELECTIVE',
        });

        const card = container.querySelector('[role="article"]') as HTMLDivElement;
        expect(card).not.toBeNull();
        expect(card.tabIndex).toBe(0);
        expect(card.className).toContain('focus-visible:outline-accent');

        expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

        // Press Enter
        act(() => {
            card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        });
        expect(usePlannerStore.getState().isDrawerOpen).toBe(true);
        expect(usePlannerStore.getState().inspectedCourse?.id).toBe('CO544');

        // Close drawer and press Space
        act(() => {
            usePlannerStore.getState().closeCourseDrawer();
        });
        expect(usePlannerStore.getState().isDrawerOpen).toBe(false);

        act(() => {
            card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        });
        expect(usePlannerStore.getState().isDrawerOpen).toBe(true);
        expect(usePlannerStore.getState().inspectedCourse?.id).toBe('CO544');

        cleanup();
    });
});
