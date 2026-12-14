# Staff Portal Guide

How faculty staff use CourseFlow's staff portal to maintain the course catalog and turn syllabus documents into catalog entries. Students never sign in and never see the portal.

## Who can do what

There are two kinds of staff account. The first administrator is set up by whoever deploys CourseFlow; administrators can then add more accounts in the portal (see [Setting up accounts](#setting-up-accounts)).

| | Administrator | Lecturer |
| --- | --- | --- |
| Sign in to the staff portal | Yes | Yes |
| See the overview (upload counts, recent uploads) | Yes | Yes |
| Upload syllabus documents | Yes | Yes |
| Review an extraction and commit it to the catalog, including its course type | Yes | Yes |
| Browse the catalog and edit course details | Yes | No |
| Edit prerequisite rules | Yes | No |
| Create and edit credit baskets | Yes | No |
| Add and remove staff accounts | Yes | No |

The server enforces these rules. The portal hides what your role can't use, but hiding a button is never the only protection.

## Signing in

1. Open CourseFlow and add `#/admin` to the address, for example `https://<your-site>/#/admin`. You can also use **Staff portal** in the planner's staff menu.
2. Enter your username and password and select **Sign in**.
3. While CourseFlow is open in your browser, your session renews itself. If it ends (for example, the tab was closed for more than an hour, or your account was changed), the portal returns to the sign-in page.

If you open a portal link while signed out (for example a review link a colleague sent you), you land on the sign-in page and then go straight to that link.

## Overview

The overview shows how many syllabi are **Waiting for review**, **Processing**, **Failed** and **Committed**, and your five most recent uploads. Select an upload to open its review.

## Uploading syllabi

1. Go to **Syllabus uploads**.
2. Drop PDF or DOCX files on the upload area, or select **Choose files**. Each file can be up to 15 MB.
3. Each file moves through these statuses:
   - **Uploading** and **Extracting**: CourseFlow is reading the document. This usually takes under a minute.
   - **Ready for review**: the course details were extracted. Select **Review extraction**.
   - **Extraction failed**: the reason is shown on the row. Common causes are a scanned document that couldn't be read, or a file that isn't a syllabus.
   - **Committed**: someone reviewed it and it's in the catalog.
4. Uploading the exact same file again doesn't create a duplicate; it reopens the existing upload. A failed upload is retried.

The list keeps every upload, including those from other staff, and shows who uploaded each one. Use the filter chips to narrow it.

## Reviewing an extraction

Nothing enters the catalog until a person reviews it.

1. Open an upload that is **Ready for review**.
2. The original document is on the left (on phones, select **View document**). The extracted course is on the right as an editable form.
3. Every field has a confidence badge:
   - **High confidence**: the document states it clearly.
   - **Check this**: probably right, but confirm it.
   - **Low confidence — please verify**: the document didn't clearly state it, or the value was inferred.

   The summary at the top lists every field that needs checking.
4. Choose the **program** the course belongs to. If the course code already exists in that program, the form tells you that committing will **replace** the existing course's details.
5. Check the **prerequisites**. The syllabus's own wording is quoted above the rule editor. Build or correct the rule with **All of these** / **Any of these** groups, courses, and minimum-credit conditions.
6. Select **Commit to catalog**, then confirm. If anything breaks a catalog rule (for example credits outside 1 to 12, or a credit split that doesn't add up), the form points to the field to fix. Nothing is saved until the commit succeeds.
7. After a successful commit, select **Review next upload** to continue.

## Editing the catalog (administrators)

1. Go to **Courses** and choose the program.
2. Search by course code or title. Courses are grouped by semester.
3. Select **Edit details** to change the title, description, credits, type, recommended semester, duration, contact hours (per semester, not per week), syllabus objectives, corequisites, or the credit split of a multi-semester course.
4. Select **Edit prerequisites** to change the prerequisite rule. CourseFlow rejects rules that refer to unknown courses, refer to the course itself, or create a loop.

Course codes can't be changed. They identify the course everywhere, including inside other courses' prerequisite rules.

### Course types

Every course is one of **Core**, **Technical elective**, **General elective**, or **Lab**. A project or capstone course is a core course. Students must take core and lab courses, and choose among the electives. General electives are the humanities and management (`IS`) courses; technical electives are the engineering electives. Administrators set the type under **Edit details**, and lecturers set it when reviewing a syllabus.

### Replacing the catalog (administrators)

The bottom of the **Courses** page has two tools for moving to the official catalog:

- **Add a course from another program**: enter the code of a course that's already in the catalog to make it part of this program too. Use it for courses both programs teach. It stays one course, so later edits apply to both programs. A syllabus can only be uploaded once, so this is how a shared course reaches its second program.
- **Start … over**: removes every course and credit basket from the program so you can commit the official courses from reviewed syllabi. Type the program ID to confirm. Courses the other program also uses are kept there. Students see an empty program until you add courses again, so do this before students start using CourseFlow. CourseFlow refuses the reset if a course in the other program still requires one of these courses; change that prerequisite first.

If committing a syllabus says the course "already exists outside" this program, add it with **Add a course from another program**, then commit again to update it.

## Credit baskets (administrators)

A credit basket is a group of courses from which students must plan a minimum number of credits, for example "General electives: at least 6 credits". Students see each basket under their credit meter, and a plan is only fully planned when the credit total and every basket are met.

1. Go to **Baskets** and choose the program.
2. Select **New basket**, give it a name students will recognise, and set the credits required.
3. Tick the courses that count toward it. A course can count toward one basket only, so courses already in another basket are greyed out and show which basket holds them.
4. Select **Create basket**. The required credits can't be more than the chosen courses add up to.

Use **Edit** to rename a basket, change its credits or its courses, and **Delete** to remove it (you'll be asked to confirm). Changes reach students the next time they open the planner.

If the Courses page says the catalog is empty, the database hasn't been seeded yet; ask whoever runs the server to run the seed script.

## Current limits

- **Students see portal edits the next time they open the planner.** If the server's database can't be reached, students see the catalog bundled with the app instead, which doesn't include portal edits.
- Courses can't be created or deleted from the Courses page. A new course enters the catalog by committing a reviewed syllabus.
- If two staff edit the same course at once, the last save wins.
- Syllabus text is sent to Google's Gemini API for extraction. Don't upload documents that must not leave the university.

## Setting up accounts

### Adding accounts in the portal (administrators)

1. Go to **Accounts**.
2. Under **Add an account**, enter a username (lower-case letters, numbers, dots, hyphens or underscores) and a password of at least 12 characters, and choose **Lecturer** or **Administrator**.
3. Select **Add account**, then give the person their username and password privately. There is no email invitation.

To remove an account added here, select **Remove** next to it and confirm. You can't remove your own account, or accounts set up on the server. There's no password reset yet: to change someone's password, remove the account and add it again.

### Accounts set up on the server

The first administrator (and optionally a lecturer) is configured on the server (ADR-002). These accounts always work, even if the database is unavailable, and are shown as "Set in the deployment settings" on the Accounts page.

1. Generate a password hash: `python backend/scripts/hash_password.py`
2. Set these environment variables on the backend (in a local environment file, wrap each hash in single quotes because it contains `$`):
   - `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`
   - `REVIEWER_USERNAME`, `REVIEWER_PASSWORD_HASH` (the lecturer account)
   - `SECRET_KEY`: a long random string. In production the server refuses to sign anyone in while this is still the default.
3. Restart the backend.

Removing or renaming an account signs it out everywhere. Changing only its password does not: sessions already open last until they expire (up to 60 minutes) unless you also change `SECRET_KEY`.
