"""SQLAlchemy model for staff accounts created in the portal (ADR-003)."""

from sqlalchemy import Column, DateTime, String, func

from app.core.database import Base


class StaffAccountRecord(Base):
    """A faculty account an administrator created. Accounts set by deployment configuration are not stored here."""

    __tablename__ = "staff_accounts"

    username = Column(String(64), primary_key=True, doc="Sign-in name, lower-case")
    password_hash = Column(String, nullable=False, doc="Salted bcrypt hash; the password itself is never stored")
    role = Column(String, nullable=False, doc="ADMIN or FACULTY_REVIEWER")
    created_by = Column(String(64), nullable=True, doc="Username of the administrator who created the account")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
