# CourseFlow: Sprint 2 User Stories (as delivered)

**Sprint goal:** let faculty staff maintain the course catalog in the app, and turn Module Information Sheets (MIS) into catalog entries after a human review.

**Language model:** extraction uses the **Gemini API**. The plan was a local model run with Ollama; the team switched on 1 December 2026 and Ollama is not used.

**Planned window:** 2 to 22 November 2026. **Actual Sprint 2 commits:** 18 November to 6 December 2026.

Compiled on 7 December 2026 from git history, pull requests, CI results, the sprint plans in `plans/` and `docs/SYSTEM_STATE.md`. Authorship means commit author; pairing, reviews and Jira work done outside the repository do not show up here.

**Status key**

- **Done:** merged to `dev` and `main`, with automated tests passing in CI.
- **Done, not verified live:** merged and tested with a stand-in model or database, but never run end to end on real documents.
- **Dropped:** removed from scope.

## Summary

| Story | Title | Points | Delivered by | Status |
| --- | --- | --- | --- | --- |
| US015 | Staff sign-in | 8 | Didula, Malsha | Done |
| US016 | Edit course details | 10 | Didula, Malsha | Done |
| US017 | Edit prerequisite rules | 10 | Didula, Malsha | Done |
| US018 | Upload syllabus documents | 10 | Didula, Malsha | Done |
| US019 | Read text and tables from documents | 10 | Anuththara, Ishani | Done, not verified live |
| US020 | Extract course details automatically | 10 | Anuththara, Didula | Done, not verified live |
| US021 | Turn prerequisite wording into rules | 5 | Anuththara | Done, not verified live |
| US022 | Review an extraction | 8 | Didula | Done, not verified live |
| US023 | Commit a reviewed course | 3 | Anuththara, Didula | Done, not verified live |
| US024 | Automated quality and security checks | 13 | Ishani, Malsha, Didula | Done (one task not delivered as planned) |
| US025 | Run the language model locally with Ollama (replaced by Gemini) | 5 | Ishani | Dropped |
| US026 | Staff portal (added) | Not estimated | Didula | Done |
| US027 | Friendlier student planner (added) | Not estimated | Didula | Done |

Sprint tasks that are not user stories (CF-205 and CF-216, 8 points) bring the planned total to 100 points.

## User stories

"Lecturer" is the `FACULTY_REVIEWER` account. "Administrator" is the `ADMIN` account.

### US015: Staff sign-in

**As** a faculty staff member, **I want** to sign in securely, **so that** only staff can change the catalog while students keep using the planner without an account.

**Acceptance criteria**
- Valid credentials open the staff tools; wrong credentials show an inline error.
- Administrators can do everything; lecturers can upload, review and commit syllabi but not edit courses directly.
- A session renews while the app is open and ends when it expires or is rejected.
- Student pages and public endpoints need no sign-in.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-201 | Authentication and session API | 5 | Didula |
| CF-211 | Sign-in modal and session state | 3 | Malsha |

### US016: Edit course details

**As** an administrator, **I want** to edit a course in the app, **so that** I can correct the catalog without editing data files.

**Acceptance criteria**
- Title, description, credits, type, semester, contact hours and multi-semester credit splits can be edited.
- Course codes cannot be changed.
- Invalid values (for example credits outside 1 to 12) are rejected with a message on the field.
- Saved changes are stored in the database and show in the staff session. Students do not see them yet.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-202 | Course create and update API | 5 | Didula |
| CF-212 | Course editor modal | 5 | Malsha |

### US017: Edit prerequisite rules

**As** an administrator, **I want** to build prerequisite rules visually, **so that** I can express "all of" and "any of" conditions without writing JSON.

**Acceptance criteria**
- Rules combine courses and minimum-credit conditions in nested groups.
- Unknown courses, self-references, loops and nesting deeper than 20 levels are rejected.
- A rule can be replaced or cleared.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-203 | Prerequisite and credit distribution API | 5 | Didula |
| CF-213 | Visual rule editor | 5 | Malsha (merged through the CF-215 pull request) |

### US018: Upload syllabus documents

**As** a lecturer, **I want** to upload syllabus files and follow their progress, **so that** I can queue modules for extraction.

**Acceptance criteria**
- PDF and DOCX files up to 15 MB are accepted; others are rejected with a reason.
- Each file shows upload progress and then its job status.
- Uploading the same file again reopens the existing job.
- The list survives a page refresh and shows who uploaded each file.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-204 | Upload, job status and commit API | 5 | Didula |
| CF-214 | Upload area and staging table | 5 | Malsha (merged through the CF-215 pull request) |

### US019: Read text and tables from documents

**As** a lecturer, **I want** the system to read both digital and scanned syllabi, **so that** I do not have to retype them.

**Acceptance criteria**
- Text and contact-hour tables are read from PDF and DOCX files.
- Scanned pages fall back to OCR.
- A corrupted or unreadable file ends as a failed job with a readable message, not a server error.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-231 | PDF and DOCX parser with OCR fallback | 5 | Anuththara |
| CF-223 | Syllabus fixture library and corruption tests | 5 | Ishani |

### US020: Extract course details automatically

**As** a lecturer, **I want** course details filled in from the document with a confidence level for each, **so that** I know what to check.

**Acceptance criteria**
- Extraction calls the Gemini API with the model named in `GEMINI_MODEL`; no local model or GPU is needed.
- The output follows the same field rules as the course editor.
- Every field has a confidence score; values the document does not state are left empty.
- Courses spanning two semesters are detected with a credit split.
- Only the first module in a multi-module handbook is extracted.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-232 | Gemini API client and prompts (planned as an Ollama client) | 5 | Anuththara (first client, for Ollama, and prompts); Didula (replaced it with the Gemini client) |
| CF-233 | Structured extraction and confidence scores | 5 | Anuththara |

### US021: Turn prerequisite wording into rules

**As** a lecturer, **I want** prerequisite sentences converted into a rule, **so that** I only need to check it.

**Acceptance criteria**
- Wording is converted into a valid nested rule.
- Wording that cannot be translated gives no rule and zero confidence.
- A course missing from the catalog lowers the confidence and is kept for review.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-234 | Prerequisite rule synthesizer | 5 | Anuththara |

### US022: Review an extraction

**As** a lecturer, **I want** to see the source document beside the extracted fields, **so that** I can verify and correct them.

**Acceptance criteria**
- Document and editable form sit side by side; on phones the document opens on request.
- Fields are marked High confidence (0.9 or more), Check this (0.7 to under 0.9) or Low confidence.
- The prerequisite wording is shown with the rule editor.
- Word documents are downloaded to read, not previewed.

**Not built from the original plan:** "Save draft" and "Discard extraction" actions.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-215 | Review workbench | 8 | Didula (planned for Malsha) |

### US023: Commit a reviewed course

**As** a lecturer, **I want** to commit a checked course in one action, **so that** the database is never left half updated.

**Acceptance criteria**
- Course, prerequisite rule and credit split are saved in one transaction.
- The form warns before replacing an existing course and asks for confirmation.
- A job that is already committed or not ready cannot be committed.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-235 | Atomic ingestion service | 3 | Anuththara (job table and first commit endpoint came with CF-204, by Didula) |

### US024: Automated quality and security checks

**As** the development team, **we want** each pull request tested and scanned, **so that** regressions and exposed secrets are caught before merge.

**Acceptance criteria**
- Upload, job status and commit are tested end to end with a mocked model.
- Sign-in, course editor and rule editor have frontend tests.
- CI runs security analysis, dependency audits, secret scanning and a PostgreSQL job.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-222 | Extraction end-to-end test suite | 5 | Ishani |
| CF-224 | Admin frontend test suite | 5 | Not delivered as a separate task. Tests were written with the features by Malsha; remaining gaps were covered by Didula |
| CF-225 | Security gates and PostgreSQL CI job | 3 | Ishani |

### US025: Run the language model locally with Ollama (dropped, replaced by Gemini)

**As** a developer, **I want** the language model to run in Docker, **so that** syllabus text stays on our own machines.

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-221 | Ollama container, model setup and GPU option | 5 | Ishani (built on `feature/cf-221-ollama-runtime`, never merged) |

**Why dropped:** on 1 December extraction moved to the hosted Gemini API, which needs no GPU or model download. The trade-off is that syllabus text is now sent to Google.

### US026: Staff portal (added during the sprint)

**As** a faculty staff member, **I want** one place for my tasks, **so that** I can find uploads, reviews and courses without going through the student planner.

**Acceptance criteria**
- A staff portal with its own sign-in page, and navigation filtered by role.
- An overview with upload counts and recent uploads.
- Administrators can browse and search the database catalog by program.

Done by Didula (with CF-215; admin read endpoints under CF-208).

### US027: Friendlier student planner (added during the sprint)

**As** a student, **I want** a light, readable planner that works on my phone, **so that** planning my degree feels easy.

**Acceptance criteria**
- The student app and graph use the light, mobile-first design.
- A dark theme is available as an option.
- Hovering a course no longer fades the whole graph.

Done by Didula (with CF-215). No browser visual check is recorded.

## Sprint tasks (not user stories)

| Task | Work | Points | Done by |
| --- | --- | --- | --- |
| CF-205 | Contract sync and pull request governance | 3 | Didula |
| CF-216 | Documentation and Jira governance | 5 | Didula (planned for Malsha). The repository shows the documentation only, not the Jira work |

## Contribution by member

| Member | Planned tasks | Planned points | Delivered | Delivered points |
| --- | --- | --- | --- | --- |
| Didula | CF-201 to 205 | 23 | CF-201 to 205, 215, 216 | 36 |
| Malsha | CF-211 to 216 | 31 | CF-211 to 214 | 18 |
| Anuththara | CF-231 to 235 | 23 | CF-231 to 235 | 23 |
| Ishani | CF-221 to 225 | 23 | CF-222, 223, 225 | 13 |

The 10 points not credited above are CF-221 (built by Ishani, then dropped) and CF-224 (covered inside other work).

**Work outside the planned list**
- **Didula:** Gemini switch, CF-208 (admin reads and stored documents), the redesign, CF-226 (CI fix), CF-227 (deployment routing fix), repository guardrails. `docs/SYSTEM_STATE.md` also lists CF-206 as done, without a description.
- **Ishani:** merged Sprint 1 tasks CF-121 to CF-125 (Docker setup, CI, pre-commit hooks, tests) on 22 November.

## Carried over

| Item | Why it matters |
| --- | --- |
| CF-207: live test on 3 to 5 real MIS sheets, then the full flow in Docker | Extraction accuracy, speed and cost are unmeasured. US019 to US023 should not be called complete until this passes. |
| Visual check at 320px, 375px and desktop, both programs | The new screens have no recorded browser check. |
| Show staff edits to students | The planner still reads the bundled catalog files. |
