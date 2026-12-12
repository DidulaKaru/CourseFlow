"""Administrative credit basket endpoints. The whole router requires an ADMIN session (ADR-002)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import DbSession, get_current_admin_user
from app.api.v1.endpoints.courses import course_http_error
from app.schemas.curriculum import (
    BasketCreate,
    BasketListResponse,
    BasketResponse,
    BasketWrite,
)
from app.services import basket_service
from app.services.course_service import CourseServiceError

router = APIRouter(dependencies=[Depends(get_current_admin_user)])

_ERROR_RESPONSES: dict[int | str, dict[str, str]] = {
    401: {"description": "Missing, invalid or expired token"},
    403: {"description": "Authenticated but not an administrator"},
    404: {"description": "Basket or degree program not found"},
    409: {"description": "A basket with this name already exists in the program"},
    422: {"description": "Validation failed"},
}


@router.get(
    "",
    response_model=BasketListResponse,
    responses=_ERROR_RESPONSES,
    summary="List Credit Baskets",
    description="A program's credit baskets as stored in the database, oldest first.",
)
def list_baskets(db: DbSession, program_id: Annotated[str, Query(alias="programId")]) -> BasketListResponse:
    """List baskets for the admin editor."""
    try:
        return BasketListResponse(data=basket_service.list_baskets(db, program_id))
    except CourseServiceError as error:
        raise course_http_error(error) from None


@router.post(
    "",
    response_model=BasketResponse,
    status_code=status.HTTP_201_CREATED,
    responses=_ERROR_RESPONSES,
    summary="Create Credit Basket",
    description=(
        "Create a basket in a program. Every course must belong to the program and to no other basket of it, "
        "and the courses must add up to at least requiredCredits."
    ),
)
def create_basket(payload: BasketCreate, db: DbSession) -> BasketResponse:
    """Create a credit basket."""
    try:
        return BasketResponse(data=basket_service.create_basket(db, payload))
    except CourseServiceError as error:
        raise course_http_error(error) from None


@router.put(
    "/{basket_id}",
    response_model=BasketResponse,
    responses=_ERROR_RESPONSES,
    summary="Replace Credit Basket",
    description="Replace a basket's name, credit requirement and courses under the same rules as creation.",
)
def replace_basket(basket_id: int, payload: BasketWrite, db: DbSession) -> BasketResponse:
    """Replace a credit basket."""
    try:
        return BasketResponse(data=basket_service.replace_basket(db, basket_id, payload))
    except CourseServiceError as error:
        raise course_http_error(error) from None


@router.delete(
    "/{basket_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERROR_RESPONSES,
    summary="Delete Credit Basket",
    description="Remove a basket. Its courses stay in the catalog.",
)
def delete_basket(basket_id: int, db: DbSession) -> Response:
    """Delete a credit basket."""
    try:
        basket_service.delete_basket(db, basket_id)
    except CourseServiceError as error:
        raise course_http_error(error) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)
