# Module Details Drawer Feature Slice

## Responsibilities
- **`ModuleDetailsDrawer.tsx` (CF-114):** course details. A bottom sheet below 768px (swipe down to close), a side panel from 768px.
- **State:** bound to `isDrawerOpen` and `inspectedCourse` in `usePlannerStore`. It shows the current catalog entry, so a staff edit appears at once.
- **Dismissal:** close button, Escape, swipe down or backdrop tap. Focus moves into the dialog and returns on close.
- **Content:** code, credits, semester, type and plan or locked state; description; prerequisites (advice, rule text, tappable chips); co-requisites; what the course unlocks; the credit split of multi-semester courses; contact hours.
- **Actions:** electives can be added to or removed from the plan; mandatory courses are always included. Administrators also get edit buttons for details and prerequisites.

## Known gap
The "Weekly contact hours" block is derived from credits and course type, not from the catalog's `contactHours` (which are hours per semester). See `docs/SYSTEM_STATE.md`, section 5.

## Invariants
- Open and close only through `openCourseDrawer` and `closeCourseDrawer`.
- Never mutate course definitions; student choices persist through `usePlannerStore`.
- Follow the contracts in `@/types/curriculum`.
