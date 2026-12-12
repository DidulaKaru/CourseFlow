"""Authentication schemas for faculty admin sessions (CF-201).

Students never authenticate (ADR-001); these contracts only cover faculty staff.
"""

from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import Field, field_validator

from app.schemas.curriculum import CamelModel, StrictCamelModel


class UserRole(str, Enum):
    """Roles available to authenticated faculty staff."""

    ADMIN = "ADMIN"
    FACULTY_REVIEWER = "FACULTY_REVIEWER"


# Permission tags the frontend can use to gate admin controls. The backend still
# enforces access through role dependencies; these tags are informational.
ROLE_PERMISSIONS: dict[UserRole, list[str]] = {
    UserRole.ADMIN: [
        "courses:write",
        "baskets:write",
        "accounts:manage",
        "prerequisites:write",
        "extraction:upload",
        "extraction:review",
        "extraction:commit",
    ],
    UserRole.FACULTY_REVIEWER: [
        "extraction:upload",
        "extraction:review",
        "extraction:commit",
    ],
}


class LoginRequest(CamelModel):
    """Credentials submitted to POST /auth/login."""

    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class AuthenticatedUser(CamelModel):
    """Identity and permissions of the active session."""

    username: str
    role: UserRole
    permissions: list[str] = Field(default_factory=list)


class TokenResponse(CamelModel):
    """JWT bearer token issued on login or refresh."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(..., description="Token lifetime in seconds")
    user: AuthenticatedUser


# ==========================================
# Staff account management (ADR-003)
# ==========================================

USERNAME_PATTERN = r"^[a-z0-9][a-z0-9._-]{2,63}$"
MIN_PASSWORD_LENGTH = 12


class AccountSource(str, Enum):
    """Where an account is defined: deployment configuration (read-only here) or the portal."""

    CONFIG = "CONFIG"
    DATABASE = "DATABASE"


class StaffAccountSummary(CamelModel):
    """An account as listed to administrators. Password hashes never leave the server."""

    username: str
    role: UserRole
    source: AccountSource
    created_by: str | None = None
    created_at: datetime | None = None


class StaffAccountCreate(StrictCamelModel):
    """A new portal account (POST /accounts)."""

    username: str = Field(
        ...,
        pattern=USERNAME_PATTERN,
        description="3 to 64 characters: lower-case letters, digits, dots, hyphens or underscores",
    )
    password: str = Field(..., min_length=MIN_PASSWORD_LENGTH, max_length=72)
    role: UserRole

    @field_validator("username", mode="before")
    @classmethod
    def normalize_username(cls, value: object) -> object:
        """Usernames are stored lower-case without surrounding whitespace."""
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        """bcrypt reads at most 72 bytes; accented letters take two or more bytes each."""
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password is too long: use at most 72 bytes (fewer characters if it has accents).")
        return value


class StaffAccountResponse(CamelModel):
    """Standard success envelope for one account."""

    success: Literal[True] = True
    data: StaffAccountSummary


class StaffAccountListResponse(CamelModel):
    """Standard success envelope for every account."""

    success: Literal[True] = True
    data: list[StaffAccountSummary]
