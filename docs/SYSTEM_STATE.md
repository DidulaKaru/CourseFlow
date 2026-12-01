# CourseFlow: System State

The single living status file. Update it in the same PR that changes the state. Everything else in `docs/` is reference material.

- **Last verified:** 2026-12-01, `dev` at `2a924cd`. CI (Quality Gate and Security Gate) green; frontend 237 Vitest tests passing; invariant check clean.
- **Milestone:** Student planner shipped (Sprint 1). Faculty admin portal and MIS extraction engine (Sprint 2) are partly built; the deadline was extended to **2026-12-31**.
- **Source of truth order:** the code, then `CLAUDE.md` / `agents.md`, then this file. The sprint plans in `plans/` are the original team plans. They are not maintained and are not authoritative; where they disagree with this file, this file wins.

---

## 1. Settled Architecture (do not override)

- **Zero student auth.** Guest mode only; state lives in `localStorage` (store `courseflow-local-planner`, persisted `version: 2`). Plans move between devices as JSON export/import.
- **Faculty-only auth (ADR-002).** Only the admin surface (`/auth/*`, `/courses/*`, `/extraction/*`) is authenticated. `/programs` and `/plans` stay public. Accounts come from environment variables with bcrypt hashes; sessions are stateless 60-minute JWTs; no users table and no default credentials. Roles: `ADMIN` (everything) and `FACULTY_REVIEWER` (extraction only).
- **One PostgreSQL instance** (pgvector), Alembic migrations on a single head: `0001_initial_curriculum_tables` -> `0002_course_updated_at` -> `0003_extraction_jobs_table`. `backend/tests/test_migrations.py` enforces it.
- **Prerequisites are a recursive AST** (`AND`, `OR`, `COURSE`, `CREDIT_THRESHOLD`), depth <= 20, with the TS and Python evaluators kept behaviorally identical.
- **Multi-semester courses** are one entity with `creditDistribution`; never split codes.
- **Deterministic layout**, top-to-bottom: semesters stack vertically, up to 5 course columns per semester. The canvas keeps a finite `translateExtent`.
- **Course codes are immutable** and unique catalog-wide (the primary key, referenced by ASTs).
- **Extraction job states:** `PENDING` -> `PROCESSING` -> `EXTRACTED` -> `COMMITTED`, or `FAILED`.
- **Program JSON lives in two places** (`frontend/src/data/programs/`, `backend/data/programs/`) and must be changed together.
- **UI** follows `design-philosophy.md` (friendly, light, mobile-first). The Skyrim theme is retired.
- **Git:** feature branches into `dev` by PR, squash-merged, CI green. Never push to `main` or `dev` directly.

---

## 2. What Works Today (on `dev`)

### Student planner
Both programs (Computer Engineering, Electrical Engineering): 8-semester prerequisite graph on desktop, semester list and bottom sheet on phones, elective selection with prerequisite warnings, credit meters (18 minimum per semester, 150 to graduate), multi-semester credit splitting, local persistence, JSON export/import, PDF export.

### Backend
| Area | State |
| --- | --- |
| Public API | `GET /programs`, `GET /programs/{id}`, `POST /plans/validate` (read from bundled JSON). |
| Auth | `POST /auth/login`, `/auth/refresh`, `GET /auth/me`; `AdminUser` / `StaffUser` guards. |
| Course admin | `POST /courses`, `PUT` / `PATCH /courses/{id}`, `PUT` / `DELETE /courses/{id}/prerequisites`, `PUT /courses/{id}/credit-distribution`. Credits 1 to 12, semester window, immutable codes, validated ASTs (no dangling, self or circular references). |
| Extraction API | `POST /extraction/upload` (PDF/DOCX, 15 MB, SHA256 dedup), `GET /extraction/jobs/{id}`, `POST /extraction/jobs/{id}/commit` (atomic). |
| Extraction pipeline | PDF/DOCX parser with OCR fallback, Gemini API client (`GeminiClient`, CF-232), Instructor-validated extraction with per-field confidence, prerequisite-text to AST synthesizer, ingestion service. |
| CI | Quality Gate (typecheck, lint, tests, build, ruff, pytest, coverage, invariants) plus Security Gate (bandit, pip-audit, secret scan) and a PostgreSQL job. |

### Frontend admin
Faculty sign-in modal and session store, admin session lifecycle (refresh and expiry), course editor modal with a session-level catalog overlay.

---

## 3. Remaining Work to Finish Sprint 2 (target: Dec 31)

Ticket IDs marked *proposed* do not exist in Jira yet; create them or rename.

### A. Merge what is already written
| Item | State | Action |
| --- | --- | --- |
| **CF-213** prerequisite rule editor | Branch `feature/cf-213-prerequisite-ast-editor` conflicts because it carries copies of the CF-212 commits that dev already squash-merged. | `git rebase --onto origin/dev 09ca221 <branch>`; rebases cleanly. Then run the gate. |
| **CF-214** upload page and staging table | Branch `feature/cf-214-mis-upload-dropzone`. One real conflict in `App.tsx`. | Rebase on dev (after CF-213), keep both sides of the `App.tsx` imports and hooks. |
| **CF-221** Ollama in Docker Compose | **Dropped.** Extraction now uses the Gemini API (decided 2026-12-01), so no local model runtime is needed. | Do not merge `feature/cf-221-ollama-runtime`; delete the branch. It also carries a copy of dev's #28 (CF-121), which is already merged. |
| **CF-224** admin Vitest suite | Branch has no commits. Auth store, course editor and form tests are already on dev; CF-213 adds the rule-tree tests. | Re-scope to the remaining gaps (rule editor component, upload page) after CF-213 and CF-214 land. |

Merge order: CF-213, then CF-214. Re-run the full gate after each.

### B. Build what is missing
| Item | Why | Notes |
| --- | --- | --- |
| **CF-232** Gemini replaces Ollama | *Implemented, not yet committed.* `GeminiClient` in `llm_client.py` (REST over `httpx`, no new dependency), `GEMINI_API_KEY` / `GEMINI_MODEL` settings, Ollama removed from compose, tests rewritten (backend: 639 passed, 8 skipped for Tesseract). | The request shape was written from Google's docs and has **not** been called against the live API; see CF-207. |
| **CF-206** (*proposed*) Compose passes the auth settings | Done with the Gemini change: the backend service now receives `SECRET_KEY`, `ADMIN_*`, `REVIEWER_*` and `GEMINI_*` from the local environment file. | Quote bcrypt hashes there (`'...'`) because they contain `$`. Verify admin login in Docker. |
| **CF-207** (*proposed*) End-to-end smoke test on real inputs | The pipeline has only run against a mocked model. The live Gemini call, real scans and PostgreSQL commits are unverified. | Set the key and model, run Docker Compose and upload 3 to 5 real MIS PDFs, from upload to commit. The first call also confirms two assumptions: that Gemini accepts the `responseJsonSchema` field and that it accepts the recursive prerequisite schema (a `400` is logged with Google's reason). Record accuracy and cost here. Do this before more UI work. |
| **CF-208** (*proposed*) Keep the uploaded document | The backend stores only the file hash and name, so the review screen cannot show the source PDF. | New column (migration `0004`), `GET /extraction/jobs/{id}/document`, and a jobs list endpoint so the staging table survives a refresh. |
| **CF-215** review screen | Not started anywhere. | Document preview beside editable fields with confidence badges, and a single "Commit to catalog" action. Preview PDFs with a native `<iframe>` (no new dependency); DOCX shows extracted text only; stack the panes on phones. Reuse the CF-212 form rules; a commit `409` means the job was already committed. |
| **CF-205** contract sync | `api.ts` must match all endpoints. | `npm --workspace=frontend run generate-types` with the backend running; no manual edits. |
| **CF-216** docs | Admin guide missing. | Write `docs/ADMIN_PORTAL_GUIDE.md` (sign-in, editing a course, editing prerequisites, uploading and reviewing a syllabus) once CF-215 lands. |

### C. Suggested schedule
| Dates | Work |
| --- | --- |
| Dec 1 to 5 | Docs reset and Gemini switch (CF-232, CF-206). Merge CF-213, CF-214. CF-205. |
| Dec 3 to 10 | CF-207 smoke test. Adjust the plan from what it shows. |
| Dec 8 to 19 | CF-208, then CF-215. |
| Dec 15 to 24 | CF-224 gap tests, CF-216 guide, QA pass, demo rehearsal. |
| Dec 25 to 31 | Buffer, deploy, final regression run. |

---

## 4. Decisions

- **Extraction uses the Gemini API, not a local model (decided 2026-12-01).** No GPU, model download or Ollama container. Syllabus text is sent to Google, so check the data-use terms of the plan behind the key (free tiers can differ from paid ones). Model names are set by `GEMINI_MODEL` with no default, because Google retires them.
- **Extraction runs from Docker Compose; Vercel is unverified (proposed).** Gemini removes the Ollama blocker, but the backend still processes uploads in a background task after the response (a serverless function may not finish it), Vercel caps bodies at about 4.5 MB, and the Vercel install lacks the extraction libraries and Tesseract. Until tested, Vercel serves the student app and the course editor. *Confirm before documenting it as policy.*
- **Admin edits are not yet visible to students.** `GET /programs` and the frontend read the bundled JSON, so a saved edit reaches PostgreSQL and the editor's session overlay only. Moving student reads to the database is a Sprint 3 item. To close the loop sooner, a script that exports the database back into the two program JSON files (reviewed through a PR) is the lowest-risk option. *Open: confirm which one.*
- **No optimistic concurrency.** Two admins editing one course is last-write-wins. `updatedAt` could back a conflict check later.
- **Not built:** `DELETE /courses/{id}`, adding an existing course to another program.

---

## 5. Known Gaps and Risks

- **Real-world extraction quality is unmeasured** (Gemini accuracy on real syllabi, OCR on real scans, rate limits and cost of the chosen plan). See CF-207. Documents are still cut to 20,000 characters (`MAX_DOCUMENT_CHARS`), a limit sized for a small local model; raise it if real syllabi are being truncated.
- **Shared courses:** 32 course IDs appear in both catalogs, and 17 have different `description` text. The database keeps one row per ID, so the seeder is last-writer-wins and an admin edit changes the course for both programs.
- **Contact hours:** seeded values are hours per semester, but the schema comment says weekly. Fix the label or the data before it reaches students.
- **Vercel body limit:** serverless request bodies cap at about 4.5 MB, so the 15 MB upload limit only holds on a non-serverless backend.
- **Gemini API assumptions:** the exact REST field names for structured output are inconsistent in Google's own docs (`responseJsonSchema` in SDK examples, a nested `responseFormat` in the REST example). The client uses the first; the request body is built in one function (`_request_body`) if the live call needs the other.
- **UI migration:** much of the code is still Skyrim-styled (for example `App.tsx`). Components move to the new design system when touched; the `ui-migration` check holds changed lines to it.

---

## 6. Local Verification (new machine checklist)

```powershell
npm install
pip install -r backend/requirements.txt   # includes pdfplumber, pytesseract, instructor
# Install the Tesseract binary for the OCR tests (they skip without it)
npm run typecheck; npm run lint; npm test; npm run build
python -m ruff check backend/
python -m pytest backend/tests
python scripts/check_invariants.py
```

Without `pdfplumber`, about 50 extraction tests fail with "Automatic extraction is not available on this server". That is a missing dependency, not a regression.
