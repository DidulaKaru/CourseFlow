# CourseFlow: Master Architecture & Technical Specification
### Curriculum Dependency Graph Visualizer, Degree Progress Advisor & Intelligent Career Roadmap Engine

---

## 1. Executive Summary & Core Abstraction

### 1.1 Project Vision & Problem Statement
Engineering degree structures are dense, tightly coupled systems constrained by multi-tiered prerequisites, mandatory co-requisites, semester availability windows, and strict credit bounds (minimum 18 credits per semester, 150 total credits to graduate). Currently, academic handbooks and syllabus sheets are distributed as static tables or disconnected PDFs. When a student drops, fails, or defers a single foundational module, calculating the cascading ripple effects across future semesters is an error-prone, manual task. Students face unexpected graduation delays, while academic committees lack automated visibility into systemic course bottlenecks that delay entire cohorts.

CourseFlow solves this by modeling an engineering curriculum as an interactive Directed Acyclic Graph (DAG) paired with an automated constraint engine, a syllabus feature extraction pipeline, and a graph-constrained career recommendation system.

### 1.2 The Core Mental Model: Academic Degree as a Software Build System
CourseFlow abstracts academic degree progression directly to a modern modular software build system (such as Make, Cargo, or Webpack):

* **Courses are Build Targets / Compilation Artifacts:** Intermediate deliverables that must be completed.
* **Prerequisites are Build Dependencies:** Strict directed edges that must be successfully compiled before downstream targets can begin.
* **Semesters are Discrete Execution Windows:** Sequential time-slices (Semesters 1 through 8) with strict capacity bounds (18 to 24 credits per window).
* **Failing / Dropping a Module is a Failed Build Artifact:** Halts compilation of all downstream dependents in the transitive closure, introducing cascade delays to the terminal build target.
* **Graduation is the Root Target:** Successfully resolving and compiling the full dependency graph without cycles, prerequisite failures, or credit boundary violations.

---

## 2. Definitive Technology Stack & Comprehensive Justifications

CourseFlow avoids generic PERN/MERN stack templates in favor of a domain-optimized architecture balancing graph theory, machine learning, and rapid client interactivity.

### 2.1 Technology Stack Matrix

| Layer | Selected Technology | Functional Role & Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React 19, TypeScript 6 | Strict mode (`"verbatimModuleSyntax": true`), Vite bundling engine. |
| **Styling Engine** | Tailwind CSS v4 | `@tailwindcss/vite` plugin, zero-config CSS-first styling runtime. |
| **Canvas Engine** | `@xyflow/react` | React Flow v12 for high-performance node-link graph rendering. |
| **Client State** | Zustand | Local-first state management with persist middleware for `localStorage`. |
| **Backend API** | Python (FastAPI) | High-performance async server running under Uvicorn/Starlette. |
| **Type Synchronization** | `openapi-typescript` | Auto-generates client TypeScript interfaces directly from Pydantic models. |
| **Faculty Authentication** | PyJWT, bcrypt | Stateless JWT bearer sessions and salted password hashes for the admin API (students stay unauthenticated, ADR-001/ADR-002). |
| **Primary Database** | PostgreSQL 16 | `JSONB` for AST trees. The `pgvector` image is used; embeddings are planned. |
| **Graph Logic** | Python and TypeScript | Mirrored prerequisite evaluators and cycle rejection. NetworkX analysis is planned. |
| **Document Ingestion** | pdfplumber, Tesseract | Deterministic PDF tabular parsing with OCR fallback for scans. |
| **Language Model** | Gemini API (`GEMINI_MODEL`) | Hosted model called over REST with a JSON-schema-constrained answer. |
| **Structured LLM Extraction** | Instructor (Python) | Pydantic validation of the model's answer, re-asking with the errors when a rule fails. |
| **Document Generation** | `@react-pdf/renderer` | Client-side reactive PDF generation for student study plans. |

### 2.2 Deep Dive: PostgreSQL vs. Neo4j (Graph Database)

While academic curricula represent Directed Acyclic Graphs, using a dedicated graph database (e.g., Neo4j) introduces major architectural drawbacks compared to PostgreSQL + in-memory graph libraries:

1. **The Scale Reality:** Across 5 engineering degree programs, the entire faculty catalog consists of approximately $\sim 200$ courses (nodes) and $\sim 500$ prerequisite relationships (edges). The total dataset is $\sim 350\text{ KB}$ in memory. Neo4j is engineered for graphs with hundreds of millions of nodes; deploying a dedicated Neo4j cluster for 200 nodes introduces unnecessary operational overhead.
2. **The Boolean AST Propositional Logic Mismatch:** University prerequisites are not simple binary relationships (`CourseA -> CourseB`). They are propositional boolean formulas: 
   $$\text{(EC101 AND EC102) OR (EC105 AND Credits } \ge 30\text{)}$$
   In a property graph like Neo4j, modeling this requires decomposing logic into artificial operator proxy nodes (`(:AndGate)`, `(:OrGate)`), making Cypher traversals deeply convoluted. In PostgreSQL, this recursive tree is stored in a single `JSONB` column and evaluated in memory.
3. **Sub-Millisecond Client Interactivity vs. Network Latency:** Students interacting with the canvas require instantaneous visual feedback on hover and click. Traversing a 200-node graph directly in the browser's JavaScript runtime or backend memory takes $< 2\text{ ms}$. Querying Neo4j over the Bolt protocol introduces $50\text{--}150\text{ ms}$ of network latency per interaction.
4. **Unified ACID & Vector Storage:** PostgreSQL provides unified storage for relational entities (courses, terms), document trees (ASTs in JSONB), and semantic vector embeddings (via pgvector) in one single database engine, avoiding distributed synchronization bugs.
5. **Academic Viva Justification:** If questioned by academic examiners, the team defends this decision rigorously:
   > *"We analyzed Neo4j, but determined that university prerequisites are recursive propositional boolean trees (Abstract Syntax Trees) rather than simple binary edges. Decomposing ASTs into property graph nodes creates excessive query overhead. Because our entire faculty dataset is ~200 nodes, executing in-memory graph traversals in Python and client-side TypeScript keeps interaction immediate, while PostgreSQL with pgvector unifies vector embeddings and relational entities without dual-database synchronization overhead."*

---

## 3. Algorithmic Specifications & Mathematical Mechanics

### 3.1 Recursive Boolean Prerequisite Abstract Syntax Tree (AST)
Prerequisites are represented as an Abstract Syntax Tree with recursive node evaluation:
* **Node Types:** `AND`, `OR`, `COURSE`, `CREDIT_THRESHOLD`.
* **Evaluation Signature:** 
  ```typescript
  evaluate(rule: PrerequisiteRule, completedCourses: Set<string>, earnedCredits: number) => boolean
  ```
* Evaluates dynamically against the student's passed modules and total earned credits.

### 3.2 Cycle Rejection (implemented)
Saving a prerequisite rule runs a breadth-first search from each newly required course through the stored requirements (`_find_dependency_cycle` in `services/course_service.py`). If any of them already leads back to the course being edited, the request is rejected with the offending path. Unknown courses, self-references and nesting deeper than 20 levels are rejected too.

### 3.3 Topological Sorting (planned)
Not built. Kahn's indegree reduction $O(V+E)$ would resolve valid term sequences:
1. Compute the indegree for all vertices in the active degree sub-graph.
2. Maintain a queue of vertices with $\text{indegree} = 0$.
3. Dequeue vertex $u$, allocate it to the earliest valid semester matching offering windows.
4. Decrement indegree for all adjacent descendant vertices $(u, v) \in E$.
5. If a descendant reaches $\text{indegree} = 0$, enqueue it.

### 3.4 Longest Path / Critical Path Analysis (planned)
Not built. On a topologically sorted DAG, the longest path between foundational courses and graduation defines the minimum number of semesters. Dynamic programming relaxation would calculate path length $L(u)$:

$$L(u) = \text{duration}(u) + \max_{(u,v) \in E} L(v)$$

Courses on the critical path have a slack of 0: failing one delays graduation by at least one semester.

### 3.5 Deterministic Top-to-Bottom Layout (implemented)
Rather than relying on force-directed algorithms (`core/layout.ts`):
* **Semesters stack vertically.** Each semester has a header row followed by its course rows, so $Y$ increases with the semester.
* **Up to 5 column slots per row** (course node $240 \times 110\text{px}$). Extra courses wrap to another row within the same semester.
* **Ordering:** by course type, then by a barycentre heuristic that places a course under its prerequisites, then by code.
* The camera is clamped to the graph with a finite `translateExtent`.

---

## 4. Specialized Subsystem Architectures

### 4.1 Module Information Sheet (MIS) Ingestion & LLM Extraction
1. **Document Ingestion:** Faculty data officers upload syllabus PDFs/DOCXs.
2. **Text Parsing:** `pdfplumber` extracts native text, contact hour grids, and tabular layouts deterministically. DOCX files are parsed too. Scanned pages fall back to `pytesseract`, or to Gemini transcription when Tesseract is not installed.
3. **Schema-Constrained Extraction:**
   * **Hosted language model:** the Gemini API (`GeminiClient` in `services/llm_client.py`), called with the Pydantic model's JSON schema so the answer is JSON in the expected shape. The client sits behind the `LLMClient` protocol, so tests use a mock and the provider can change without touching the pipeline.
   * **Pydantic validation via Instructor:** validates every answer and, when a rule the schema cannot express fails, asks again with the validation errors (up to 2 retries).
   * Automatically parses natural-language prerequisite text (e.g., *"Must have passed Signals I and either Math I or Math II with 30 credits"*) into recursive AST JSON.
   * **Multi-Semester Module Detection:** Automatically splits year-long courses into `creditDistribution` arrays.
4. **Human-in-the-Loop Review Dashboard:** Side-by-side split screen showing original PDF preview on the left and parsed editable form fields with confidence scores on the right. One-click commit writes data to PostgreSQL in a single transaction. The uploaded file is kept with the job.

### 4.2 Frictionless Alumni Intelligence & Bayesian Rating Aggregator (Sprint 3)
1. **Zero-Login Public Submission:**
   * Alumni contribute career insights without registration friction.
   * **Fields:** Current Job Title, Engineering Discipline, Graduation Year, 1–5 Course Relevance Ratings, Qualitative Reviews, and Recommended Learning Resources (Books, Certifications, GitHub Repositories).
   * **Spam Guard:** University email domain verification or public LinkedIn $\text{URL} + \text{IP}$ rate limiting.
2. **Bayesian Weighted Average Rating:**
   To prevent courses with only 1 or 2 reviews from skewing ratings:

   $$S = \frac{C \cdot m + \sum_{i=1}^{n} r_i}{C + n}$$

   Where $C = 5$ (confidence threshold), $m = 3.0$ (prior faculty mean rating), and $n = \text{number of alumni reviews}$. Powers the Industry Heatmap canvas overlay.

### 4.3 Graph-Constrained RAG Career Advisor (Sprint 4)
Standard RAG fails in academic advising because vector similarity does not understand prerequisite topology. CourseFlow implements Graph-Constrained RAG:
1. **Semantic Candidate Retrieval:** `pgvector` retrieves the top 15 modules with highest cosine similarity to the student's target career (e.g., "Autonomous Robotics Engineer").
2. **Topological Graph Pruning (NetworkX):**
   * Evaluates reachability against the student's completed courses.
   * Verifies prerequisite feasibility and semester offering terms (Fall vs. Spring).
   * Validates that elective recommendations do not violate semester credit caps (18 to 24 credits).
   * Prunes unreachable electives or automatically inserts mandatory upstream prerequisite chains.
3. **Synthesis & Interactive Path Highlighting:** The LLM synthesizes an actionable semester-by-semester path with alumni-recommended books and projects, while the frontend highlights the recommended path on the interactive canvas.

### 4.4 Degree Generalization: The Hierarchical Credit Bucket Model
To generalize CourseFlow beyond engineering to any degree program (including Major/Minor tracks and free electives), requirements are modeled as orthogonal constraint buckets:
* `RequirementBucket`: `min_credits`, `max_credits`, `is_mandatory`, `bucket_type` (Core, Major Specialization, Minor, General Elective, Technical Elective).
* Verification checks that $\text{total credits} \ge 150$, each bucket meets its minimum credit threshold, and the selected sub-graph is acyclic.

### 4.5 Faculty Admin Authentication & Course Administration
1. **Faculty-only authentication (ADR-002):** `POST /api/v1/auth/login` exchanges credentials for a signed JWT (HS256, 60-minute expiry); `POST /auth/refresh` extends a still-valid session; `GET /auth/me` returns `{ username, role, permissions }`. Accounts come from environment variables (`ADMIN_*`, `REVIEWER_*`) and from the `staff_accounts` table that administrators manage through `/api/v1/accounts` (ADR-003); all use bcrypt hashes, environment accounts take precedence, and there are no default credentials.
2. **Roles and guards:** `ADMIN` can edit courses and prerequisites; `FACULTY_REVIEWER` can upload, review and commit extractions. Routes declare `AdminUser` / `StaffUser` dependencies (`app/api/deps.py`): missing or invalid token returns 401, wrong role returns 403. The role is always read from configuration, never trusted from the token. Student routes (`/programs`, `/plans`) have no guard.
3. **Course administration API:** `GET /api/v1/courses` and `/{id}`, `POST /api/v1/courses`, `PUT` and `PATCH /api/v1/courses/{id}`, `PUT` / `DELETE .../prerequisites` and `PUT .../credit-distribution` return `{ success: true, data: AdminCourse }` (`AdminCourse` is `Course` plus `updatedAt`). Rules live in `app/services/course_service.py`: credits 1 to 12, semester 1 to 8 and within the owning programs' semester count, immutable catalog-unique course codes, valid corequisites, and credit distributions that sum to `totalCredits` and run consecutively from the start semester. Each request is one transaction and bumps `courses.updated_at`.
4. **Extraction job lifecycle:** `PENDING` -> `PROCESSING` -> `EXTRACTED` -> `COMMITTED`, or `FAILED`.
5. **Staff portal:** the frontend serves it under `#/admin` (`features/admin`, `features/mis`); see `ADMIN_PORTAL_GUIDE.md`.
6. **Live curriculum (ADR-003):** `GET /programs` reads programs, courses and credit baskets from PostgreSQL (`app/services/program_service.py`) and falls back to the bundled JSON catalogs when a program is missing or the database is unreachable. Administrators manage baskets through `/api/v1/baskets` (`app/services/basket_service.py`): one basket per course per program, required credits no more than the basket's courses add up to. `POST /plans/validate` and the frontend's `calculateGraduationProgress` both require every basket to be met.

---

## 5. Canonical Data Contracts & TypeScript Schemas

```typescript
// 1. Prerequisite Abstract Syntax Tree (AST)
export type RuleType = 'AND' | 'OR' | 'COURSE' | 'CREDIT_THRESHOLD';

export interface CourseRuleNode {
  type: 'COURSE';
  courseId: string;
}

export interface CreditThresholdRuleNode {
  type: 'CREDIT_THRESHOLD';
  minCredits: number;
}

export interface LogicalRuleNode {
  type: 'AND' | 'OR';
  children: PrerequisiteRule[];
}

export type PrerequisiteRule =
  | CourseRuleNode
  | CreditThresholdRuleNode
  | LogicalRuleNode;

// 2. Course & Multi-Semester Credit Modeling
export type CourseType = 'CORE' | 'TECHNICAL_ELECTIVE' | 'GENERAL_ELECTIVE' | 'LAB' | 'CAPSTONE';
export type SemesterTerm = 'FALL' | 'SPRING' | 'BOTH';

export interface ContactHours {
  lecture: number;
  lab: number;
  tutorial: number;
}

export interface CreditDistribution {
  semesterIndex: number; // 1 to 8
  creditsAllocated: number; // Credits allocated to this term
}

export interface Course {
  id: string; // e.g., "CO544"
  code: string;
  title: string;
  description: string;
  totalCredits: number;
  durationSemesters: number; // 1 (standard) or 2 (capstone)
  recommendedSemester: number; // 1 through 8
  creditDistribution: CreditDistribution[];
  type: CourseType;
  prerequisiteRule: PrerequisiteRule | null;
  corequisites: string[];
  offeredSemesters: SemesterTerm[];
  syllabusObjectives?: string[];
  contactHours?: ContactHours;
}

// 3. Degree Program Container
export interface DegreeProgram {
  id: string;
  name: string;
  department: string;
  totalCreditsRequired: number; // 150
  minCreditsPerSemester: number; // 18
  maxCreditsPerSemester: number; // 24
  semestersCount: number; // 8
  courses: Course[];
}
```

---

## 6. Roadmap

Current status, remaining work and settled decisions are tracked in [`SYSTEM_STATE.md`](SYSTEM_STATE.md). This section records the product scope per phase.

* **Sprint 1 (complete): Zero-Login Student Web App for 2 Degree Programs.** 8-semester prerequisite graph (`@xyflow/react`), degree switcher, interactive elective selection with `localStorage` persistence, real-time credit validation (18 minimum per semester, 150 total), multi-semester credit splits, client-side PDF export.
* **Sprint 2 (merged, live verification outstanding): MIS Extraction Engine & Staff Portal.** Drag-and-drop syllabus upload, `pdfplumber` / OCR parsing, Gemini extraction validated with Instructor, natural-language prerequisite to AST synthesis, a review screen with confidence scores and one-click commit, and an authenticated course and prerequisite editor.

* **Sprint 3: Frictionless Alumni Portal & Graph Integrity**
  * Zero-login public alumni feedback submission portal.
  * 1–5 module industry utility rating and resource link contributions.
  * Bayesian weighted rating aggregator and Industry Heatmap canvas toggle.
  * Visual prerequisite edge editor in admin portal with real-time DFS 3-color cycle detection.
  * Expansion of curriculum data to cover all 5 engineering streams.

* **Sprint 4: Graph-Constrained RAG Career Recommendation Engine**
  * `pgvector` indexing of course syllabi and alumni reviews.
  * Two-stage retrieval: semantic vector search + NetworkX topological & credit feasibility pruning.
  * LLM career advisor generating actionable study paths with recommended external resources.
  * Programmatic path highlighting on the interactive canvas.

* **Sprint 5: Cohort Bottleneck Analytics & Generalization**
  * Academic advisor dashboard visualizing cohort progression bottlenecks and high-fail choke points.
  * CSV report exporter for faculty curriculum meetings.
  * Implementation of Hierarchical Credit Bucket engine for Major/Minor degree tracks.

* **Sprint 6: Tool-Augmented Advising Agent, System Polish & Viva Prep**
  * Conversational advising agent with deterministic graph tools (prerequisite check, credit headroom, slack calculator).
  * End-to-end performance tuning, automated test suites, and project viva demonstration runbooks.

---
