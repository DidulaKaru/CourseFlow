"""Student-facing program reads (ADR-003).

PostgreSQL is the source of truth, so course edits, general / technical elective types and credit baskets made in the
staff portal reach students. The bundled JSON catalogs are the fallback for a program the database does not hold
(an unseeded database) or when the database cannot be reached, so the planner keeps working through an outage.
"""

import json
import logging
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Literal

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.curriculum import Course as CourseRecord
from app.models.curriculum import CreditBasket as CreditBasketRecord
from app.models.curriculum import DegreeProgram as DegreeProgramRecord
from app.schemas.curriculum import (
    Course,
    CreditBasket,
    DegreeProgram,
    DegreeProgramSummary,
)
from app.services.course_service import to_admin_course

logger = logging.getLogger(__name__)

CatalogSource = Literal["database", "bundled"]

SAFE_ID_REGEX = re.compile(r"^[a-zA-Z0-9_-]+$")

PROGRAM_FILE_MAP: dict[str, str] = {
    "computer-eng": "computer_engineering.json",
    "computer_engineering": "computer_engineering.json",
    "electrical-eng": "electrical_engineering.json",
    "electrical_engineering": "electrical_engineering.json",
}


# ==========================================
# Bundled JSON catalogs (fallback)
# ==========================================


def _catalog_dirs() -> list[Path]:
    return [settings.DATA_PROGRAMS_DIR, Path(__file__).resolve().parent.parent.parent / "data" / "programs"]


def _read_catalog_file(path: Path) -> DegreeProgram | None:
    try:
        with open(path, encoding="utf-8") as f:
            return DegreeProgram.model_validate(json.load(f))
    except (OSError, json.JSONDecodeError, ValueError) as error:
        logger.warning("Failed to load program catalog %s: %s", path, error)
        return None


def _catalog_programs() -> Iterator[DegreeProgram]:
    for base_dir in _catalog_dirs():
        if base_dir.exists():
            for path in sorted(base_dir.glob("*.json")):
                program = _read_catalog_file(path)
                if program is not None:
                    yield program


def load_catalog_program(program_id: str) -> DegreeProgram | None:
    """A degree program from the bundled JSON catalogs, or None."""
    if not SAFE_ID_REGEX.match(program_id):
        return None

    filename_variants = [
        PROGRAM_FILE_MAP.get(program_id),
        f"{program_id}.json",
        f"{program_id.replace('-', '_')}.json",
        f"{program_id.replace('_', '-')}.json",
    ]
    for variant in filename_variants:
        if not variant:
            continue
        for base_dir in _catalog_dirs():
            target_path = base_dir / variant
            if target_path.exists():
                program = _read_catalog_file(target_path)
                if program and (program.id == program_id or variant == PROGRAM_FILE_MAP.get(program_id)):
                    return program

    return next((program for program in _catalog_programs() if program.id == program_id), None)


# ==========================================
# PostgreSQL
# ==========================================


def basket_from_record(basket: CreditBasketRecord) -> CreditBasket:
    """Convert an ORM basket row into the public contract."""
    return CreditBasket(
        id=basket.id,
        name=basket.name,
        required_credits=basket.required_credits,
        course_ids=[course.id for course in basket.courses],
    )


def _program_from_record(program: DegreeProgramRecord) -> DegreeProgram:
    return DegreeProgram(
        id=program.id,
        name=program.name,
        department=program.department,
        total_credits_required=program.total_credits_required,
        min_credits_per_semester=program.min_credits_per_semester,
        max_credits_per_semester=program.max_credits_per_semester,
        semesters_count=program.semesters_count,
        baskets=[basket_from_record(basket) for basket in program.baskets],
        courses=[Course.model_validate(to_admin_course(course).model_dump(exclude={"updated_at"})) for course in program.courses],
    )


def _load_database_program(db: Session, program_id: str) -> DegreeProgram | None:
    query = (
        select(DegreeProgramRecord)
        .where(DegreeProgramRecord.id == program_id)
        .options(
            selectinload(DegreeProgramRecord.courses).selectinload(CourseRecord.credit_distribution),
            selectinload(DegreeProgramRecord.baskets).selectinload(CreditBasketRecord.courses),
        )
    )
    program = db.scalars(query).first()
    return _program_from_record(program) if program else None


def _database_unavailable(db: Session, error: SQLAlchemyError) -> None:
    logger.warning("Program database unavailable, serving the bundled catalog: %s", error)
    db.rollback()


def read_program_with_source(db: Session, program_id: str) -> tuple[DegreeProgram | None, CatalogSource]:
    """The program as stored in PostgreSQL, else from the bundled catalog, and which of the two answered."""
    if not SAFE_ID_REGEX.match(program_id):
        return None, "bundled"
    try:
        program = _load_database_program(db, program_id)
    except SQLAlchemyError as error:
        _database_unavailable(db, error)
        program = None
    if program is not None:
        return program, "database"
    return load_catalog_program(program_id), "bundled"


def read_program(db: Session, program_id: str) -> DegreeProgram | None:
    """The program as stored in PostgreSQL, else from the bundled catalog, else None."""
    return read_program_with_source(db, program_id)[0]


def _summary(program: DegreeProgram | DegreeProgramRecord) -> DegreeProgramSummary:
    if isinstance(program, DegreeProgramRecord):
        return DegreeProgramSummary(
            id=program.id,
            name=program.name,
            department=program.department,
            total_credits_required=program.total_credits_required,
            min_credits_per_semester=program.min_credits_per_semester,
            max_credits_per_semester=program.max_credits_per_semester,
            semesters_count=program.semesters_count,
        )
    return DegreeProgramSummary.model_validate(program.model_dump(exclude={"courses", "baskets"}))


def list_program_summaries(db: Session) -> list[DegreeProgramSummary]:
    """Every program in PostgreSQL, then any bundled catalog program the database does not hold."""
    summaries: list[DegreeProgramSummary] = []
    try:
        records = db.scalars(select(DegreeProgramRecord).order_by(DegreeProgramRecord.id)).all()
        summaries = [_summary(record) for record in records]
    except SQLAlchemyError as error:
        _database_unavailable(db, error)

    seen_ids = {summary.id for summary in summaries}
    for program in _catalog_programs():
        if program.id not in seen_ids:
            seen_ids.add(program.id)
            summaries.append(_summary(program))
    return summaries
