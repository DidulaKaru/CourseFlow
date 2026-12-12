"""Staff account management (ADR-003): administrators create and remove portal accounts."""

import pytest
from app.core.security import verify_password
from app.models.accounts import StaffAccountRecord
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

NEW_PASSWORD = "a-long-lecturer-password"


def create(client: TestClient, headers: dict[str, str], **overrides: object):
    payload = {"username": "nimal.perera", "password": NEW_PASSWORD, "role": "FACULTY_REVIEWER", **overrides}
    return client.post("/api/v1/accounts", json=payload, headers=headers)


def login(client: TestClient, username: str, password: str):
    return client.post("/api/v1/auth/login", json={"username": username, "password": password})


def test_lists_configured_accounts_first(db_client: TestClient, admin_headers: dict[str, str]):
    accounts = db_client.get("/api/v1/accounts", headers=admin_headers).json()["data"]
    assert [(a["username"], a["role"], a["source"]) for a in accounts] == [
        ("admin", "ADMIN", "CONFIG"),
        ("reviewer", "FACULTY_REVIEWER", "CONFIG"),
    ]
    assert all("passwordHash" not in account for account in accounts)


@pytest.mark.parametrize(("role", "admin_status"), [("FACULTY_REVIEWER", 403), ("ADMIN", 200)])
def test_a_created_account_signs_in_with_its_role(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], role: str, admin_status: int
):
    created = create(db_client, admin_headers, username="  Nimal.Perera ", role=role)
    assert created.status_code == 201, created.text
    assert created.json()["data"] == {
        "username": "nimal.perera",
        "role": role,
        "source": "DATABASE",
        "createdBy": "admin",
        "createdAt": created.json()["data"]["createdAt"],
    }

    record = db_session.get(StaffAccountRecord, "nimal.perera")
    assert record is not None
    assert record.password_hash != NEW_PASSWORD
    assert verify_password(NEW_PASSWORD, record.password_hash)

    signed_in = login(db_client, "nimal.perera", NEW_PASSWORD)
    assert signed_in.status_code == 200, signed_in.text
    assert signed_in.json()["user"]["role"] == role
    headers = {"Authorization": f"Bearer {signed_in.json()['accessToken']}"}
    assert db_client.get("/api/v1/auth/me", headers=headers).json()["username"] == "nimal.perera"
    assert db_client.get("/api/v1/accounts", headers=headers).status_code == admin_status
    assert db_client.post("/api/v1/auth/refresh", headers=headers).status_code == 200

    assert login(db_client, "nimal.perera", "wrong-password-entirely").status_code == 401


def test_usernames_are_unique_including_configured_accounts(db_client: TestClient, admin_headers: dict[str, str]):
    assert create(db_client, admin_headers).status_code == 201
    assert create(db_client, admin_headers).status_code == 409
    assert create(db_client, admin_headers, username="reviewer").status_code == 409


@pytest.mark.parametrize(
    "overrides",
    [
        {"password": "too-short"},
        {"username": "ab"},
        {"username": "has space"},
        {"role": "STUDENT"},
        {"password": "é" * 40},  # 80 bytes: past bcrypt's limit
    ],
)
def test_invalid_accounts_are_rejected(db_client: TestClient, admin_headers: dict[str, str], overrides: dict):
    assert create(db_client, admin_headers, **overrides).status_code == 422


def test_deleting_an_account_ends_its_sessions(db_client: TestClient, admin_headers: dict[str, str]):
    create(db_client, admin_headers)
    token = login(db_client, "nimal.perera", NEW_PASSWORD).json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    assert db_client.delete("/api/v1/accounts/nimal.perera", headers=admin_headers).status_code == 204
    assert db_client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert login(db_client, "nimal.perera", NEW_PASSWORD).status_code == 401
    assert db_client.delete("/api/v1/accounts/nimal.perera", headers=admin_headers).status_code == 404


def test_configured_and_own_accounts_cannot_be_deleted(db_client: TestClient, admin_headers: dict[str, str]):
    assert db_client.delete("/api/v1/accounts/reviewer", headers=admin_headers).status_code == 409
    assert db_client.delete("/api/v1/accounts/admin", headers=admin_headers).status_code == 409

    create(db_client, admin_headers, username="second.admin", role="ADMIN")
    token = login(db_client, "second.admin", NEW_PASSWORD).json()["accessToken"]
    own = db_client.delete("/api/v1/accounts/second.admin", headers={"Authorization": f"Bearer {token}"})
    assert own.status_code == 409


def test_only_administrators_manage_accounts(db_client: TestClient, reviewer_headers: dict[str, str]):
    assert db_client.get("/api/v1/accounts").status_code == 401
    assert db_client.get("/api/v1/accounts", headers=reviewer_headers).status_code == 403
    assert create(db_client, reviewer_headers).status_code == 403
    assert db_client.delete("/api/v1/accounts/anyone", headers=reviewer_headers).status_code == 403


def test_configured_accounts_still_sign_in_when_the_database_is_down(
    db_client: TestClient, admin_headers: dict[str, str], monkeypatch: pytest.MonkeyPatch
):
    def unreachable(*_args: object, **_kwargs: object) -> None:
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(Session, "get", unreachable)
    assert db_client.get("/api/v1/auth/me", headers=admin_headers).json()["username"] == "admin"
    assert login(db_client, "admin", "admin-test-password").status_code == 200
    assert login(db_client, "nobody", "whatever-password").status_code == 401
