"""Admin credit basket service.

A basket is a named group of a program's courses with a minimum number of credits a student must plan from it.
Rules: the program exists, names are unique within it, every course belongs to it, a course sits in at most one of
its baskets (so no credit counts twice), and the requirement is reachable with the basket's courses.
"""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.curriculum import Course as CourseRecord
from app.models.curriculum import CreditBasket as CreditBasketRecord
from app.models.curriculum import DegreeProgram as DegreeProgramRecord
from app.schemas.curriculum import BasketCreate, BasketWrite, CreditBasket
from app.services.course_service import (
    CourseConflictError,
    CourseNotFoundError,
    CourseValidationError,
)
from app.services.program_service import basket_from_record


def _get_program(db: Session, program_id: str) -> DegreeProgramRecord:
    program = db.get(DegreeProgramRecord, program_id)
    if program is None:
        raise CourseNotFoundError(f"Degree program '{program_id}' was not found.")
    return program


def _get_basket(db: Session, basket_id: int) -> CreditBasketRecord:
    basket = db.get(CreditBasketRecord, basket_id)
    if basket is None:
        raise CourseNotFoundError(f"Basket {basket_id} was not found.")
    return basket


def _resolve_courses(
    db: Session, program: DegreeProgramRecord, payload: BasketWrite, basket_id: int | None
) -> list[CourseRecord]:
    """The basket's course rows, after checking membership, duplicates and other baskets in the program."""
    if len(set(payload.course_ids)) != len(payload.course_ids):
        raise CourseValidationError("courseIds", "Each course can only be listed once.")

    program_courses = {course.id: course for course in program.courses}
    unknown = [course_id for course_id in payload.course_ids if course_id not in program_courses]
    if unknown:
        raise CourseValidationError("courseIds", f"Not in {program.name}: {', '.join(unknown)}.")

    taken: dict[str, str] = {}
    for other in program.baskets:
        if other.id != basket_id:
            taken.update({course.id: other.name for course in other.courses})
    clashes = [f"{course_id} (in {taken[course_id]})" for course_id in payload.course_ids if course_id in taken]
    if clashes:
        raise CourseValidationError(
            "courseIds", f"A course can count toward one basket only. Already in another basket: {', '.join(clashes)}."
        )

    courses = [program_courses[course_id] for course_id in payload.course_ids]
    available = sum(course.total_credits for course in courses)
    if payload.required_credits > available:
        raise CourseValidationError(
            "requiredCredits",
            f"The courses in this basket add up to {available} credits, fewer than the {payload.required_credits} required.",
        )
    return courses


def _commit(db: Session, basket: CreditBasketRecord) -> CreditBasket:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise CourseConflictError(f"A basket named '{basket.name}' already exists in this program.") from None
    db.refresh(basket)
    return basket_from_record(basket)


def _check_name_free(db: Session, program_id: str, name: str, basket_id: int | None) -> None:
    query = select(CreditBasketRecord.id).where(
        CreditBasketRecord.program_id == program_id, CreditBasketRecord.name == name
    )
    existing = db.scalar(query)
    if existing is not None and existing != basket_id:
        raise CourseConflictError(f"A basket named '{name}' already exists in this program.")


def list_baskets(db: Session, program_id: str) -> list[CreditBasket]:
    """A program's baskets, oldest first."""
    _get_program(db, program_id)
    query = (
        select(CreditBasketRecord)
        .where(CreditBasketRecord.program_id == program_id)
        .options(selectinload(CreditBasketRecord.courses))
        .order_by(CreditBasketRecord.id)
    )
    return [basket_from_record(basket) for basket in db.scalars(query)]


def create_basket(db: Session, payload: BasketCreate) -> CreditBasket:
    """Create a basket inside a program."""
    program = _get_program(db, payload.program_id)
    _check_name_free(db, program.id, payload.name, None)
    courses = _resolve_courses(db, program, payload, None)
    basket = CreditBasketRecord(
        program_id=program.id, name=payload.name, required_credits=payload.required_credits, courses=courses
    )
    db.add(basket)
    return _commit(db, basket)


def replace_basket(db: Session, basket_id: int, payload: BasketWrite) -> CreditBasket:
    """Replace a basket's name, requirement and courses."""
    basket = _get_basket(db, basket_id)
    program = basket.program
    _check_name_free(db, program.id, payload.name, basket.id)
    courses = _resolve_courses(db, program, payload, basket.id)
    basket.name = payload.name
    basket.required_credits = payload.required_credits
    basket.courses = courses
    return _commit(db, basket)


def delete_basket(db: Session, basket_id: int) -> None:
    """Remove a basket; its courses stay in the catalog."""
    db.delete(_get_basket(db, basket_id))
    db.commit()
