# Canvas & Planner Views Feature Slice

## Responsibilities
- **`CurriculumCanvas.tsx` (CF-111):** the prerequisite graph (React Flow v12) with controls, minimap, "Fit width" and jump-to-semester buttons. Clicking a course selects it and opens its details. Hovering never fades the graph.
- **`utils/graphHighlight.ts`:** for the selected course, highlights transitive prerequisites (`accent`) and unlocked courses (`success`) and fades the rest.
- **`utils/viewport.ts`:** `calculateCanvasTranslateExtent` (finite camera bounds) and `getResponsiveViewport`.
- **`components/CourseNode.tsx` (CF-112):** 240×110 card with code, credits, title and either the course type or a *Needs …* chip. Electives have an add-to-plan toggle; signed-in administrators get an edit button.
- **`components/SwimlaneHeader.tsx` (CF-113):** semester heading with credit total and a *Light*, *Good* (18 to 24) or *Heavy load* status.
- **`components/SemesterFeed.tsx`:** the semester list, the default view below 768px.
- **`components/TopNav.tsx` (CF-115):** program and plan selectors, course search (Ctrl+K, `CourseSearchModal.tsx`), List/Map switch, credit progress, PDF download, theme toggle and staff access.
- **`components/DegreeSelector.tsx`, `PlanSelector.tsx`:** switch program (each keeps its own plans) and manage plans.

## Invariants
- `<ReactFlow>` always gets a finite `translateExtent`, with `panOnScroll` (vertical), `zoomOnScroll={false}`, `zoomOnPinch` and `panOnDrag`.
- Layout comes from `calculateLayout` (`@/core/layout`); courses stay inside their semester.
- Declare `nodeTypes` outside render.
- `CourseNode` handles: top (visible) and left (hidden) are targets; bottom (visible) and right (hidden) are sources.
- Read the catalog with `useProgramCourses(activeProgramId)`; never import `mockCourses`.
- Keep `role="article"`, `tabIndex={0}`, `aria-label` and keyboard parity on course cards.
