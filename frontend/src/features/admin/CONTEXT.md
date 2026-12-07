# Staff Portal & Course Editing Feature Slice

User-facing behaviour is described in `docs/ADMIN_PORTAL_GUIDE.md`.

## Responsibilities
- **`portal/` (CF-215):** the `#/admin` screens: sign-in page, shell with role-filtered navigation, overview and the administrators' Courses page (reads the database catalog).
- **`store/authStore.ts` (CF-211):** staff session, persisted as `courseflow-admin-session`. `hooks/useAdminSessionLifecycle.ts` refreshes it five minutes before expiry and signs out when it expires.
- **`components/CourseEditorModal.tsx` (CF-212):** edits course details; the code is read-only.
- **`components/PrerequisiteEditorModal.tsx`, `AstVisualEditor.tsx`, `AstRuleNode.tsx` (CF-213):** visual prerequisite rule editor.
- **`store/catalogEditsStore.ts`:** edits saved this session, not persisted. `useProgramCourses` overlays them on the bundled catalog.
- **`api/courses.ts`:** admin course requests and error mapping.

## Invariants
- Students never sign in, and student code paths never send the token.
- Gate controls on `user.permissions`; the server enforces the same rules.
- Request bodies reject unknown fields, so send only editable fields.
- Use the generated types in `@/types/api` for admin contracts.
