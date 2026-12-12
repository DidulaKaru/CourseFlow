"""Degree program curriculum endpoints. Public: students never authenticate (ADR-001)."""

from fastapi import APIRouter, HTTPException, Response, status

from app.api.deps import DbSession
from app.schemas.curriculum import DegreeProgram, DegreeProgramSummary
from app.services import program_service

router = APIRouter()

# Staff edits must reach students on their next request, so no browser or CDN may serve a stored copy.
NO_STORE = "no-store"
# Tells the planner whether it got the live curriculum or the bundled fallback, which it must not keep as live.
CATALOG_SOURCE_HEADER = "X-Catalog-Source"


@router.get(
    "",
    response_model=list[DegreeProgramSummary],
    summary="List Degree Programs",
    description="High-level summaries of every degree program (database first, then the bundled catalogs).",
)
def list_programs(db: DbSession, response: Response) -> list[DegreeProgramSummary]:
    """Retrieve all degree program summaries."""
    response.headers["Cache-Control"] = NO_STORE
    return program_service.list_program_summaries(db)


@router.get(
    "/{program_id}",
    response_model=DegreeProgram,
    summary="Get Degree Program by ID",
    description=(
        "The complete curriculum for one program, including credit baskets, as stored in the database. "
        "Falls back to the bundled catalog when the database does not hold the program or cannot be reached."
    ),
)
def get_program(program_id: str, db: DbSession, response: Response) -> DegreeProgram:
    """Retrieve the full curriculum graph by program ID."""
    program, source = program_service.read_program_with_source(db, program_id)
    response.headers["Cache-Control"] = NO_STORE
    response.headers[CATALOG_SOURCE_HEADER] = source
    if not program:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Degree program '{program_id}' was not found.",
        )
    return program
