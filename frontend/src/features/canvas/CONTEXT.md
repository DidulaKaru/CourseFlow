# Canvas & Planner Views Feature Slice

## Responsibilities
- **`CurriculumCanvas.tsx` (CF-111):** the prerequisite graph (React Flow v12) with controls, a type legend and a minimap colored by course type. The minimap is small, thin and tall (the curriculum is about 1280 x 3000 px) and sits bottom-right; `viewport.ts` keeps 448px below the last semester so it never covers a course at tablet zoom and up. Nodes are fixed (not draggable). Clicking a course selects it and opens its details. Hovering never fades the graph.
- **`utils/graphHighlight.ts`:** for the selected course, highlights transitive prerequisites (`accent`) and unlocked courses (`success`) and fades the rest.
- **`utils/viewport.ts`:** `calculateCanvasTranslateExtent` (finite camera bounds) and `getResponsiveViewport`.
- **`components/CourseNode.tsx` (CF-112):** 240×84 card with a type-colored stripe, the title, then the type tag (Core, TE, GE, Lab), credits and a *Needs …* chip when locked. The code is in the accessible name and tooltip only. Type hues are the `--color-type-*` tokens in `index.css` (light and dark). Electives have an add-to-plan toggle; signed-in administrators get an edit button.
- **`components/SwimlaneHeader.tsx` (CF-113):** semester heading with credit total and a *Light*, *Good* (18 to 24) or *Heavy load* status.
- **`components/SemesterFeed.tsx`:** the semester list, the default view below 768px.
- **`components/TopNav.tsx` (CF-115):** program and plan selectors, course search (Ctrl+K, `CourseSearchModal.tsx`), List/Map switch, credit progress (when the program has credit baskets, the meter opens `BasketRequirements.tsx`, one row per basket), PDF download, theme toggle and staff access.
- **`components/DegreeSelector.tsx`, `PlanSelector.tsx`:** switch program (each keeps its own plans) and manage plans.

## Invariants
- `<ReactFlow>` always gets a finite `translateExtent`, with `panOnScroll` (vertical), `zoomOnScroll={false}`, `zoomOnPinch` and `panOnDrag`.
- Layout comes from `calculateLayout` (`@/core/layout`); courses stay inside their semester.
- Declare `nodeTypes` outside render.
- `CourseNode` handles: top (visible) and left (hidden) are targets; bottom (visible) and right (hidden) are sources.
- Read the catalog with `useProgramCourses(activeProgramId)`; never import `mockCourses`.
- Keep `role="article"`, `tabIndex={0}`, `aria-label` and keyboard parity on course cards.
