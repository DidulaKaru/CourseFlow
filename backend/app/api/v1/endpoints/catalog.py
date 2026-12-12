"""Catalog maintenance endpoints for replacing the mock curriculum (ADR-003). The whole router requires an ADMIN session.

These live apart from ``/programs``, which stays public and must never take an auth dependency (ADR-002).
"""

from fastapi import APIRouter, Depends

from app.api.deps import DbSession, get_current_admin_user
from app.api.v1.endpoints.courses import course_http_error
from app.schemas.curriculum import (
    CourseResponse,
    ProgramResetRequest,
    ProgramResetResponse,
)
from app.services import catalog_admin_service
from app.services.course_service import CourseServiceError

router = APIRouter(dependencies=[Depends(get_current_admin_user)])

_ERROR_RESPONSES: dict[int | str, dict[str, str]] = {
    401: {"description": "Missing, invalid or expired token"},
    403: {"description": "Authenticated but not an administrator"},
    404: {"description": "Course or degree program not found"},
    409: {"description": "The change conflicts with the catalog"},
    422: {"description": "Validation failed"},
}


@router.post(
    "/{program_id}/reset",
    response_model=ProgramResetResponse,
    responses=_ERROR_RESPONSES,
    summary="Reset a Program's Curriculum",
    description=(
        "Removes every course and credit basket from the program in one transaction, so the real catalog can be "
        "committed in its place. Courses that another program also holds are only detached. Requires the program "
        "ID as confirmation, and is refused with 409 while another program still requires a course it would delete."
    ),
)
def reset_program(program_id: str, payload: ProgramResetRequest, db: DbSession) -> ProgramResetResponse:
    """Empty a program before importing its real courses."""
    try:
        return ProgramResetResponse(
            data=catalog_admin_service.reset_program(db, program_id, payload.confirm_program_id)
        )
    except CourseServiceError as error:
        raise course_http_error(error) from error


@router.put(
    "/{program_id}/courses/{course_id}",
    response_model=CourseResponse,
    responses=_ERROR_RESPONSES,
    summary="Add an Existing Course to a Program",
    description=(
        "Makes a course already in the catalog part of this program too. The course stays one shared record, so "
        "later edits apply to every program that holds it."
    ),
)
def add_course_to_program(program_id: str, course_id: str, db: DbSession) -> CourseResponse:
    """Share an existing course with another program."""
    try:
        return CourseResponse(data=catalog_admin_service.add_course_to_program(db, program_id, course_id))
    except CourseServiceError as error:
        raise course_http_error(error) from error
