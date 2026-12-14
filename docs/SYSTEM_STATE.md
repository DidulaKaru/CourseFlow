# CourseFlow: System State

The single living status file. Update it in the same PR that changes the state. Everything else in `docs/` is reference material.

- **Last verified:** 2026-12-12 on branch `chore/update-docs` (uncommitted: map view cleanup, GE/TE types, credit baskets, portal accounts, live curriculum reads, insert-only seeding, no-store catalog responses, program reset, course sharing and catalog export): frontend 568 Vitest tests, backend 809 passed / 8 skipped, typecheck, lint, build, ruff and invariant check clean. Portal pages and the basket panel checked in a browser at 375px and 1280px, light and dark, against a scratch SQLite backend; not yet checked against PostgreSQL.
- **Milestone:** Student planner shipped (Sprint 1). Sprint 2 (staff portal, MIS extraction engine, light redesign) is merged to `dev` and `main`, with both CI gates passing on 2026-12-06. It still needs live verification (section 3). Deadline **2026-12-31**.
- **Source of truth order:** the code, then `CLAUDE.md` / `agents.md`, then this file. The sprint plans in `plans/` are the original team plans. They are not maintained and are not authoritative; where they disagree with this file, this file wins.
- **Who delivered what in Sprint 2:** [`SPRINT_2_USER_STORIES.md`](SPRINT_2_USER_STORIES.md).

---

## 1. Settled Architecture (do not override)

- **Zero student auth.** Guest mode only; state lives in `localStorage` (store `courseflow-local-planner`, persisted `version: 2`). ADR-001 chose JSON export/import for moving plans between devices (see the gap in section 5).
- **Faculty-only auth (ADR-002, ADR-003).** Only the admin surface (`/auth/*`, `/courses/*`, `/baskets/*`, `/accounts/*`, `/extraction/*`) is authenticated. `/programs` and `/plans` stay public. Accounts come from environment variables, plus accounts administrators add in the portal (`staff_accounts`); all use bcrypt hashes, and environment accounts can't be changed from the portal. Sessions are stateless 60-minute JWTs, and there are no default credentials. Roles: `ADMIN` (shown as *Administrator*: everything, including baskets and accounts) and `FACULTY_REVIEWER` (shown as *Lecturer*: upload, review and commit syllabi, including setting a course's type).
- **Students read the live curriculum (ADR-003).** `/programs` serves programs, course types and credit baskets from PostgreSQL. The bundled JSON catalogs seed the database and are the fallback when a program is missing or the database is unreachable; the planner keeps the last live program in localStorage, shows the bundled catalog only on a first visit before the API answers, and refreshes when the student returns to the tab. Responses are `no-store`, and a bundled fallback is labelled (`X-Catalog-Source`) so the planner never keeps it as live. `seed_db.py` is insert-only and never overwrites staff edits.
- **Course types and baskets (ADR-003).** Types are `CORE`, `TECHNICAL_ELECTIVE`, `GENERAL_ELECTIVE`, `LAB` (`IS` electives are general, the rest technical). A capstone is a core course: migration `0006` turned existing `CAPSTONE` rows into `CORE`, and both catalog copies were updated to match. An extraction job saved before then asks the reviewer to choose the type again. A course counts toward at most one credit basket per program. Graduation needs the credit total and every basket.
- **One PostgreSQL instance** (pgvector), Alembic migrations on a single head: `0001_initial_curriculum_tables` -> `0002_course_updated_at` -> `0003_extraction_jobs_table` -> `0004_extraction_job_document` -> `0005_baskets_and_accounts` -> `0006_retire_capstone_type`. `backend/tests/test_migrations.py` enforces it.
- **Prerequisites are a recursive AST** (`AND`, `OR`, `COURSE`, `CREDIT_THRESHOLD`), depth <= 20, with the TS and Python evaluators kept behaviorally identical.
- **Multi-semester courses** are one entity with `creditDistribution`; never split codes.
- **Deterministic layout**, top-to-bottom: semesters stack vertically, up to 5 course columns per semester. The canvas keeps a finite `translateExtent`.
- **Course codes are immutable** and unique catalog-wide (the primary key, referenced by ASTs).
- **Extraction job states:** `PENDING` -> `PROCESSING` -> `EXTRACTED` -> `COMMITTED`, or `FAILED`.
- **Program JSON lives in two places** (`frontend/src/data/programs/`, `backend/data/programs/`) and must be changed together. It is seed data and the offline fallback, not the live source.
- **UI** follows `design-philosophy.md` (friendly, light, mobile-first). The Skyrim theme is retired.
- **Git:** feature branches into `dev` by PR, squash-merged, CI green. Never push to `main` or `dev` directly.

---

## 2. What Works Today (on `dev`)

### Student planner
Light, mobile-first design with an opt-in dark theme. Both programs (Computer Engineering, Electrical Engineering): 8-semester prerequisite graph, semester list and bottom sheet on phones, course search, elective selection (technical and general electives) with prerequisite warnings, credit basket requirements in the progress meter, several named plans per program, credit meters (18 to 24 per semester, 150 to graduate), multi-semester credit splitting, local persistence, PDF export.

### Backend
| Area | State |
| --- | --- |
| Public API | `GET /programs`, `GET /programs/{id}`, `POST /plans/validate` (read from PostgreSQL with JSON fallback; validation reports per-basket progress). |
| Catalog maintenance | `POST /catalog/{programId}/reset` (typed confirmation), `PUT /catalog/{programId}/courses/{courseId}` (share an existing course); `backend/scripts/export_catalog.py` writes the database back into both catalog files. Administrators only. |
| Baskets and accounts | `GET` / `POST /baskets`, `PUT` / `DELETE /baskets/{id}`; `GET` / `POST /accounts`, `DELETE /accounts/{username}`. Administrators only. |
| Auth | `POST /auth/login`, `/auth/refresh`, `GET /auth/me`; `AdminUser` / `StaffUser` guards. |
| Course admin | `GET /courses?programId=`, `GET /courses/{id}`, `POST /courses`, `PUT` / `PATCH /courses/{id}`, `PUT` / `DELETE /courses/{id}/prerequisites`, `PUT /courses/{id}/credit-distribution`. Credits 1 to 12, semester window, immutable codes, validated ASTs (no dangling, self or circular references). |
| Extraction API | `POST /extraction/upload` (PDF/DOCX, 15 MB, SHA256 dedup; keeps the file and the uploader), `GET /extraction/jobs?status=&limit=`, `GET /extraction/jobs/{id}`, `GET /extraction/jobs/{id}/document`, `POST /extraction/jobs/{id}/commit` (atomic). |
| Extraction pipeline | PDF/DOCX parser with OCR fallback, Gemini API client (`GeminiClient`, CF-232; request shape checked against Google's docs, bounded retries with backoff, scanned PDFs transcribed by Gemini when Tesseract is missing, 200,000-character cap), Instructor-validated extraction with per-field confidence, prerequisite-text to AST synthesizer, ingestion service. |
| CI | Quality Gate (typecheck, lint, tests, build, ruff, pytest, coverage, invariants) plus Security Gate (bandit, pip-audit, secret scan) and a PostgreSQL job. |

### Staff portal (`#/admin`)
Full-page staff sign-in; shell with role-filtered navigation (sidebar on desktop, bottom tabs on phones); overview with upload counts and recent uploads; Courses page for administrators (database catalog per program, search, edit details, type and prerequisites); Baskets page (create, edit and delete credit baskets per program); Accounts page (add administrator and lecturer accounts, remove ones added in the portal); syllabus uploads with a staging table that survives refresh; review workbench with document preview, editable fields, per-field confidence badges and a single "Commit to catalog" action. User guide: `docs/ADMIN_PORTAL_GUIDE.md`.

---

## 3. Remaining Work to Finish Sprint 2 (target: Dec 31)

| Item | Action |
| --- | --- |
| **CF-207** live smoke test | Set `GEMINI_API_KEY` / `GEMINI_MODEL`, run `python backend/scripts/smoke_extraction.py <mis.pdf>` on 3 to 5 real MIS sheets, then the full flow in Docker Compose (upload, review, commit to PostgreSQL). Record accuracy, latency and cost here. The model name and the `responseJsonSchema` field came from Google's docs and have not been called live. |
| **Visual QA** | No browser check of the new screens is recorded. Check every screen at 320px, 375px and desktop, for both programs and both themes, and run the `design-critic` agent. |
| **Deployment check** | CF-227 fixed backend routing in `backend/vercel.json`. Confirm `/api/health` and `/docs` answer on the live backend. |
| **Branch cleanup** | Delete `feature/cf-213-prerequisite-ast-editor`, `feature/cf-214-mis-upload-dropzone`, `feature/cf-224-admin-vitest-suite` and `feature/cf-221-ollama-runtime` (dropped) on GitHub. |

## 4. Decisions

- **Extraction uses the Gemini API, not a local model (decided 2026-12-01).** No GPU, model download or Ollama container. Syllabus text is sent to Google, so check the data-use terms of the plan behind the key (free tiers can differ from paid ones). Model names are set by `GEMINI_MODEL` with no default, because Google retires them.
- **Extraction runs from Docker Compose; Vercel is unverified (proposed).** Gemini removes the Ollama blocker, but the backend still processes uploads in a background task after the response (a serverless function may not finish it) and Vercel caps bodies at about 4.5 MB. Until tested, Vercel serves the student app's API and the course editor. *Confirm before documenting it as policy.*
- **Students read from the database (decided 2026-12-12, ADR-003).** Admin edits, course types and baskets reach students through `GET /programs`; the bundled JSON is seed data and the fallback. The export-to-JSON alternative was rejected.
- **No optimistic concurrency.** Two admins editing one course is last-write-wins. `updatedAt` could back a conflict check later.
- **Not built:** `DELETE /courses/{id}`, a "New course" action in the portal (new courses arrive by committing a reviewed syllabus), deleting a single course (reset the program instead), password reset or change for portal accounts (remove and re-add instead), a course counting toward more than one basket.

---

## 5. Known Gaps and Risks

- **No plan export/import button.** The store has `exportPlan` / `importPlan`, but no screen calls them, so students cannot move plans between devices (ADR-001).
- **Course details show made-up contact hours.** `ModuleDetailsDrawer` derives "Weekly contact hours" from credits and course type instead of the catalog's `contactHours`, so students see figures that are not in the catalog and staff edits to hours never appear.
- **Contact hours units:** seeded values are hours per semester, but the schema comment says weekly.
- **Real-world extraction quality is unmeasured** (Gemini accuracy on real syllabi, OCR on real scans, rate limits and cost of the chosen plan). See CF-207.
- **Shared courses:** 32 course IDs appear in both catalogs, and 17 have different `description` text. The database keeps one row per ID, so the seeder is last-writer-wins and an admin edit changes the course for both programs.
- **Two Vercel configurations:** the root `vercel.json` still has the catch-all rewrite that CF-227 removed from `backend/vercel.json`. A project deployed from the repository root is unverified.
- **Vercel body limit:** serverless request bodies cap at about 4.5 MB, so the 15 MB upload limit only holds on a non-serverless backend.
- **Gemini API assumptions:** the exact REST field names for structured output are inconsistent in Google's own docs (`responseJsonSchema` in SDK examples, a nested `responseFormat` in the REST example). The client uses the first; the request body is built in one function (`_request_body`) if the live call needs the other.
- **Stored documents on PostgreSQL:** CI verifies migration `0004` on PostgreSQL, but reading and writing the `bytea` column is only tested on SQLite.
- **Documents in the database:** uploads up to 15 MB are stored in `extraction_jobs.document`; watch database size on the free tier.
- **Completed and Retake states** can't be shown: the store has no completed or failed course data since `version: 2`. Adding them needs a store version bump and migration.
- **Small touch targets on the graph:** the elective toggle and edit icon inside a 240x84 node are below 44px. Fine on desktop; matters if the graph is used on phones.
- **The shipped catalog is mock data.** Replace it with the official catalog before launch (runbook: `docs/DEPLOYMENT.md`, "Replacing the mock catalog"), then run `export_catalog.py` so the bundled fallback is real.
- **Catalog JSON can drift from the database:** once staff edit in the portal, the two JSON files no longer match what students see. They only matter as seed data and as the fallback when the database is down, when students would briefly see the older catalog.
- **Student reads now hit the database:** one query per program load. The connect timeout is 5 seconds before falling back to JSON; watch free-tier connection limits.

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
