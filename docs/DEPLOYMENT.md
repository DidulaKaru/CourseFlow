# CourseFlow Production Deployment Guide (100% Free Tier Stack)

This guide provides end-to-end instructions for deploying CourseFlow completely on generous, production-ready free tiers:
- **Frontend:** [Cloudflare Pages](https://pages.cloudflare.com) (Unlimited bandwidth, global CDN, instant atomic deploys).
- **Backend:** [Vercel](https://vercel.com) (Python 3.11+ Serverless Functions, global edge routing).
- **Database:** [Neon](https://neon.tech) (Serverless PostgreSQL with connection pooling & pgvector).

```mermaid
flowchart LR
    User["Student Browser"] -->|"1. Static Assets & React SPA"| CF["Cloudflare Pages (Global CDN)"]
    User -->|"2. API Requests (/api/*)"| Vercel["Vercel Serverless (FastAPI)"]
    Vercel -->|"3. PgBouncer Pooler (sslmode=require)"| Neon["Neon Serverless PostgreSQL"]
```

---

## 1. Database: Neon PostgreSQL (Free Tier)

Neon provides 0.5 GiB of storage, autoscaling compute, and native connection pooling at zero cost.

### Step 1: Create a Neon Project
1. Sign up or log in at [console.neon.tech](https://console.neon.tech).
2. Click **Create Project**:
   - **Name:** `courseflow-db`
   - **Postgres Version:** 16 (or latest)
   - **Region:** Choose the region closest to your target audience (e.g., `AWS us-east-2` or `eu-central-1`).
3. Click **Create Project**.

### Step 2: Obtain Connection String
1. In the Neon Dashboard, locate the **Connection Details** card.
2. Select **Pooled connection** (ensure the connection string hostname includes `-pooler`).
3. Copy the full connection string:
   ```text
   postgresql://neondb_owner:npg_password@ep-cool-fog-12345678-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

### Step 3: Initialize Database Schema & Seed Data
From your local terminal, run the CourseFlow idempotent database seeder pointing to your Neon database:

```powershell
# Set your Neon connection string in your shell or .env
$env:DATABASE_URL="postgresql://neondb_owner:npg_password@ep-cool-fog-12345678-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"

# Execute database migration and curriculum seeding
python backend/scripts/seed_db.py
```

This creates all PostgreSQL tables (`degree_programs`, `courses`, `prerequisite_rules`, `credit_distributions`, `course_evaluations`) and populates Computer Engineering & Electrical Engineering curriculums.

### Step 4: Apply Schema Migrations

Schema changes ship as Alembic revisions (`0001_initial_curriculum_tables`, `0002_course_updated_at`, `0003_extraction_jobs_table`, ...). Run them against the same `DATABASE_URL` from the `backend/` directory:

```powershell
cd backend

# New database: migrate first, then seed
python -m alembic upgrade head
python scripts/seed_db.py

# Existing database created before Alembic was used (by seed_db.py alone, so it has no alembic_version table):
# mark it as being at the initial revision once, then upgrade
python -m alembic stamp 0001_initial_curriculum_tables
python -m alembic upgrade head
```

Without the `stamp` step, `upgrade head` fails on an existing database with "table already exists". Run `python -m alembic current` to confirm the database is at `head`. Re-run `upgrade head` after every release that adds a revision (CF-202 adds `courses.updated_at`).

---

## 2. Backend: Vercel Serverless (Free Hobby Tier)

Vercel provides 100GB-hours/month of serverless execution and 100GB bandwidth on the Hobby plan.

### Step 1: Import Repository to Vercel
1. Log in to [vercel.com](https://vercel.com).
2. Click **Add New...** -> **Project**.
3. Import your `CourseFlow` repository.

### Step 2: Configure Project Settings
- **Framework Preset:** Other
- **Root Directory:** `./` (or `backend` if you want a dedicated backend project).
- CourseFlow includes root and backend `vercel.json` and `api/index.py` files to support either configuration automatically.

### Step 3: Add Environment Variables
In the **Environment Variables** section, configure:

| Variable | Value | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://neondb_owner:...-pooler...neon.tech/neondb?sslmode=require` | Your Neon pooled connection string. |
| `ENVIRONMENT` | `production` | Enables `NullPool` serverless connection mode. |
| `SECRET_KEY` | *(Generate a 32+ character random secret)* | Signs faculty JWTs. The built-in default is refused in production, staging and on Vercel, so faculty login fails until this is set. |
| `ADMIN_USERNAME` | `admin` (or your choice) | Username of the administrator account. |
| `ADMIN_PASSWORD_HASH` | *(bcrypt hash)* | Generate locally with `python backend/scripts/hash_password.py` and paste the hash as-is. There are no default credentials; leaving this empty disables the account. |
| `REVIEWER_USERNAME` / `REVIEWER_PASSWORD_HASH` | *(optional)* | Faculty reviewer account (can upload, review and commit extractions, but cannot edit courses). |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` (default) | Lifetime of faculty access tokens. |
| `GEMINI_API_KEY` | *(Google AI Studio key)* | Enables MIS extraction (CF-232). While blank, uploads end `FAILED` with a clear message and everything else works. Syllabus text is sent to Google, so check your plan's data-use terms. |
| `GEMINI_MODEL` | *(a current model name from AI Studio)* | Required together with the key. There is no default because Google retires model names; an unknown name fails the pre-flight check with "the configured language model does not exist". See Step 5 for the recommended value. |
| `GEMINI_TIMEOUT_SECONDS` | `120` (default) | Longest wait for one Gemini answer. Each request is tried up to three times. |
| `CORS_ORIGINS` | `https://*.pages.dev,http://localhost:5173` | Allowed CORS origins (Cloudflare Pages domains are also allowed via regex). |

### Step 4: Deploy and Verify
1. Click **Deploy**.
2. Once the build finishes, copy your assigned deployment domain (e.g. `https://courseflow-api.vercel.app`).
3. Test your live endpoints in your browser or terminal:
   ```bash
   curl https://your-backend.vercel.app/api/health
   # Response: {"status":"healthy","service":"CourseFlow API","version":"1.0.0"}

   curl https://your-backend.vercel.app/api/programs
   # Returns list of available engineering degree summaries
   ```

### Step 5: MIS Extraction

Extraction (CF-231 to CF-235) calls the Gemini API, so it needs no local model or GPU. Set `GEMINI_API_KEY` and `GEMINI_MODEL`, and apply migration `0003_extraction_jobs_table` first (Section 1, Step 4).

**Model.** Use `GEMINI_MODEL=gemini-3.5-flash-lite`. In December 2026 Google recommends it for structured JSON extraction, it is the cheapest of Google's current general models ($0.30 / $2.50 per million input/output tokens) and it is on the free tier. If reviewers find too many wrong fields, try `gemini-4-hydrogen` ($1.50 / $7.50, also on the free tier). It thinks at `high` by default, so it is slower and uses more output tokens. Check [Google's model list](https://aistudio.google.com/docs/models) before you pick, because names are retired.

**Data use.** The text of every uploaded syllabus is sent to Google. If a PDF is scanned and the server has no Tesseract, the whole PDF file is sent so that Gemini can transcribe it. On the free tier ("unpaid services"), Google may use prompts and answers to improve its products, and human reviewers may read them. A key from a Cloud project with active billing is covered by the paid terms instead: Google does not use the content to improve its products and keeps it only briefly to detect abuse. See the [Gemini API terms](https://aistudio.google.com/docs/terms) and get the faculty's agreement before you upload anything that is not public.

**Failures.** Rate limits (429), overload (500, 503, 504) and network faults are retried up to three times with exponential backoff, and Google's `Retry-After` is honoured. If Google asks for a wait over 60 seconds (a spent daily quota), the job fails at once with "busy". A bad key, an unknown model, no credit or no billing fails the job with a message saying extraction is not available. Google's own reason for any rejected request is logged as a `WARNING` from `app.services.llm_client`. The API key and the document text are never logged.

The recommended place to run extraction is Docker Compose. The backend image includes the Tesseract binary used for scanned PDFs, and compose passes the Gemini and admin-login settings through from your local environment file:

```powershell
docker compose up -d
```

Vercel is **not verified** for extraction. The backend processes each upload in a FastAPI background task after the HTTP response, which a serverless function may not be allowed to finish. Vercel also caps request bodies at about 4.5 MB (the upload limit is 15 MB), and its install uses the root `requirements.txt`, which lacks the extraction libraries (they are in `backend/requirements.txt`; with Root Directory set to `backend` the full file is installed, but there is no Tesseract). Until that is tested, treat Vercel as serving the student app and the course editor only.

**Live smoke test (CF-207).** This runs the real pipeline on one file, without a database or the web app. It prints the extracted course, the per-field confidence, the synthesized prerequisite rule, and the tokens and seconds for each Gemini call. Every run counts against the key's quota and, on a paid key, is billed. Run from the repository root, it also reads the keys from your `.env` file. The JSON report goes to stdout, and retries and Google's reasons for rejected requests go to stderr.

```powershell
$env:GEMINI_API_KEY = '<key from Google AI Studio>'
$env:GEMINI_MODEL = 'gemini-3.5-flash-lite'
python backend/scripts/smoke_extraction.py path\to\mis.pdf --program computer-eng > smoke.json
```

---

## 3. Frontend: Cloudflare Pages (Free Tier)

Cloudflare Pages provides unlimited bandwidth, 500 builds/month, and free SSL on `*.pages.dev`.

### Step 1: Connect Repository to Cloudflare Pages
1. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com) and navigate to **Workers & Pages** -> **Create Application** -> **Pages** -> **Connect to Git**.
2. Select your `CourseFlow` GitHub repository.

### Step 2: Configure Build Settings
In the **Set up builds and deployments** screen:
- **Project Name:** `courseflow` (or chosen subdomain)
- **Production Branch:** `dev` or `main`
- **Framework Preset:** `Vite`
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Build Output Directory:** `dist`

*(Alternative if Root Directory is left as `.`: Build Command: `npm run build`, Output Directory: `frontend/dist`)*

### Step 3: Add Environment Variables
Under **Environment Variables (Advanced)**, add:

| Variable | Value |
| :--- | :--- |
| `VITE_API_BASE_URL` | `https://your-backend.vercel.app` (Your Vercel production backend URL) |
| `NODE_VERSION` | `20` |

### Step 4: Deploy
1. Click **Save and Deploy**.
2. Cloudflare will run `npm ci` and `npm run build`.
3. The Single Page Application fallback routing (`_redirects`) and security headers (`_headers`) in `frontend/public/` are automatically bundled to `dist/`, ensuring zero 404s on browser reloads.
4. Your site will be live at `https://<your-project>.pages.dev`!

---

## 4. Verification & Operational Testing

Once both services are deployed:
1. Open `https://<your-project>.pages.dev`.
2. Verify that the curriculum canvas renders with the 8-semester layout (and the semester list on a phone-width window).
3. Test vertical scrolling: confirm that the canvas stops cleanly above Semester 1 and below Semester 8 without drifting into the void.
4. Toggle between Computer Engineering and Electrical Engineering to verify theme switching (`data-department="ce"` frost blue / `data-department="ee"` dwemer amber).
5. Open a course module drawer: verify syllabus objectives, contact hours, and prerequisite dependencies.
6. Click **PDF Export**: confirm that client-side rendering compiles your academic plan cleanly.
7. Faculty API check: `POST /api/v1/auth/login` with the admin credentials returns an `accessToken`; `GET /api/v1/auth/me` with `Authorization: Bearer <token>` returns the admin identity; the same call without a token returns 401. `GET /api/programs` must still work with no token.
8. Course edits are saved to PostgreSQL, but the student canvas currently loads the bundled catalog files, so edits do not appear for students until the read path moves to the database (see `docs/SYSTEM_STATE.md`, section 4).

---

## 5. Ongoing Maintenance & Secrets Rotation

- **Rotating `SECRET_KEY`** immediately signs out every faculty session (tokens signed with the old key stop verifying). **Changing a password** means generating a new hash, updating `ADMIN_PASSWORD_HASH` and redeploying; existing tokens stay valid until they expire (60 minutes) unless the key is also rotated.

- **Zero Cost Guarantee:** As long as database usage remains under 0.5 GiB and backend executions stay within 100k invocations/day, all services operate permanently within free allowances.
- **Database Cold Starts:** Neon automatically suspends idle compute after 5 minutes of inactivity. When a student visits after an idle period, the first API request might experience a brief ~1-2s cold-start while compute resumes. CourseFlow's `pool_pre_ping=True` and guest-mode local catalog ensure students can continue interacting with the canvas seamlessly even during cold starts.
