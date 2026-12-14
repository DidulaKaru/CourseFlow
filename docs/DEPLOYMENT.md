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

### Step 3: Create the Schema and Seed Data
Schema changes ship as Alembic revisions (`0001_initial_curriculum_tables` through `0006_retire_capstone_type`). From your local terminal, point `DATABASE_URL` at your Neon database:

```powershell
$env:DATABASE_URL="postgresql://neondb_owner:npg_password@ep-cool-fog-12345678-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
cd backend

# New database: migrate first, then seed
python -m alembic upgrade head
python scripts/seed_db.py
```

The seeder is insert-only: it adds the Computer Engineering and Electrical Engineering programs, courses and baskets the database doesn't hold yet, and never changes existing rows. Re-running it is safe and won't undo staff edits or committed syllabi.

For a database created before Alembic was used (by `seed_db.py` alone, so it has no `alembic_version` table), mark it as being at the initial revision once, then upgrade:

```powershell
python -m alembic stamp 0001_initial_curriculum_tables
python -m alembic upgrade head
```

Without the `stamp` step, `upgrade head` fails on such a database with "table already exists". Run `python -m alembic current` to confirm the database is at `head`, and re-run `upgrade head` after every release that adds a revision.

### Replacing the mock catalog with the official one

The catalog the app ships with is mock data. Do this once per program, before announcing the app to students (they see an empty program while it is being refilled):

1. In the staff portal, open **Courses**, choose the program and use **Start … over** (type the program ID to confirm).
2. Upload each official syllabus under **Syllabus uploads**, review it and commit it to that program.
3. For a course both programs teach, commit its syllabus into one program, then add it to the other with **Add a course from another program**.
4. Recreate the credit baskets on **Baskets**.
5. When both programs are complete, write the database back into the bundled catalogs so the offline fallback and seed data are real:

   ```powershell
   cd backend
   python scripts/export_catalog.py
   cd ..
   python scripts/check_invariants.py --only catalog,catalog-immutable
   ```

   Commit the two changed JSON pairs as a `data(...)` PR; it needs a human approval (`CF_ALLOW_CATALOG_EDIT=1`) because catalog facts change.

---

## 2. Backend: Vercel Serverless (Free Hobby Tier)

Vercel provides 100GB-hours/month of serverless execution and 100GB bandwidth on the Hobby plan.

### Step 1: Import Repository to Vercel
1. Log in to [vercel.com](https://vercel.com).
2. Click **Add New...** -> **Project**.
3. Import your `CourseFlow` repository.

### Step 2: Configure Project Settings
- **Root Directory:** `backend`. Vercel serves the app from `backend/main.py`.
- Keep `backend/vercel.json` free of `rewrites` and `routes`: a catch-all rewrite made every route return 404 (CF-227).
- The repository root also has a `vercel.json` that rewrites to `api/index.py`. It still contains that kind of rewrite and is unverified, so do not deploy from the root without testing it.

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

Extraction (CF-231 to CF-235) calls the Gemini API, so it needs no local model or GPU. Set `GEMINI_API_KEY` and `GEMINI_MODEL`, and migrate the database to `head` first (Section 1, Step 3).

**Model.** Use `GEMINI_MODEL=gemini-3.5-flash-lite`. In December 2026 Google recommends it for structured JSON extraction, it is the cheapest of Google's current general models ($0.30 / $2.50 per million input/output tokens) and it is on the free tier. If reviewers find too many wrong fields, try `gemini-4-hydrogen` ($1.50 / $7.50, also on the free tier). It thinks at `high` by default, so it is slower and uses more output tokens. Check [Google's model list](https://aistudio.google.com/docs/models) before you pick, because names are retired.

**Data use.** The text of every uploaded syllabus is sent to Google. If a PDF is scanned and the server has no Tesseract, the whole PDF file is sent so that Gemini can transcribe it. On the free tier ("unpaid services"), Google may use prompts and answers to improve its products, and human reviewers may read them. A key from a Cloud project with active billing is covered by the paid terms instead: Google does not use the content to improve its products and keeps it only briefly to detect abuse. See the [Gemini API terms](https://aistudio.google.com/docs/terms) and get the faculty's agreement before you upload anything that is not public.

**Failures.** Rate limits (429), overload (500, 503, 504) and network faults are retried up to three times with exponential backoff, and Google's `Retry-After` is honoured. If Google asks for a wait over 60 seconds (a spent daily quota), the job fails at once with "busy". A bad key, an unknown model, no credit or no billing fails the job with a message saying extraction is not available. Google's own reason for any rejected request is logged as a `WARNING` from `app.services.llm_client`. The API key and the document text are never logged.

The recommended place to run extraction is Docker Compose. The backend image includes the Tesseract binary used for scanned PDFs, and compose passes the Gemini and admin-login settings through from your local environment file:

```powershell
docker compose up -d
```

Vercel is **not verified** for extraction. The backend processes each upload in a FastAPI background task after the HTTP response, which a serverless function may not be allowed to finish. Vercel also caps request bodies at about 4.5 MB (the upload limit is 15 MB) and has no Tesseract. A deploy from the repository root would also miss the extraction libraries, which are only in `backend/requirements.txt`. Until this is tested, treat Vercel as serving the public API and the course editor only.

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
- **Production Branch:** `main`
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
4. Toggle between Computer Engineering and Electrical Engineering, and between the light and dark themes, to check that both programs render with the shared teal accent.
5. Open a course: verify its description, prerequisites, what it unlocks and, for an elective, the **Add to plan** button.
6. Download the plan as a PDF and open it.
7. Staff portal check: open `/#/admin`, sign in and confirm the overview loads (see `ADMIN_PORTAL_GUIDE.md`).
8. Faculty API check: `POST /api/v1/auth/login` with the admin credentials returns an `accessToken`; `GET /api/v1/auth/me` with `Authorization: Bearer <token>` returns the admin identity; the same call without a token returns 401. `GET /api/programs` must still work with no token.
9. Live curriculum check: `GET /api/programs/computer-eng` returns `baskets` and courses typed `TECHNICAL_ELECTIVE` / `GENERAL_ELECTIVE`. Edit a course title in the portal, reload the planner, and confirm students see it (ADR-003). If the database is unreachable the API falls back to the bundled catalogs after a 5-second connect timeout, so a planner that never shows portal edits usually means `DATABASE_URL` is wrong or the database isn't migrated.
10. Accounts check: on **Accounts**, add a lecturer, sign in as them in a private window, then remove the account and confirm their session ends.

---

## 5. Ongoing Maintenance & Secrets Rotation

- **Rotating `SECRET_KEY`** immediately signs out every faculty session (tokens signed with the old key stop verifying). **Changing a password** means generating a new hash, updating `ADMIN_PASSWORD_HASH` and redeploying; existing tokens stay valid until they expire (60 minutes) unless the key is also rotated.

- **Zero Cost Guarantee:** As long as database usage remains under 0.5 GiB and backend executions stay within 100k invocations/day, all services operate permanently within free allowances.
- **Database Cold Starts:** Neon automatically suspends idle compute after 5 minutes of inactivity. When a student visits after an idle period, the first API request might experience a brief ~1-2s cold-start while compute resumes. CourseFlow's `pool_pre_ping=True` and guest-mode local catalog ensure students can continue interacting with the canvas seamlessly even during cold starts.
