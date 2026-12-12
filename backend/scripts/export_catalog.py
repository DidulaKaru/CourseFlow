"""Write the curriculum in PostgreSQL back into the bundled catalog files (ADR-003).

Once staff have replaced the mock data with the real catalog, run this so the planner's offline fallback and the
seed data match what students see. It rewrites frontend/src/data/programs/ and backend/data/programs/ together, in
their existing format, so the diff is reviewable. Changing catalog facts needs a human-approved PR
(CF_ALLOW_CATALOG_EDIT=1, see .claude/skills/curriculum-data).

    cd backend; python scripts/export_catalog.py
"""

import json
import sys
from pathlib import Path
from typing import Any

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from app.core.database import SessionLocal
from app.models.curriculum import Course, DegreeProgram
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

REPO_ROOT = backend_dir.parent
CATALOG_DIRS = (REPO_ROOT / "frontend" / "src" / "data" / "programs", REPO_ROOT / "backend" / "data" / "programs")
CATALOG_FILES = {"computer-eng": "computer_engineering.json", "electrical-eng": "electrical_engineering.json"}
CONTACT_HOUR_KEYS = ("lecture", "lab", "tutorial")


def _course_entry(course: Course) -> dict[str, Any]:
    """One course in the catalog's key order; contact hours are left out when none are recorded."""
    entry: dict[str, Any] = {
        "id": course.id,
        "code": course.code,
        "title": course.title,
        "description": course.description,
        "totalCredits": course.total_credits,
        "durationSemesters": course.duration_semesters,
        "recommendedSemester": course.recommended_semester,
        "creditDistribution": [
            {"semesterIndex": share.semester_index, "creditsAllocated": share.credits_allocated}
            for share in course.credit_distribution
        ],
        "type": course.type,
        "prerequisiteRule": course.prerequisite_rule,
        "corequisites": list(course.corequisites or []),
        "offeredSemesters": list(course.offered_semesters or []),
        "syllabusObjectives": list(course.syllabus_objectives or []),
    }
    hours = course.contact_hours or {}
    if all(key in hours for key in CONTACT_HOUR_KEYS):
        entry["contactHours"] = {key: hours[key] for key in CONTACT_HOUR_KEYS}
    return entry


def program_catalog(program: DegreeProgram) -> dict[str, Any]:
    """A program as a catalog document, courses ordered by semester then code."""
    return {
        "id": program.id,
        "name": program.name,
        "department": program.department,
        "totalCreditsRequired": program.total_credits_required,
        "minCreditsPerSemester": program.min_credits_per_semester,
        "maxCreditsPerSemester": program.max_credits_per_semester,
        "semestersCount": program.semesters_count,
        "baskets": [
            {
                "id": basket.id,
                "name": basket.name,
                "requiredCredits": basket.required_credits,
                "courseIds": sorted(course.id for course in basket.courses),
            }
            for basket in program.baskets
        ],
        "courses": [_course_entry(course) for course in program.courses],
    }


def serialize_catalog(document: dict[str, Any]) -> str:
    """The catalog files' format: two-space indent, CRLF line endings, no trailing newline."""
    return json.dumps(document, indent=2, ensure_ascii=False).replace("\n", "\r\n")


def export_catalogs(db: Session) -> dict[str, str]:
    """Catalog file name to its new contents, for every program the catalogs ship."""
    programs = db.scalars(
        select(DegreeProgram)
        .where(DegreeProgram.id.in_(CATALOG_FILES))
        .options(selectinload(DegreeProgram.courses).selectinload(Course.credit_distribution))
    ).all()
    missing = set(CATALOG_FILES) - {program.id for program in programs}
    if missing:
        raise ValueError(f"The database has no program {', '.join(sorted(missing))}; nothing was written.")
    return {CATALOG_FILES[program.id]: serialize_catalog(program_catalog(program)) for program in programs}


def main() -> None:
    with SessionLocal() as session:
        try:
            files = export_catalogs(session)
        except ValueError as error:
            print(f"[ERROR] {error}", file=sys.stderr)
            sys.exit(1)

    for directory in CATALOG_DIRS:
        for filename, contents in files.items():
            path = directory / filename
            changed = not path.exists() or path.read_bytes() != contents.encode("utf-8")
            path.write_bytes(contents.encode("utf-8"))
            print(f"[{'UPDATED' if changed else 'SAME'}] {path.relative_to(REPO_ROOT)}")
    print("Review the diff, then run: python scripts/check_invariants.py --only catalog,catalog-immutable")


if __name__ == "__main__":
    main()
