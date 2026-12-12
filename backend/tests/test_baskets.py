"""Admin credit basket endpoints and the student-facing baskets they produce."""

import pytest
from fastapi.testclient import TestClient
from scripts.seed_db import seed_database
from sqlalchemy.orm import Session

PROGRAMS = ["computer-eng", "electrical-eng"]


@pytest.fixture
def seeded(db_session: Session) -> Session:
    """Both bundled catalogs in the test database."""
    seed_database(db_session)
    return db_session


def electives(client: TestClient, program_id: str, course_type: str) -> list[dict]:
    program = client.get(f"/api/programs/{program_id}").json()
    return [course for course in program["courses"] if course["type"] == course_type]


def create(client: TestClient, headers: dict[str, str], **overrides: object) -> dict:
    response = client.post("/api/v1/baskets", json=overrides, headers=headers)
    return {"status": response.status_code, "body": response.json()}


@pytest.mark.parametrize("program_id", PROGRAMS)
def test_admin_creates_a_basket_students_then_see(
    db_client: TestClient, seeded: Session, admin_headers: dict[str, str], program_id: str
):
    general = electives(db_client, program_id, "GENERAL_ELECTIVE")[:3]
    course_ids = [course["id"] for course in general]
    required = sum(course["totalCredits"] for course in general)

    created = create(
        db_client, admin_headers, programId=program_id, name="Management electives",
        requiredCredits=required, courseIds=[course_id.lower() for course_id in course_ids],
    )
    assert created["status"] == 201, created["body"]
    basket = created["body"]["data"]
    assert basket["name"] == "Management electives"
    assert basket["requiredCredits"] == required
    assert sorted(basket["courseIds"]) == sorted(course_ids)

    listed = db_client.get(f"/api/v1/baskets?programId={program_id}", headers=admin_headers).json()["data"]
    assert [item["id"] for item in listed] == [basket["id"]]

    public = db_client.get(f"/api/programs/{program_id}").json()
    assert public["baskets"] == [basket]


def test_replace_and_delete_a_basket(db_client: TestClient, seeded: Session, admin_headers: dict[str, str]):
    technical = electives(db_client, "electrical-eng", "TECHNICAL_ELECTIVE")
    first = create(
        db_client, admin_headers, programId="electrical-eng", name="Power",
        requiredCredits=2, courseIds=[technical[0]["id"]],
    )["body"]["data"]

    replaced = db_client.put(
        f"/api/v1/baskets/{first['id']}",
        json={"name": "Power systems", "requiredCredits": 4, "courseIds": [technical[0]["id"], technical[1]["id"]]},
        headers=admin_headers,
    )
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["data"]["name"] == "Power systems"
    assert len(replaced.json()["data"]["courseIds"]) == 2

    assert db_client.delete(f"/api/v1/baskets/{first['id']}", headers=admin_headers).status_code == 204
    assert db_client.get("/api/programs/electrical-eng").json()["baskets"] == []
    # The courses stay in the catalog.
    assert technical[0]["id"] in {c["id"] for c in db_client.get("/api/programs/electrical-eng").json()["courses"]}
    assert db_client.delete(f"/api/v1/baskets/{first['id']}", headers=admin_headers).status_code == 404


def test_a_course_counts_toward_one_basket_per_program(
    db_client: TestClient, seeded: Session, admin_headers: dict[str, str]
):
    general = electives(db_client, "computer-eng", "GENERAL_ELECTIVE")
    shared = general[0]["id"]
    create(db_client, admin_headers, programId="computer-eng", name="Arts", requiredCredits=1, courseIds=[shared])

    clash = create(
        db_client, admin_headers, programId="computer-eng", name="Humanities", requiredCredits=1, courseIds=[shared]
    )
    assert clash["status"] == 422
    assert "Arts" in clash["body"]["detail"][0]["msg"]

    # The same course may sit in a basket of another program that also offers it.
    ee_ids = {course["id"] for course in db_client.get("/api/programs/electrical-eng").json()["courses"]}
    shared_with_ee = next(course["id"] for course in general if course["id"] in ee_ids)
    other_program = create(
        db_client, admin_headers, programId="electrical-eng", name="Arts", requiredCredits=1, courseIds=[shared_with_ee]
    )
    assert other_program["status"] == 201, other_program["body"]


@pytest.mark.parametrize(
    ("overrides", "status", "field"),
    [
        ({"courseIds": ["XX9999"]}, 422, "courseIds"),
        ({"requiredCredits": 999}, 422, "requiredCredits"),
        ({"requiredCredits": 0}, 422, "requiredCredits"),
        ({"courseIds": []}, 422, "courseIds"),
        ({"name": "   "}, 422, "name"),
        ({"programId": "no-such-program"}, 404, None),
    ],
)
def test_basket_rules_are_enforced(
    db_client: TestClient, seeded: Session, admin_headers: dict[str, str], overrides: dict, status: int, field: str | None
):
    technical = electives(db_client, "computer-eng", "TECHNICAL_ELECTIVE")[0]
    payload = {"programId": "computer-eng", "name": "Networks", "requiredCredits": 1, "courseIds": [technical["id"]]}
    result = create(db_client, admin_headers, **{**payload, **overrides})
    assert result["status"] == status, result["body"]
    if field:
        assert field in [part for issue in result["body"]["detail"] for part in issue["loc"]]


def test_courses_from_another_program_and_duplicates_are_rejected(
    db_client: TestClient, seeded: Session, admin_headers: dict[str, str]
):
    ce_ids = {course["id"] for course in db_client.get("/api/programs/computer-eng").json()["courses"]}
    ee_only = next(c["id"] for c in electives(db_client, "electrical-eng", "TECHNICAL_ELECTIVE") if c["id"] not in ce_ids)
    foreign = create(db_client, admin_headers, programId="computer-eng", name="X", requiredCredits=1, courseIds=[ee_only])
    assert foreign["status"] == 422
    assert ee_only in foreign["body"]["detail"][0]["msg"]

    ce_course = electives(db_client, "computer-eng", "TECHNICAL_ELECTIVE")[0]["id"]
    duplicate = create(
        db_client, admin_headers, programId="computer-eng", name="X", requiredCredits=1, courseIds=[ce_course, ce_course]
    )
    assert duplicate["status"] == 422


def test_basket_names_are_unique_within_a_program(
    db_client: TestClient, seeded: Session, admin_headers: dict[str, str]
):
    technical = electives(db_client, "computer-eng", "TECHNICAL_ELECTIVE")
    create(db_client, admin_headers, programId="computer-eng", name="Core tech", requiredCredits=1,
           courseIds=[technical[0]["id"]])
    again = create(db_client, admin_headers, programId="computer-eng", name="Core tech", requiredCredits=1,
                   courseIds=[technical[1]["id"]])
    assert again["status"] == 409


def test_only_administrators_manage_baskets(
    db_client: TestClient, seeded: Session, reviewer_headers: dict[str, str]
):
    assert db_client.get("/api/v1/baskets?programId=computer-eng").status_code == 401
    assert db_client.get("/api/v1/baskets?programId=computer-eng", headers=reviewer_headers).status_code == 403
    denied = db_client.post(
        "/api/v1/baskets",
        json={"programId": "computer-eng", "name": "X", "requiredCredits": 1, "courseIds": ["IS3322"]},
        headers=reviewer_headers,
    )
    assert denied.status_code == 403
