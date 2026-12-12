// @vitest-environment jsdom
import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { isElective } from '@/core/courseTypes';
import { usePlannerStore } from '@/core/store';
import { getProgram, getProgramCourses, mockComputerEngineeringProgram, mockCourses } from '@/data/mockCourses';
import { TopNav } from '../TopNav';

// Configure act environment for React 19 testing in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('TopNav Component (CF-115)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        usePlannerStore.setState({
            activeProgramId: 'computer-eng',
            selectedElectiveIds: [],
            inspectedCourse: null,
            isDrawerOpen: false,
        });
    });

    it('renders CourseFlow brand logo and title', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<TopNav />);
        });

        expect(container.textContent).toContain('Course');
        expect(container.textContent).toContain('Flow');
        expect(container.querySelector('[data-testid="degree-selector"]')).not.toBeNull();

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('displays graduation credit progress counter (N of 150 credits)', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(
                <TopNav
                    courses={mockCourses}
                    program={mockComputerEngineeringProgram}
                    totalCreditsRequired={150}
                />
            );
        });

        const counter = container.querySelector('[data-testid="graduation-credit-counter"]');
        expect(counter).not.toBeNull();
        expect(counter?.textContent).toContain('of 150 credits');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('dynamically updates credit count when electives are toggled', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(
                <TopNav
                    courses={mockCourses}
                    program={mockComputerEngineeringProgram}
                    totalCreditsRequired={150}
                />
            );
        });

        const counter = container.querySelector('[data-testid="graduation-credit-counter"]');
        expect(counter?.textContent).toContain('120');

        // Toggle an elective (3 credits)
        act(() => {
            usePlannerStore.getState().toggleElective('IS3322');
        });

        // Counter must immediately reflect the increase!
        expect(counter?.textContent).toContain('123');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('reflects eligibility when planned credits meet or exceed required credits', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        // Select all electives so planned credits reach 150
        const allElectiveIds = mockCourses
            .filter(isElective)
            .map((c) => c.id);

        usePlannerStore.setState({ selectedElectiveIds: allElectiveIds });

        act(() => {
            root.render(
                <TopNav
                    courses={mockCourses}
                    totalCreditsRequired={150}
                />
            );
        });

        const counter = container.querySelector('[data-testid="graduation-credit-counter"]');
        expect(counter?.className).toContain('text-success');
        expect(counter?.textContent).toContain('Fully planned');
        expect(counter?.textContent).toContain('150');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('renders children action slots (e.g. export plan button)', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(
                <TopNav>
                    <button type="button" data-testid="custom-action-button">
                        Export Plan
                    </button>
                </TopNav>
            );
        });

        const button = container.querySelector('[data-testid="custom-action-button"]');
        expect(button).not.toBeNull();
        expect(button?.textContent).toBe('Export Plan');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('shows the faculty sign-in lock to everyone and keeps student controls unchanged (CF-211)', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<TopNav />);
        });

        expect(container.querySelector('[data-testid="admin-access-button"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="admin-mode-badge"]')).toBeNull();
        expect(container.querySelector('[data-testid="degree-selector"]')).not.toBeNull();

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('applies responsive single-row layout at xl breakpoint and flexible brand container', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);

        act(() => {
            root.render(<TopNav />);
        });

        // Leading container (brand, program name, plan) has min-w-0 flex-1 so the name truncates
        const brandContainer = container.querySelector('[data-testid="top-nav-leading"]') as HTMLDivElement;
        expect(brandContainer).not.toBeNull();
        expect(brandContainer.className).toContain('min-w-0');
        expect(brandContainer.className).toContain('flex-1');

        // Desktop graduation counter container uses xl:flex instead of 2xl:flex
        const desktopCounterParent = container.querySelector('[data-testid="graduation-credit-counter"]')?.parentElement;
        expect(desktopCounterParent).not.toBeNull();
        expect(desktopCounterParent?.className).toContain('hidden');
        expect(desktopCounterParent?.className).toContain('xl:flex');

        // Sub-horizon container uses xl:hidden instead of 2xl:hidden
        const subHorizon = container.querySelector('[data-testid="graduation-credit-counter-mobile"]')?.parentElement;
        expect(subHorizon).not.toBeNull();
        expect(subHorizon?.className).toContain('xl:hidden');

        act(() => {
            root.unmount();
        });
        container.remove();
    });

    describe('on a phone (< 640px)', () => {
        beforeEach(() => {
            vi.stubGlobal('matchMedia', (query: string) => ({
                matches: query.includes('max-width: 639.98px'),
                media: query,
                addEventListener: () => {},
                removeEventListener: () => {},
            }));
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        function renderPhoneNav(programId: string) {
            usePlannerStore.setState({ activeProgramId: programId, mobileViewMode: 'list' });
            const program = getProgram(programId);
            const container = document.createElement('div');
            document.body.appendChild(container);
            const root = createRoot(container);
            act(() => {
                root.render(
                    <TopNav
                        courses={getProgramCourses(programId)}
                        program={program}
                        totalCreditsRequired={program.totalCreditsRequired}
                    />
                );
            });
            const cleanup = () => {
                act(() => root.unmount());
                container.remove();
            };
            return { container, cleanup };
        }

        it('keeps the app bar to program name, search and a More button, with secondary actions in the menu (EE)', () => {
            const { container, cleanup } = renderPhoneNav('electrical-eng');

            expect(container.querySelector('[data-testid="degree-selector-label"]')?.textContent).toBe(
                'Electrical and Information Engineering'
            );
            expect(container.querySelector('[aria-label="Search courses"]')).not.toBeNull();
            // Secondary actions are not crowding the bar until the menu opens
            expect(container.querySelector('[data-testid="export-pdf-button"]')).toBeNull();
            expect(container.querySelector('[data-testid="admin-access-button"]')).toBeNull();
            expect(container.querySelector('[aria-label="Prerequisite map view"]')).toBeNull();
            // The plan switcher sits beside the credit progress in the second row
            const secondRow = container.querySelector('[data-testid="graduation-credit-counter-mobile"]')?.parentElement;
            expect(secondRow?.querySelector('[data-testid="plan-selector"]')).not.toBeNull();

            const more = container.querySelector('[data-testid="top-nav-more-button"]') as HTMLButtonElement;
            expect(more.getAttribute('aria-expanded')).toBe('false');
            act(() => more.click());

            const menu = container.querySelector('[data-testid="top-nav-more-menu"]');
            expect(more.getAttribute('aria-expanded')).toBe('true');
            const exportLink = menu?.querySelector('[data-testid="export-pdf-button"]');
            expect(exportLink?.getAttribute('aria-label')).toBe('Download your study plan as a PDF');
            expect(exportLink?.textContent).toContain('PDF');
            expect(menu?.querySelector('[data-testid="admin-access-button"]')).not.toBeNull();

            cleanup();
        });

        it('switches to the prerequisite map from the menu and closes it (CE)', () => {
            const { container, cleanup } = renderPhoneNav('computer-eng');

            act(() => (container.querySelector('[data-testid="top-nav-more-button"]') as HTMLButtonElement).click());
            const mapButton = container.querySelector('[aria-label="Prerequisite map view"]') as HTMLButtonElement;
            expect(mapButton.getAttribute('aria-pressed')).toBe('false');
            act(() => mapButton.click());

            expect(usePlannerStore.getState().mobileViewMode).toBe('canvas');
            expect(container.querySelector('[data-testid="top-nav-more-menu"]')).toBeNull();

            cleanup();
        });

        it('closes the More menu on Escape', () => {
            const { container, cleanup } = renderPhoneNav('computer-eng');

            act(() => (container.querySelector('[data-testid="top-nav-more-button"]') as HTMLButtonElement).click());
            expect(container.querySelector('[data-testid="top-nav-more-menu"]')).not.toBeNull();
            act(() => {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            });
            expect(container.querySelector('[data-testid="top-nav-more-menu"]')).toBeNull();

            cleanup();
        });
    });

    // Regression: from 640px to about 850px the plan switcher ran under the search button in the top row.
    it.each(['computer-eng', 'electrical-eng'])(
        'moves the plan switcher to the credit row on tablets so it cannot cover the actions (%s)',
        (programId) => {
            vi.stubGlobal('matchMedia', (query: string) => ({
                matches: query.includes('max-width: 1023.98px'),
                media: query,
                addEventListener: () => {},
                removeEventListener: () => {},
            }));
            usePlannerStore.setState({ activeProgramId: programId });
            const container = document.createElement('div');
            document.body.appendChild(container);
            const root = createRoot(container);
            act(() => root.render(<TopNav />));

            const leading = container.querySelector('[data-testid="top-nav-leading"]');
            expect(leading?.querySelector('[data-testid="plan-selector"]')).toBeNull();
            const secondRow = container.querySelector('[data-testid="graduation-credit-counter-mobile"]')?.parentElement;
            expect(secondRow?.querySelector('[data-testid="plan-selector"]')).not.toBeNull();
            // Tablets keep the inline actions rather than the phone overflow menu
            expect(container.querySelector('[aria-label="Prerequisite map view"]')).not.toBeNull();
            expect(container.querySelector('[data-testid="top-nav-more-button"]')).toBeNull();

            act(() => root.unmount());
            container.remove();
            vi.unstubAllGlobals();
        }
    );

    it('shows the list and map toggle inline on wider screens, with the active view pressed', () => {
        usePlannerStore.setState({ mobileViewMode: 'list' });
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        act(() => root.render(<TopNav />));

        const listButton = container.querySelector('[aria-label="Semester list view"]') as HTMLButtonElement;
        const mapButton = container.querySelector('[aria-label="Prerequisite map view"]') as HTMLButtonElement;
        expect(listButton.getAttribute('aria-pressed')).toBe('true');
        act(() => mapButton.click());
        expect(usePlannerStore.getState().mobileViewMode).toBe('canvas');
        expect(mapButton.getAttribute('aria-pressed')).toBe('true');

        act(() => root.unmount());
        container.remove();
    });
});
