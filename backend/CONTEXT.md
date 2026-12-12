# Backend Architecture & Service Slices

## 1. Domain Scope & Invariants
- **FastAPI Core (`app/`):** Async Python REST API delivering curriculum graph datasets, constraint validation, and document parsing endpoints.
- **Contract-First Synchronization:** Backend Pydantic models in `app/schemas/` must mirror `src/types/curriculum.ts` 1:1 using camelCase aliases (`to_camel`).
- **OpenAPI Type Generation:** TypeScript definitions are synchronized via `npm --workspace=frontend run generate-types`, which invokes `openapi-typescript http://localhost:8000/openapi.json -o src/types/api.ts`.
- **Database Boundary:** Single PostgreSQL instance with `pgvector` extension for semantic syllabus search. No dual databases.
- **Authentication Boundary (ADR-002):** Only the faculty admin routes (`/auth`, `/courses`, `/extraction`) are authenticated. `/programs` and `/plans` are public. Student-facing reads (`/programs`) come from PostgreSQL with the bundled JSON catalogs as fallback (ADR-003).

## 2. Directory Structure & Key Modules
```text
backend/
├── app/
│   ├── main.py                    # FastAPI application initialization & router mounting
│   ├── core/                      # Application settings & algorithmic engines
│   │   ├── config.py              # Pydantic BaseSettings (CORS, paths, constraints)
│   │   ├── ast_evaluator.py       # Recursive boolean AST prerequisite evaluator
│   │   └── security.py            # bcrypt hashing, staff account registry, JWT issue/verify (CF-201)
│   ├── schemas/                   # Pydantic DTOs & data contracts
│   │   ├── curriculum.py          # Course, PrerequisiteRule AST, DegreeProgram
│   │   ├── plans.py               # PlanValidationRequest, PlanValidationResponse
│   │   ├── auth.py                # LoginRequest, TokenResponse, AuthenticatedUser, UserRole (CF-201)
│   │   ├── extraction.py          # Structured extraction DTOs (CF-233)
│   │   └── extraction_jobs.py     # Job API request/response models (CF-204)
│   ├── api/
│   │   ├── deps.py                # Auth guards: CurrentUser / AdminUser / StaffUser (CF-201)
│   │   └── v1/                    # API v1 endpoint routers
│   │       ├── api.py             # Router aggregator: /auth, /courses, /extraction, /programs, /plans
│   │       └── endpoints/
│   │           ├── auth.py        # POST /auth/login, POST /auth/refresh, GET /auth/me
│   │           ├── courses.py     # Course reads, create/update, prerequisites, distribution (ADMIN only)
│   │           ├── extraction.py  # Upload, job list/status/document, commit (ADMIN or FACULTY_REVIEWER)
│   │           ├── programs.py    # GET /api/programs, GET /api/programs/{id}
│   │           └── plans.py       # POST /api/plans/validate
│   ├── services/
│   │   ├── course_service.py      # Course create/replace/patch rules + transactions (CF-202)
│   │   ├── extraction_service.py  # MIS job lifecycle and pipeline dependency (CF-204)
│   │   ├── extraction_contract.py # ExtractionError, ExtractionResult, ExtractionPipeline
│   │   ├── pdf_parser.py          # PDF/DOCX text, sections, contact hours (CF-231; docx_parser.py, ocr_service.py)
│   │   ├── llm_client.py          # LLMClient protocol + GeminiClient (CF-232; extraction_prompts.py)
│   │   ├── extractor.py           # SyllabusPipeline + confidence scores (CF-233; structured_output.py)
│   │   ├── ast_synthesizer.py     # Prerequisite wording -> AST (CF-234; course_codes.py)
│   │   └── ingestion_service.py   # Atomic commit of a reviewed course (CF-235)
│   └── models/                    # SQLAlchemy database ORM models
├── alembic/versions/              # 0001_initial_curriculum_tables -> 0002_course_updated_at -> 0003_extraction_jobs_table
│                                  #   -> 0004_extraction_job_document (single chain)
├── tests/                         # Pytest suite on in-memory SQLite; the PostgreSQL tests need CF_TEST_POSTGRES_URL
│   ├── conftest.py                # Shared fixtures: client, db_client, admin_headers, reviewer_headers
│   ├── test_auth.py, test_courses.py, test_course_prerequisites.py, test_admin_read_access.py
│   ├── test_extraction*.py, test_pdf_parser.py, test_extractor.py, test_ast_synthesizer.py,
│   │   test_llm_client.py, test_ingestion_*.py, test_syllabus_fixtures.py, test_smoke_extraction.py
│   ├── test_migrations.py, test_postgres_integration.py, test_database.py
│   └── test_guardrails.py, test_ci_workflow.py, test_precommit_config.py, test_security_gates.py, ...
├── scripts/
│   ├── export_openapi.py          # Standalone OpenAPI schema exporter
│   ├── seed_db.py                 # Idempotent catalog seeder
│   ├── hash_password.py           # bcrypt hashes for ADMIN/REVIEWER_PASSWORD_HASH
│   └── smoke_extraction.py        # Live Gemini extraction of one file (CF-207)
├── data/programs/                 # Copy of the frontend catalogs
├── main.py, vercel.json           # Vercel entrypoint; keep vercel.json free of rewrites (CF-227)
└── requirements.txt               # Python dependencies
```

## 3. Endpoints & Core Engines Implemented
- **CF-101 (Schemas & Invariants):** Canonical Pydantic schemas in `schemas/curriculum.py` (`DegreeProgram`, `Course`, `PrerequisiteRule`, `CreditDistribution`).
- **CF-103 (AST Prerequisite Engine):** Recursive boolean evaluator in `core/ast_evaluator.py` evaluating compound rules with diagnostics.
- **CF-105 (Degree Metadata & Plan Validation Endpoints):**
  - `GET /api/programs` & `GET /api/v1/programs`: Returns high-level summaries (`DegreeProgramSummary`) for all active degree programs (`computer-eng`, `electrical-eng`).
  - `GET /api/programs/{id}` & `GET /api/v1/programs/{id}`: Returns complete 8-semester curriculum DAG (`DegreeProgram`) with courses, multi-semester capstone splits, and prerequisite ASTs. Returns 404 for unknown IDs.
  - `POST /api/plans/validate` & `POST /api/v1/plans/validate`: Backend validation service for semester credit totals ($\ge 18$ credits warning), term caps ($\le 24$ credits), 150-credit graduation requirement, and prerequisite AST satisfiability.

- **CF-201 (Faculty Admin Authentication):** Stateless JWT (PyJWT, HS256) auth for faculty only; students stay unauthenticated (ADR-001).
  - `POST /api/v1/auth/login` (JSON `{username, password}` → `{accessToken, tokenType, expiresIn, user}`), `POST /api/v1/auth/refresh` (needs a still-valid token), `GET /api/v1/auth/me`. Also mounted under `/api`.
  - **Accounts come from environment** (`ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`, `REVIEWER_USERNAME`/`REVIEWER_PASSWORD_HASH`) **and from `staff_accounts`**, which administrators manage through `/accounts` (`services/account_service.py`, ADR-003). `find_staff_account(db, username)` checks the environment first. Environment accounts can't be created over or removed through the API, and an administrator can't remove their own account. There are no default credentials. Create hashes with `python backend/scripts/hash_password.py`.
  - **Guards** (`app/api/deps.py`): `CurrentUser` (any session), `AdminUser` (role `ADMIN`: course/prerequisite mutations), `StaffUser` (`ADMIN` or `FACULTY_REVIEWER`: extraction upload/review/commit). Missing/invalid/expired token → 401 with `WWW-Authenticate: Bearer`; wrong role → 403. Use them as `def handler(user: AdminUser)`.
  - **Invariants:** the role is always read from configuration, never from the token; removing an account revokes its live tokens; `SECRET_KEY` left at its default is refused when `ENVIRONMENT` is `production`/`staging` or on Vercel. Never attach a guard to `/programs` or `/plans`.
  - Uses `bcrypt` directly (not `passlib`, which is unmaintained and breaks on bcrypt 5).

- **CF-202 (Admin Course Editing):** `POST /api/v1/courses`, `PUT /api/v1/courses/{id}`, `PATCH /api/v1/courses/{id}`; the whole router requires `ADMIN`, so routes added later are protected by default. Responses use `{ success: true, data: AdminCourse }` (`AdminCourse` = `Course` + `updatedAt`).
  - **Rules:** credits 1 to 12; semester 1 to 8 and within every owning program's semester count; the course code is immutable (409) and unique catalog-wide (409 on create); corequisites must exist and not be self; titles are trimmed; unknown request fields are rejected (422) so prerequisite edits are never silently dropped.
  - **Credit distribution:** single-semester courses derive it from `totalCredits` and `recommendedSemester`; multi-semester courses must send a `creditDistribution` (consecutive from the start semester, summing to `totalCredits`) whenever credits, duration or start change.
  - **Persistence:** one transaction per request (rollback on any failure); `courses.updated_at` (migration `0002_course_updated_at`) is set on every mutation, including child-row-only changes. Prerequisite ASTs are untouched by these routes (see CF-203).
  - **Tests** run on in-memory SQLite via the `db_client`, `admin_headers` and `reviewer_headers` fixtures in `tests/conftest.py`.

- **CF-203 (Prerequisite & Credit-Distribution Persistence):** `PUT /api/v1/courses/{id}/prerequisites` (body is the `PrerequisiteRule` AST), `DELETE /api/v1/courses/{id}/prerequisites` (clears the rule) and `PUT /api/v1/courses/{id}/credit-distribution` (body is an array of `CreditDistribution`); same `ADMIN` router guard and `AdminCourse` envelope.
  - **Validation:** depth <= 20, empty `AND` / `OR`, unknown or self `courseId` and indirect cycles are rejected with 422; `core/ast_evaluator.py::find_rule_issues` is the shared, importable validator. Credit distribution reuses `check_distribution`.
  - **Persistence:** `courses.prerequisite_rule` and the `prerequisite_rules` table are written together and `updated_at` is bumped. `main.py` sets `separate_input_output_schemas=False` to keep single OpenAPI schema names.

- **CF-208 (Admin reads, stored documents):**
  - `GET /api/v1/courses?programId=<id>` -> `{ success, data: AdminCourse[] }` and `GET /api/v1/courses/{id}` -> `{ success, data: AdminCourse }`, read from PostgreSQL (so they include admin edits), ordered by `recommendedSemester` then `id`; 404 for an unknown program or course; all courses without `programId`. ADMIN only (router guard).
  - Uploads keep their bytes in `extraction_jobs.document` (migration `0004_extraction_job_document`, also `uploaded_by` / `committed_by`). The column is deferred and never serialized: `ExtractionJob` exposes `hasDocument`, `uploadedBy` and `committedBy`. Re-uploading identical bytes attaches the file to a job stored before CF-208.
  - `GET /api/v1/extraction/jobs?status=<ExtractionJobStatus>&limit=<1..200, default 50>` -> `{ success, data: ExtractionJob[] }` newest first (`createdAt` desc, then `id`).
  - `GET /api/v1/extraction/jobs/{id}/document` -> the original file inline (`Content-Type` from the job, sanitized `Content-Disposition` with RFC 5987 `filename*` for non-ASCII names, `nosniff`, `Cache-Control: private, no-store`); 404 if the job is unknown or has no stored document. Both extraction reads accept `ADMIN` and `FACULTY_REVIEWER`.

- **CF-231 to CF-235 (MIS Extraction Pipeline):** `parse_document` -> `generate_structured` -> `build_course` -> `synthesize_prerequisite`, run by `SyllabusPipeline` in the CF-204 background task.
  - **Seams:** override `get_extraction_pipeline` (whole pipeline) or `get_llm_client` (language model only) in `app.dependency_overrides`. `conftest.py` blanks `GEMINI_API_KEY` and `GEMINI_MODEL`, so tests never reach the Gemini API. `tests/document_factory.py` builds PDF and DOCX fixtures.
  - **Invariants:** expected failures raise `ExtractionError` with a message faculty can read; pdfplumber, pytesseract, instructor and openai are imported lazily because the Vercel function does not install them; uploaded text is untrusted (delimited in prompts, never passed through Instructor's Jinja `context`); prerequisite trees are validated by `find_rule_issues`; catalog rules stay in `course_service`.
  - **Confidence:** 0.0 to 1.0 per `extractedData` field; a value stated by the document and confirmed by the model scores 0.9 or more, an unsupported one scores below 0.7.

## 4. Operational Commands
- Start dev server: `uvicorn app.main:app --reload --port 8000` (run from `backend/`)
- Run tests: `pytest backend/tests`
- Apply migrations: `python -m alembic upgrade head` (from `backend/`; an old `seed_db.py`-only database needs `python -m alembic stamp 0001_initial_curriculum_tables` first)
- Generate a faculty password hash: `python backend/scripts/hash_password.py`
- Regenerate frontend API types (backend running on :8000): `npm --workspace=frontend run generate-types`. Without a server: `python backend/scripts/export_openapi.py <tmp>/openapi.json` then `npx --workspace=frontend openapi-typescript <tmp>/openapi.json -o src/types/api.ts`
- Run linter: `ruff check backend/`
- Export OpenAPI schema: `python scripts/export_openapi.py`
