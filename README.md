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

## 2. Key Capabilities

### 🎓 Zero-Login Student Degree Planner (Local-First)
- **Zero Friction:** Immediate access to interactive degree roadmaps without registration, passwords, or login barriers.
- **8-Semester Banded Swimlanes:** Courses snap into deterministic semester columns ($X = (\text{semesterIndex} - 1) \times 280\text{px}$ for 1-indexed semesters) with optimized vertical ordering ($Y$) to minimize edge crossings.
- **Interactive Dependency Tracing:** Clicking or hovering a module isolates its entire upstream prerequisite chain and downstream unlocked electives while dimming unrelated graph elements.
- **Client-Side Persistence:** Planned electives, completed courses, and semester allocations persist automatically in the browser via `localStorage`. Plans can be exported and imported as portable JSON files.
- **Official PDF Export:** Exports the validated 8-semester schedule into a formatted academic planning sheet via `@react-pdf/renderer`.

### ⚙️ Rule & Constraint Validation Engine
- **Prerequisite Abstract Syntax Trees (AST):** Evaluates recursive boolean logic (`AND`, `OR`, `CREDIT_THRESHOLD`) dynamically against completed courses and total earned credits.
- **Credit Boundary Watchdogs:** Live calculation of per-semester credit sums, providing visual warnings if a student's workload drops below 18 credits or exceeds semester caps.
- **Spanning Capstone Support:** Supports multi-semester courses (e.g., 6-credit Final Year Projects) by splitting credit loads evenly across consecutive semesters without breaking node identity or primary keys.
- **Critical Path / Longest Path Highlighting:** Evaluates zero-slack dependency bottlenecks from 100-level prerequisites to graduation, visually flagging high-risk courses.

### 📄 Module Information Sheet (MIS) Ingestion & Feature Extraction
- **Automated Document Ingestion:** Drag-and-drop upload for raw syllabus PDFs and DOCXs.
- **Syllabus Parsing & Extraction:** OCR and language processing extract course codes, titles, credits, contact hours, and semester offerings.
- **Automated AST Rule Synthesis:** Converts natural-language prerequisite clauses into structured JSON boolean formulas.
- **Human-in-the-Loop Review:** Side-by-side interface for faculty data officers to review extracted metadata, adjust confidence-flagged items, and commit verified courses directly to the curriculum database.

### 🛡️ Faculty Admin Portal & Graph Integrity
- **Web-Based Content Editor:** Authenticated portal for academic committees to modify syllabus descriptions, credit distributions, and offerings directly on the canvas.
- **Algorithmic Cycle Detection ($O(V + E)$):** Employs Depth-First Search (DFS) with 3-color marking (White, Gray, Black) to intercept and reject circular prerequisite loops before administrative updates commit.
- **Topological Sort Scheduling:** Kahn’s algorithm computes and verifies valid linear semester sequences across all degree tracks.

### 🌐 Industry Roadmaps & AI Career Advisor (Phases 4 & 5)
- **Crowdsourced Alumni Insights:** Frictionless public submission for graduates to map industry roles, rate course relevance on a 1–5 scale, and share supplemental learning resources (certifications, textbooks, GitHub repositories).
- **Industry Relevance Heatmap:** Visual canvas overlay shading course nodes based on Bayesian-weighted industry relevance scores.
- **Graph-Constrained RAG Career Advisor:** Combines `pgvector` semantic syllabus retrieval with NetworkX topological pruning to recommend feasible elective trajectories and portfolio projects without violating prerequisite constraints.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React 18+, TypeScript, Vite | Strict mode (`"verbatimModuleSyntax": true`), fast modular HMR. |
| **Canvas & Graph Engine** | @xyflow/react (React Flow v12) | High-performance interactive node-link viewport and edge routing. |
| **Styling** | Tailwind CSS v4 | `@tailwindcss/vite` plugin, zero-config CSS-first design system. |
| **State Management** | Zustand (persist middleware) | Reactive graph state and zero-login local-first persistence via `localStorage`. |
| **Document Generation** | @react-pdf/renderer | Client-side reactive generation of exportable study plan PDFs. |
| **Backend API** | Python (FastAPI), Uvicorn | Async high-performance REST API with Pydantic validation and type sync. |
| **Faculty Authentication** | PyJWT, bcrypt | Stateless JWT sessions and salted password hashes for the faculty admin API only; students never log in. |
| **Primary Database** | PostgreSQL with pgvector | Unified ACID relational storage, `JSONB` for AST trees, and vector embeddings. |
| **Graph Mathematics Engine** | NetworkX & TypeScript | In-memory cycle detection, Kahn's topological sort, and critical path analysis. |
| **Document Ingestion** | pdfplumber, DocTR / Tesseract | Deterministic PDF tabular parsing with OCR fallback for scanned syllabi. |
| **LLM Extraction** | Gemini API + Instructor | Schema-constrained extraction converting syllabus text to course fields and AST JSON. |

---

## 4. Repository Architecture & Context Slicing

CourseFlow uses an agent-centric, context-sliced directory structure separating the frontend and backend applications cleanly:

```text
courseflow/
├── .github/workflows/ci.yml       # Automated Typecheck, Lint, Test & Build gate
├── docs/                          # Durable architectural documentation
│   ├── SYSTEM_STATE.md            # Living status, roadmap and settled decisions
│   ├── adr/                       # Architectural Decision Records (ADR-001, ADR-002)
│   └── ARCHITECTURE.md            # Master architecture & technical specification
├── backend/                       # Python FastAPI Backend Service
│   ├── CONTEXT.md
│   ├── app/                       # FastAPI application (main, core/security, api, models, schemas, services)
│   ├── alembic/                   # Database schema migrations
│   ├── tests/                     # Pytest suite
│   ├── scripts/                   # Database seed and startup scripts
│   └── requirements.txt
├── frontend/                      # React + TypeScript + Vite Web Application
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tsconfig.app.json
│   ├── tsconfig.node.json
│   └── src/
│       ├── types/                 # TypeScript contracts (Single Source of Truth)
│       │   ├── CONTEXT.md
│       │   └── curriculum.ts      # Course, PrerequisiteRule AST, DegreeProgram
│       ├── core/                  # Engine, graph math, and global state
│       │   ├── CONTEXT.md
│       │   ├── store.ts           # Zustand store (localStorage persistence)
│       │   ├── layout.ts          # 8-Semester swimlane coordinate calculator
│       │   └── algorithms/        # AST evaluator, cycle detection, critical path
│       ├── features/              # Isolated feature slices
│       │   ├── canvas/            # React Flow canvas, CourseNode, and Swimlanes
│       │   ├── planner/           # Credit counters, constraints, and PDF export
│       │   └── drawer/            # Slide-over course details panel
│       └── data/                  # Verified curriculum seed files
│           ├── CONTEXT.md
│           ├── mock_course.json   # Day-1 component development mock
│           └── programs/          # Standardized JSON curricula for degrees
├── CLAUDE.md / agents.md          # Operating rules for contributors and coding agents
├── design-philosophy.md           # UI design system
├── package.json                   # Root monorepo workspace orchestrator
└── README.md
```

---

## 5. Getting Started

### Prerequisites

- **Node.js:** v20.x or higher
- **npm:** v10.x or higher
- **Python:** v3.11 or higher
- **PostgreSQL / Docker**

### Quickstart: Run Everything (Backend + Frontend)

From the project root:

```powershell
# 1. Install dependencies
npm install

# 2. Launch both Backend & Frontend concurrently
npm start
```

- **Frontend Canvas:** Visit `http://localhost:5173`
- **Backend API Docs:** Visit `http://localhost:8000/docs`

### Running Services Independently

```powershell
# Run Frontend only (from root or frontend/)
npm run dev

# Run Backend only (from root or backend/)
npm run backend
# or: cd backend && python -m uvicorn app.main:app --reload --port 8000

# Start local PostgreSQL database
powershell -File backend/scripts/start_db.ps1

# Populate database from JSON curriculum files
cd backend && python scripts/seed_db.py
```

### Faculty Admin Login

Admin endpoints (`/api/v1/auth/*`, `/api/v1/courses/*`) need a faculty account. There are no default credentials; accounts come from environment variables:

```powershell
# 1. Generate a bcrypt hash (prompts for the password without echoing it)
python backend/scripts/hash_password.py

# 2. Put it in .env (single quotes: bcrypt hashes contain $)
#    ADMIN_USERNAME=admin
#    ADMIN_PASSWORD_HASH='<hash from step 1>'
#    SECRET_KEY=<long random string; the default is refused in production>

# 3. Apply schema migrations (adds courses.updated_at)
cd backend && python -m alembic upgrade head
#    A database created earlier by seed_db.py has no alembic_version table: run
#    `python -m alembic stamp 0001_initial_curriculum_tables` once before `upgrade head`.
```

Then `POST /api/v1/auth/login` with `{ "username", "password" }` returns a bearer token (60 minutes). See `docs/adr/ADR-002-faculty-admin-authentication.md`.

### Quality Verification

Before pushing code or opening a Pull Request, verify that all static checks pass:

```powershell
# Frontend verification
npm run typecheck
npm run lint
npm test
npm run build

# Backend verification
python -m ruff check backend/
python -m pytest backend/tests
```

---

## 6. Roadmap

Live status and the remaining task list are in [`docs/SYSTEM_STATE.md`](docs/SYSTEM_STATE.md); the product scope for later phases is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

- **Sprint 1 (complete):** zero-login student planner for Computer Engineering and Electrical Engineering, with the semester graph, credit validation, local persistence and PDF export. Docker stack, database schema and CI quality gates.
- **Sprint 2 (in progress, target 2026-12-31):** faculty admin portal (sign-in, course and prerequisite editing) and the MIS extraction engine (PDF/DOCX upload, Gemini extraction, human review, one-click commit). The backend and extraction pipeline are on `dev`; the prerequisite editor, upload page and review screen are still to land.
- **Later sprints:** alumni feedback and industry heatmap, graph-constrained career advisor, cohort analytics, advising agent. See `docs/ARCHITECTURE.md`.

---

## 7. License

This project is developed as an academic engineering software group project under the Faculty of Engineering. All rights reserved.
