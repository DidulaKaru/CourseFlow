"""Staff account management endpoints (ADR-003). The whole router requires an ADMIN session."""

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.deps import AdminUser, DbSession, get_current_admin_user
from app.schemas.auth import (
    StaffAccountCreate,
    StaffAccountListResponse,
    StaffAccountResponse,
)
from app.services import account_service
from app.services.account_service import (
    AccountConflictError,
    AccountError,
    AccountNotFoundError,
)

router = APIRouter(dependencies=[Depends(get_current_admin_user)])

_ERROR_RESPONSES: dict[int | str, dict[str, str]] = {
    401: {"description": "Missing, invalid or expired token"},
    403: {"description": "Authenticated but not an administrator"},
    404: {"description": "Account not found"},
    409: {"description": "Username taken, or the account cannot be changed here"},
    422: {"description": "Validation failed"},
}


def account_http_error(error: AccountError) -> HTTPException:
    """Translate service errors into HTTP responses."""
    if isinstance(error, AccountNotFoundError):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error))
    if isinstance(error, AccountConflictError):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error))
    raise error


@router.get(
    "",
    response_model=StaffAccountListResponse,
    responses=_ERROR_RESPONSES,
    summary="List Staff Accounts",
    description="Every account that can sign in: configured ones first, then those created in the portal.",
)
def list_accounts(db: DbSession) -> StaffAccountListResponse:
    """List staff accounts."""
    return StaffAccountListResponse(data=account_service.list_accounts(db))


@router.post(
    "",
    response_model=StaffAccountResponse,
    status_code=status.HTTP_201_CREATED,
    responses=_ERROR_RESPONSES,
    summary="Create Staff Account",
    description="Create an administrator or lecturer account with a username and a password of 12 or more characters.",
)
def create_account(payload: StaffAccountCreate, db: DbSession, user: AdminUser) -> StaffAccountResponse:
    """Create a portal account."""
    try:
        return StaffAccountResponse(data=account_service.create_account(db, payload, user.username))
    except AccountError as error:
        raise account_http_error(error) from None


@router.delete(
    "/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERROR_RESPONSES,
    summary="Delete Staff Account",
    description="Remove a portal account; its sessions stop working at once. Configured accounts are refused.",
)
def delete_account(username: str, db: DbSession, user: AdminUser) -> Response:
    """Delete a portal account."""
    try:
        account_service.delete_account(db, username, user.username)
    except AccountError as error:
        raise account_http_error(error) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)
