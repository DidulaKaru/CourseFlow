# Core Graph & State Engine

## 1. Domain Scope & Invariants
- **Deterministic layout (`layout.ts`, CF-102):** top-to-bottom.
  - Semesters stack vertically, each with a header row and its course rows. Courses never cross semester boundaries.
  - Up to 5 column slots per row (`maxColumns: 5`, node 240×110); extra courses wrap within their semester.
  - Ordering within a semester: course type, then a barycentre heuristic under the prerequisites, then course code.
  - Prerequisite edges run from the prerequisite (`source`) to the dependent course (`target`). Co-requisite edges are added too.
  - `getSemesterXCoordinate`, `getNodeYCoordinate` and `columnWidth: 280` exist only for backward compatibility.

- **Prerequisite evaluator (`algorithms/ast_evaluator.ts`, CF-103):** mirrored by `backend/app/core/ast_evaluator.py`; keep them behaviorally identical.
  - `null` passes. `COURSE` needs the course in the satisfied set, `CREDIT_THRESHOLD` needs `minCredits`, `AND` needs every child, `OR` needs one. Recursion stops past `MAX_AST_RECURSION_DEPTH` (20).
  - `evaluatePlannedPrerequisite`: mandatory courses from earlier semesters and selected electives count; credit thresholds use credits planned before the target semester.
  - `evaluatePrerequisiteWithDiagnostics` (missing courses, credit deficit), `formatPrerequisiteRule`, `isCourseUnlocked`, `calculateEarnedCredits`.
  - `findRuleIssues`: structural validation used by the rule editors (CF-213); shares test cases with the Python `find_rule_issues`.

- **Planner store (`store.ts`, CF-104):** Zustand with `persist`, key `courseflow-local-planner`, `version: 2`.
  - Plans are partitioned by program (`plans: Record<programId, StudyPlan[]>`) with `activeProgramId` and `activePlanId`.
  - Plan actions: `createPlan`, `duplicatePlan`, `renamePlan`, `deletePlan`, `setActivePlan`. Elective actions: `toggleElective`, `setSelectedElectives`, `isElectiveSelected`.
  - View state: `mobileViewMode: 'list' | 'canvas'`, `filterType`, `searchQuery`, and the transient drawer state.
  - Credit helpers: `calculateSemesterCredits` (honors `creditDistribution`), `calculateTotalPlannedCredits`, `calculateGraduationProgress`.
  - `exportPlan` / `importPlan` produce and read JSON (ADR-001). No screen calls them yet.
  - There is no completed or failed course state; `version: 2` discards it.

- **Other modules:**
  - `api.ts`: backend base URL (`VITE_API_BASE_URL`, else same-origin) and health check.
  - `devProxy.ts`: Vite proxy target (`VITE_PROXY_TARGET` in Docker).
  - `hashRoute.ts`: the planner lives at the root; every `#/admin…` address belongs to the staff portal.
  - `theme.ts`: opt-in dark theme, key `courseflow-theme`.

## 2. Architectural Rule
Never alter layout signatures or state contracts without synchronizing `@/types/curriculum.ts`. A change to the persisted store shape needs a version bump and a `migrate()` branch.
