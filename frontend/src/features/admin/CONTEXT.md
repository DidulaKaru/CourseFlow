# Staff Portal & Course Editing Feature Slice

User-facing behaviour is described in `docs/ADMIN_PORTAL_GUIDE.md`.

## Responsibilities
- **`portal/` (CF-215):** the `#/admin` screens: sign-in page, shell with role-filtered navigation, overview, and the administrators' Courses, Baskets (credit baskets per program, `components/BasketEditorDialog.tsx`) and Accounts (add and remove portal staff accounts) pages.
- **`store/authStore.ts` (CF-211):** staff session, persisted as `courseflow-admin-session`. `hooks/useAdminSessionLifecycle.ts` refreshes it five minutes before expiry and signs out when it expires.
- **`components/CourseEditorModal.tsx` (CF-212):** edits course details; the code is read-only.
- **`components/PrerequisiteEditorModal.tsx`, `AstVisualEditor.tsx`, `AstRuleNode.tsx` (CF-213):** visual prerequisite rule editor.
- **`store/catalogEditsStore.ts`:** edits saved this session, not persisted. `useProgramCourses` overlays them on the program from `useProgram` (live from the API, else bundled).
- **`api/courses.ts`:** admin course requests and error mapping. **`api/request.ts`** is the shared `{ ok, data } | { ok: false, message, fieldErrors }` wrapper used by `api/baskets.ts` and `api/accounts.ts`.
- **`components/CatalogMaintenance.tsx`, `api/catalog.ts`:** the Courses page tools for replacing the mock catalog (share an existing course, reset a program).
- **`utils/basketForm.ts`, `utils/accountForm.ts`:** pure form rules that mirror the server's validation.

## Invariants
- Students never sign in, and student code paths never send the token.
- Gate controls on `user.permissions`; the server enforces the same rules.
- Request bodies reject unknown fields, so send only editable fields.
- Use the generated types in `@/types/api` for admin contracts.
