# Type System & Canonical Data Contracts (CF-101)

## 1. Core Principles & Invariants
- **Single Source of Truth (SSOT):** All canonical domain contracts for the frontend application are defined in `src/types/curriculum.ts`.
- **Backend Model Synchronization:** Backend Pydantic models in `backend/app/schemas/curriculum.py` mirror these TypeScript definitions 1:1, using camelCase aliases (`to_camel`).
- **OpenAPI Type Generation:** `src/types/api.ts` contains types auto-generated from the FastAPI OpenAPI schema via `npm --workspace=frontend run generate-types`.
- **Recursive AST Architecture:** Prerequisite rules are modeled as Abstract Syntax Trees with boolean operator nodes (`AND`, `OR`) and leaf constraint nodes (`COURSE`, `CREDIT_THRESHOLD`).
- **Multi-Semester Spanning Modules:** Modeled using `CreditDistribution` arrays with `semesterIndex` (1 to 8) and `creditsAllocated`. Never duplicate course codes or halve credits manually.
- **Strict TypeScript Compliance:**
  - `"verbatimModuleSyntax": true` is enforced in `tsconfig.app.json`.
  - Always import types using `import type { ... }`.
  - The `any` type is strictly forbidden across the codebase.

## 2. File Organization
- `curriculum.ts`: Canonical domain models (`Course`, `DegreeProgram`, `PrerequisiteRule`, `CreditDistribution`, etc.).
- `api.ts`: Auto-generated OpenAPI schema types output by `openapi-typescript`. Since Sprint 2 it also contains the faculty auth contracts (`LoginRequest`, `TokenResponse`, `AuthenticatedUser`) and the admin course contracts (`CourseCreate`, `CourseUpdate`, `CoursePatch`, `ContactHoursUpdate`, `AdminCourse`, `CourseResponse`). Admin UI code imports these generated types.
- `CONTEXT.md`: This architectural context slice.

## 3. Automated Type Generation Runbook
When backend Pydantic schemas are updated:
```powershell
# 1. Start the FastAPI backend (from the repository root)
npm run backend

# 2. In another terminal, generate the client API types
npm --workspace=frontend run generate-types
```

## 4. Sprint 2 Contract Notes
- `curriculum.ts` is intentionally unchanged: the public `Course` contract has no `updatedAt`. The admin response type `AdminCourse` (`Course` plus `updatedAt`) exists only in `api.ts`.
- Admin request bodies reject unknown fields, so send only the editable fields (never a whole `Course`). Course codes cannot be changed after creation.
- `contactHours` values are hours per semester (e.g. 14 / 14 / 7), not weekly hours.
- Extraction job states are `PENDING`, `PROCESSING`, `EXTRACTED`, `COMMITTED`, `FAILED`.
