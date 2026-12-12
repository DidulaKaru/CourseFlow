"""Student program reads come from PostgreSQL, with the bundled catalogs as the fallback (ADR-003)."""

import json

import pytest
from app.core.config import settings
from app.models.curriculum import Course, CreditBasket, DegreeProgram
from fastapi.testclient import TestClient
from scripts.seed_db import seed_database
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

PROGRAMS = {"computer-eng": "computer_engineering.json", "electrical-eng": "electrical_engineering.json"}


def catalog(program_id: str) -> dict:
    with open(settings.DATA_PROGRAMS_DIR / PROGRAMS[program_id], encoding="utf-8") as f:
        return json.load(f)


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_a_seeded_program_matches_its_catalog(db_client: TestClient, db_session: Session, program_id: str):
    seed_database(db_session)
    served = db_client.get(f"/api/programs/{program_id}").json()
    bundled = catalog(program_id)

    by_id = {course["id"]: course for course in bundled["courses"]}
    assert {course["id"] for course in served["courses"]} == set(by_id)
    for course in served["courses"]:
        expected = by_id[course["id"]]
        for field in ("title", "totalCredits", "type", "prerequisiteRule", "creditDistribution", "recommendedSemester"):
            assert course[field] == expected[field], (course["id"], field)
    assert served["baskets"] == []


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_portal_edits_reach_students(db_client: TestClient, db_session: Session, program_id: str):
    seed_database(db_session)
    program = db_session.get(DegreeProgram, program_id)
    assert program is not None
    course = next(c for c in program.courses if c.type == "TECHNICAL_ELECTIVE")
    course.type = "GENERAL_ELECTIVE"
    db_session.add(CreditBasket(program=program, name="Breadth", required_credits=course.total_credits, courses=[course]))
    db_session.commit()

    served = db_client.get(f"/api/programs/{program_id}").json()
    assert next(c for c in served["courses"] if c["id"] == course.id)["type"] == "GENERAL_ELECTIVE"
    assert [(b["name"], b["courseIds"]) for b in served["baskets"]] == [("Breadth", [course.id])]


def test_programs_missing_from_the_database_come_from_the_catalog(db_client: TestClient, db_session: Session):
    db_session.add(DegreeProgram(id="computer-eng", name="CE from the database", department="Computer Engineering"))
    db_session.commit()

    assert db_client.get("/api/programs/computer-eng").json()["name"] == "CE from the database"
    assert db_client.get("/api/programs/electrical-eng").json()["name"] == catalog("electrical-eng")["name"]
    summaries = db_client.get("/api/programs").json()
    assert [s["id"] for s in summaries] == ["computer-eng", "electrical-eng"]
    assert summaries[0]["name"] == "CE from the database"


def test_an_unreachable_database_falls_back_to_the_catalog(
    db_client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    seed_database(db_session)

    def unreachable(*_args: object, **_kwargs: object) -> None:
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(Session, "scalars", unreachable)
    for program_id in PROGRAMS:
        served = db_client.get(f"/api/programs/{program_id}")
        assert served.status_code == 200
        assert len(served.json()["courses"]) == len(catalog(program_id)["courses"])
    assert [s["id"] for s in db_client.get("/api/programs").json()] == list(PROGRAMS)


def test_unknown_programs_are_still_404(db_client: TestClient):
    assert db_client.get("/api/programs/no-such-program").status_code == 404
    assert db_client.get("/api/programs/bad$id").status_code == 404


# ==========================================
# Plan validation counts basket requirements
# ==========================================


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_graduation_needs_every_basket_met(db_client: TestClient, db_session: Session, program_id: str):
    seed_database(db_session)
    program = db_session.get(DegreeProgram, program_id)
    assert program is not None
    general: list[Course] = [c for c in program.courses if c.type == "GENERAL_ELECTIVE"][:2]
    technical = [c.id for c in program.courses if c.type == "TECHNICAL_ELECTIVE"]
    required = sum(c.total_credits for c in general)
    db_session.add(CreditBasket(program=program, name="General electives", required_credits=required, courses=general))
    db_session.commit()

    def validate(selected: list[str]) -> dict:
        response = db_client.post("/api/plans/validate", json={"programId": program_id, "selectedElectiveIds": selected})
        assert response.status_code == 200, response.text
        return response.json()

    # Every technical elective clears the overall total, but not the general elective basket.
    without_basket = validate(technical)
    assert without_basket["totalPlannedCredits"] >= without_basket["totalCreditsRequired"]
    assert without_basket["baskets"][0] == {
        "basketId": without_basket["baskets"][0]["basketId"],
        "name": "General electives",
        "requiredCredits": required,
        "plannedCredits": 0,
        "isSatisfied": False,
    }
    assert without_basket["isGraduationEligible"] is False
    assert f"General electives: 0 of {required} required credits planned." in without_basket["warnings"]

    with_basket = validate([*technical, *(c.id for c in general)])
    assert with_basket["baskets"][0]["plannedCredits"] == required
    assert with_basket["baskets"][0]["isSatisfied"] is True
    assert with_basket["isGraduationEligible"] is True


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_both_elective_types_are_optional_in_a_plan(client: TestClient, program_id: str):
    courses = catalog(program_id)["courses"]
    fixed = sum(c["totalCredits"] for c in courses if c["type"] not in ("GENERAL_ELECTIVE", "TECHNICAL_ELECTIVE"))
    general = next(c for c in courses if c["type"] == "GENERAL_ELECTIVE")
    technical = next(c for c in courses if c["type"] == "TECHNICAL_ELECTIVE")

    def planned(selected: list[str]) -> int:
        body = {"programId": program_id, "selectedElectiveIds": selected}
        return client.post("/api/plans/validate", json=body).json()["totalPlannedCredits"]

    assert planned([]) == fixed
    assert planned([general["id"], technical["id"]]) == fixed + general["totalCredits"] + technical["totalCredits"]


# ==========================================
# Catalog classification
# ==========================================


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_catalog_electives_are_general_or_technical_by_code(program_id: str):
    bundled = catalog(program_id)
    assert bundled["baskets"] == []
    types = {course["type"] for course in bundled["courses"]}
    assert "ELECTIVE" not in types
    for course in bundled["courses"]:
        if course["type"] in ("GENERAL_ELECTIVE", "TECHNICAL_ELECTIVE"):
            expected = "GENERAL_ELECTIVE" if course["code"].startswith("IS") else "TECHNICAL_ELECTIVE"
            assert course["type"] == expected, course["code"]


# ==========================================
# Admin changes stay visible to students (production readiness)
# ==========================================


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_every_portal_edit_reaches_students_through_the_api(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], program_id: str
):
    seed_database(db_session)
    courses = db_client.get(f"/api/programs/{program_id}").json()["courses"]
    course = next(c for c in courses if c["type"] == "TECHNICAL_ELECTIVE" and c["durationSemesters"] == 1)
    earlier = next(c for c in courses if c["recommendedSemester"] < course["recommendedSemester"])

    edits = [
        db_client.patch(
            f"/api/v1/courses/{course['id']}",
            json={"description": "Revised by the faculty.", "type": "GENERAL_ELECTIVE"},
            headers=admin_headers,
        ),
        db_client.put(
            f"/api/v1/courses/{course['id']}/prerequisites",
            json={"type": "COURSE", "courseId": earlier["id"]},
            headers=admin_headers,
        ),
        db_client.post(
            "/api/v1/baskets",
            json={"programId": program_id, "name": "Breadth", "requiredCredits": course["totalCredits"], "courseIds": [course["id"]]},
            headers=admin_headers,
        ),
    ]
    assert [edit.status_code for edit in edits] == [200, 200, 201]

    served = db_client.get(f"/api/programs/{program_id}").json()
    seen = next(c for c in served["courses"] if c["id"] == course["id"])
    assert seen["description"] == "Revised by the faculty."
    assert seen["type"] == "GENERAL_ELECTIVE"
    assert seen["prerequisiteRule"] == {"type": "COURSE", "courseId": earlier["id"]}
    assert [(b["name"], b["courseIds"]) for b in served["baskets"]] == [("Breadth", [course["id"]])]


@pytest.mark.parametrize("program_id", list(PROGRAMS))
def test_reseeding_never_overwrites_what_staff_changed(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], program_id: str
):
    seed_database(db_session)
    course_id = catalog(program_id)["courses"][0]["id"]
    edited = db_client.patch(f"/api/v1/courses/{course_id}", json={"description": "Real syllabus text."}, headers=admin_headers)
    assert edited.status_code == 200

    stats = seed_database(db_session)

    assert stats["courses_upserted"] == 0
    assert stats["courses_kept"] > 0
    served = db_client.get(f"/api/programs/{program_id}").json()
    assert next(c for c in served["courses"] if c["id"] == course_id)["description"] == "Real syllabus text."


def test_students_never_get_a_stored_copy_of_the_curriculum(db_client: TestClient, db_session: Session):
    seed_database(db_session)

    assert db_client.get("/api/programs").headers["cache-control"] == "no-store"
    for program_id in PROGRAMS:
        response = db_client.get(f"/api/programs/{program_id}")
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-catalog-source"] == "database"


def test_the_bundled_fallback_is_labelled_so_the_planner_does_not_keep_it(
    db_client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    assert db_client.get("/api/programs/computer-eng").headers["x-catalog-source"] == "bundled"

    seed_database(db_session)

    def unreachable(*_args: object, **_kwargs: object) -> None:
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(Session, "scalars", unreachable)
    assert db_client.get("/api/programs/electrical-eng").headers["x-catalog-source"] == "bundled"


def test_a_planner_on_another_origin_can_read_the_catalog_source(client: TestClient):
    response = client.get("/api/programs/computer-eng", headers={"Origin": "https://courseflow.pages.dev"})
    assert "x-catalog-source" in response.headers["access-control-expose-headers"].lower()
