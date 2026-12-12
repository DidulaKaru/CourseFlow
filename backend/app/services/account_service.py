"""Staff account management for administrators (ADR-003).

Configured accounts (environment variables) are listed but never changed here. Portal accounts live in
``staff_accounts`` with bcrypt hashes; deleting one revokes its live tokens, because every request looks the
account up again.
"""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import get_staff_accounts, hash_password
from app.models.accounts import StaffAccountRecord
from app.schemas.auth import (
    AccountSource,
    StaffAccountCreate,
    StaffAccountSummary,
    UserRole,
)


class AccountError(Exception):
    """Base class for expected, client-facing account errors."""


class AccountNotFoundError(AccountError):
    """No portal account has this username."""


class AccountConflictError(AccountError):
    """The username is taken, or the account cannot be changed here."""


def _summary(record: StaffAccountRecord) -> StaffAccountSummary:
    return StaffAccountSummary(
        username=record.username,
        role=UserRole(record.role),
        source=AccountSource.DATABASE,
        created_by=record.created_by,
        created_at=record.created_at,
    )


def list_accounts(db: Session) -> list[StaffAccountSummary]:
    """Configured accounts first, then portal accounts by username."""
    configured = [
        StaffAccountSummary(username=account.username, role=account.role, source=AccountSource.CONFIG)
        for account in get_staff_accounts().values()
    ]
    records = db.scalars(select(StaffAccountRecord).order_by(StaffAccountRecord.username))
    return configured + [_summary(record) for record in records]


def create_account(db: Session, payload: StaffAccountCreate, created_by: str) -> StaffAccountSummary:
    """Store a new portal account with a bcrypt hash of its password."""
    if payload.username in get_staff_accounts() or db.get(StaffAccountRecord, payload.username):
        raise AccountConflictError(f"The username '{payload.username}' is already taken.")
    record = StaffAccountRecord(
        username=payload.username,
        password_hash=hash_password(payload.password),
        role=payload.role.value,
        created_by=created_by,
    )
    db.add(record)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AccountConflictError(f"The username '{payload.username}' is already taken.") from None
    db.refresh(record)
    return _summary(record)


def delete_account(db: Session, username: str, acting_username: str) -> None:
    """Remove a portal account. Configured accounts and the administrator's own account are refused."""
    if username in get_staff_accounts():
        raise AccountConflictError(
            f"'{username}' is set in the deployment configuration and can only be removed there."
        )
    if username == acting_username:
        raise AccountConflictError("You can't delete the account you're signed in with.")
    record = db.get(StaffAccountRecord, username)
    if record is None:
        raise AccountNotFoundError(f"No account named '{username}'.")
    db.delete(record)
    db.commit()
