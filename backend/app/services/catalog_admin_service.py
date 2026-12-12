"""Catalog maintenance for replacing the mock curriculum with the real one (ADR-003).

An administrator resets a program, then commits reviewed syllabi into it. Courses shared with another program are
added to it with ``add_course_to_program``, because the same syllabus can only be uploaded once.
"""

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.curriculum import Course as CourseRecord
from app.models.curriculum import DegreeProgram as DegreeProgramRecord
from app.models.extraction import ExtractionJob as ExtractionJobRecord
from app.schemas.curriculum import AdminCourse, ProgramResetResult
from app.services.course_service import (
    CourseConflictError,
    CourseNotFoundError,
    CourseValidationError,
    _commit,
    _get_course,
    _get_program,
    _referenced_course_ids,
    _validate_semester_window,
    to_admin_course,
)


def _references_to(deleted_ids: set[str], remaining: list[CourseRecord]) -> dict[str, list[str]]:
    """Remaining course ID to the about-to-be-deleted courses its prerequisite rule or corequisites name."""
    found: dict[str, list[str]] = {}
    for course in remaining:
        named = set(_referenced_course_ids(course.prerequisite_rule)) | set(course.corequisites or [])
        hits = sorted(named & deleted_ids)
        if hits:
            found[course.id] = hits
    return found


def reset_program(db: Session, program_id: str, confirm_program_id: str) -> ProgramResetResult:
    """Remove every course and basket from a program, keeping the program itself, in one transaction.

    A course that also belongs to another program is only detached. A course no program holds any more is deleted
    with its credit split and rule; extraction jobs that committed it keep their history without the link. The reset
    is refused when a course in another program still requires a course that would be deleted.
    """
    program = _get_program(db, program_id)
    if confirm_program_id != program_id:
        raise CourseValidationError("confirmProgramId", f"Type '{program_id}' to confirm the reset.")

    courses = list(program.courses)
    to_delete = [course for course in courses if all(owner.id == program_id for owner in course.programs)]
    deleted_ids = {course.id for course in to_delete}
    remaining = db.scalars(select(CourseRecord).where(CourseRecord.id.notin_(deleted_ids))).all() if deleted_ids else []
    blocking = _references_to(deleted_ids, list(remaining))
    if blocking:
        examples = "; ".join(f"{owner} requires {', '.join(needed)}" for owner, needed in sorted(blocking.items())[:5])
        raise CourseConflictError(
            f"Other programs still depend on courses this reset would delete ({examples}). "
            "Change those prerequisites or corequisites first."
        )

    baskets_deleted = len(program.baskets)
    program.baskets.clear()
    program.courses.clear()
    if deleted_ids:
        db.execute(
            update(ExtractionJobRecord)
            .where(ExtractionJobRecord.committed_course_id.in_(deleted_ids))
            .values(committed_course_id=None)
        )
    for course in to_delete:
        # The rule row is a backref without delete cascade; remove it explicitly so the course can go.
        if course.prerequisite_rule_record is not None:
            db.delete(course.prerequisite_rule_record)
        db.delete(course)
    _commit(db, program)
    return ProgramResetResult(
        program_id=program_id,
        courses_detached=len(courses) - len(to_delete),
        courses_deleted=len(to_delete),
        baskets_deleted=baskets_deleted,
    )


def attach_course(program: DegreeProgramRecord, course: CourseRecord) -> None:
    """Add an existing course to another program, if it fits that program's semesters. Does not commit."""
    if program in course.programs:
        raise CourseConflictError(f"Course '{course.id}' is already in degree program '{program.id}'.")
    _validate_semester_window(course.recommended_semester, course.duration_semesters, program.semesters_count)
    course.programs.append(program)


def add_course_to_program(db: Session, program_id: str, course_id: str) -> AdminCourse:
    """Make an existing course part of another program as well; the course row stays shared."""
    program = _get_program(db, program_id)
    try:
        course = _get_course(db, course_id)
    except CourseNotFoundError:
        raise CourseNotFoundError(
            f"Course '{course_id}' is not in the catalog yet. Commit its syllabus to add it."
        ) from None
    attach_course(program, course)
    return to_admin_course(_commit(db, course))
