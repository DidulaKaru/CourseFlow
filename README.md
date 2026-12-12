# CourseFlow

### Interactive Curriculum Dependency Graph Visualizer & Degree Progress Advisor

> Translating dense academic handbooks into a computable Directed Acyclic Graph (DAG) for engineering undergraduates and academic administrators.

---

## 1. The Big Picture: Academic Curricula as Build Systems

### The Core Problem

Engineering degree structures are heavily constrained, interdependent systems. A typical 4-year engineering curriculum contains:
- Strict multi-tiered prerequisites (e.g., `(EC101 AND EC102) OR EC105`).
- Mandatory co-requisites and credit thresholds (e.g., "Must have completed $\ge 30$ credits").
- Term credit caps and graduation minimums (e.g., minimum 18 credits/semester, 150 total credits).
- Two-semester spanning capstones that split credits across terms.

Traditionally, universities publish these requirements as static tables or multi-page PDF handbooks. When students drop or fail a course, they cannot calculate the transitive ripple effects on their future semesters. This results in unexpected graduation delays, overloaded semesters, and administrative bottlenecks.

### The CourseFlow Solution

CourseFlow formalizes curriculum planning by treating an academic degree program as a software build system (analogous to Make, Cargo, or Webpack) operating over a Directed Acyclic Graph (DAG):

```text
[Circuits I] ──────────► [Signals & Systems] ───► [DSP] ───► (Graduation)
                               ▲
[Calculus II] ─────────────────┘
```

- **Courses are Build Targets:** Each course is an intermediate compilation artifact.
- **Prerequisites are Build Dependencies:** Strict directed edges ($u \rightarrow v$) that must resolve before downstream targets can compile.
- **Semesters are Execution Windows:** Discrete time-slices ($S_1, S_2, \dots, S_8$) bounded by minimum and maximum credit thresholds.
- **Graduation is the Root Target:** Resolving the entire transitive dependency graph without cycles or constraint violations completes the degree.

---

## 2. What CourseFlow Does Today

Two programs ship: Computer Engineering and Electrical Engineering.

### Student planner (no login)
- **Mobile-first:** a semester-by-semester list on phones, an interactive prerequisite graph on larger screens, and an opt-in dark theme.
- **Prerequisite tracing:** selecting a course highlights what it needs and what it unlocks.
- **Elective planning:** add or remove electives, keep several named plans per program, and see which courses are still locked and why.
- **Credit checks:** per-semester totals (18 to 24 credits is a good load) and progress towards 150 credits. Multi-semester courses split their credits across terms.
- **Local persistence:** plans are saved in the browser with `localStorage`.
- **PDF export:** a printable study plan generated in the browser.

### Staff portal (`#/admin`)
- **Course editing:** administrators edit course details and build prerequisite rules visually. Rules that would create a circular dependency are rejected.
- **Syllabus ingestion:** upload Module Information Sheets (PDF or DOCX), which are read with OCR fallback and extracted with the Gemini API.
- **Human review:** the document sits beside the extracted fields with a confidence badge on each; nothing enters the catalog until a person commits it.

See [`docs/ADMIN_PORTAL_GUIDE.md`](docs/ADMIN_PORTAL_GUIDE.md). Extraction accuracy has not yet been measured on real documents, and staff edits are not yet visible to students.

### Planned, not built
- Critical path analysis and topological semester scheduling.
- Alumni feedback, an industry relevance heatmap and a graph-constrained career advisor.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript 6, Vite 8 | Strict mode (`"verbatimModuleSyntax": true`). |
| **Graph** | @xyflow/react (React Flow v12) | Interactive prerequisite graph. |
| **Styling** | Tailwind CSS v4 | Token-based design system (`design-philosophy.md`). |
| **State** | Zustand (persist middleware) | Local-first planner state in `localStorage`. |
| **PDF export** | @react-pdf/renderer | Client-side study plan documents. |
| **Backend API** | Python, FastAPI, Pydantic v2 | REST API with generated TypeScript types. |
| **Staff authentication** | PyJWT, bcrypt | Stateless sessions for staff only; students never log in. |
| **Database** | PostgreSQL 16 (pgvector image), SQLAlchemy, Alembic | Relational storage with `JSONB` prerequisite trees. |
| **Document ingestion** | pdfplumber, Tesseract | PDF and DOCX parsing with OCR fallback. |
| **LLM extraction** | Gemini API + Instructor | Schema-constrained course fields and prerequisite rules. |
| **Tests and linting** | Vitest, pytest, oxlint, ruff | Run locally and in CI. |

---

## 4. Repository Layout

```text
courseflow/
├── .github/workflows/           # ci.yml (quality gate), security.yml (security gate)
├── docs/                        # SYSTEM_STATE, ARCHITECTURE, DEPLOYMENT, ADMIN_PORTAL_GUIDE, adr/
├── backend/                     # FastAPI service
│   ├── CONTEXT.md
│   ├── app/                     # main, core, api, models, schemas, services
│   ├── alembic/                 # database migrations
│   ├── data/programs/           # copy of the catalogs for deployment
│   ├── scripts/                 # seed, password hash, OpenAPI export, extraction smoke test
│   └── tests/
├── frontend/src/                # React application
│   ├── core/                    # layout, planner store, AST evaluator, API client, routing, theme
│   ├── data/                    # program catalogs and loader
│   ├── features/                # canvas, drawer, planner, admin, mis, common
│   └── types/                   # curriculum.ts (source of truth), api.ts (generated)
├── scripts/                     # repository invariant and secret checks
├── CLAUDE.md / agents.md        # operating rules for contributors and coding agents
├── design-philosophy.md         # UI design system
└── docker-compose.yml           # database, backend and frontend
```

---

## 5. Getting Started

### Prerequisites

- **Node.js** 20 or higher and **npm** 10 or higher
- **Python** 3.11 or higher
- **Docker** (or a local PostgreSQL) for the staff features. The student planner needs no database.

### Quickstart

From the project root:

```powershell
npm install
pip install -r backend/requirements.txt
npm start                 # backend on :8000 and frontend on :5173
```

- **App:** `http://localhost:5173`
- **API docs:** `http://localhost:8000/docs`

Or run the whole stack in containers with `docker compose up`.

### Running services independently

```powershell
npm run dev               # frontend only
npm run backend           # backend only
docker compose up db      # PostgreSQL only
```

### Database and staff login

There are no default credentials; staff accounts come from environment variables.

```powershell
# 1. Create the schema and load the catalogs
cd backend
python -m alembic upgrade head
python scripts/seed_db.py
cd ..

# 2. Generate a bcrypt hash (prompts without echoing the password)
python backend/scripts/hash_password.py

# 3. Put these in .env (single quotes: bcrypt hashes contain $)
#    ADMIN_USERNAME=admin
#    ADMIN_PASSWORD_HASH='<hash from step 2>'
#    SECRET_KEY=<long random string>
```

A database created earlier by `seed_db.py` alone has no Alembic version: run `python -m alembic stamp 0001_initial_curriculum_tables` once before `upgrade head`.

Extraction also needs `GEMINI_API_KEY` and `GEMINI_MODEL`. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Quality verification

Run these before opening a pull request:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
python -m ruff check backend/
python -m pytest backend/tests
python scripts/check_invariants.py
```

---

## 6. Roadmap

Live status and remaining work are in [`docs/SYSTEM_STATE.md`](docs/SYSTEM_STATE.md); later phases are described in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

- **Sprint 1 (complete):** zero-login student planner for both programs, Docker stack, database schema and CI.
- **Sprint 2 (merged; live verification outstanding):** staff portal and syllabus extraction. See [`docs/SPRINT_2_USER_STORIES.md`](docs/SPRINT_2_USER_STORIES.md).
- **Later sprints:** alumni feedback and industry heatmap, career advisor, cohort analytics, advising agent.

---

## 7. License

This project is developed as an academic engineering software group project under the Faculty of Engineering. All rights reserved.
