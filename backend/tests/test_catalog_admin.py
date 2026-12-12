"""Replacing the mock curriculum with the real one: program reset, sharing a course, exporting the catalogs (ADR-003)."""

import json

import pytest
from app.core.config import settings
from app.models.curriculum import Course, CreditBasket, DegreeProgram, PrerequisiteRule
from app.models.extraction import ExtractionJob
from fastapi.testclient import TestClient
from scripts.export_catalog import CATALOG_FILES, export_catalogs
from scripts.seed_db import seed_database
from sqlalchemy.orm import Session

PROGRAMS = ["computer-eng", "electrical-eng"]
OTHER = {"computer-eng": "electrical-eng", "electrical-eng": "computer-eng"}


def program_ids(db: Session, program_id: str) -> set[str]:
    db.expire_all()
    program = db.get(DegreeProgram, program_id)
    assert program is not None
    return {course.id for course in program.courses}


def reset(client: TestClient, program_id: str, headers: dict[str, str], confirm: str | None = None):
    return client.post(
        f"/api/v1/catalog/{program_id}/reset", json={"confirmProgramId": confirm or program_id}, headers=headers
    )


@pytest.mark.parametrize("program_id", PROGRAMS)
def test_a_reset_empties_the_program_for_students_and_leaves_the_other_alone(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], program_id: str
):
    seed_database(db_session)
    own, other = program_ids(db_session, program_id), program_ids(db_session, OTHER[program_id])
    shared = own & other
    db_session.add(CreditBasket(program_id=program_id, name="Breadth", required_credits=3, courses=[]))
    db_session.commit()

    response = reset(db_client, program_id, admin_headers)

    assert response.status_code == 200, response.text
    assert response.json()["data"] == {
        "programId": program_id,
        "coursesDetached": len(shared),
        "coursesDeleted": len(own - shared),
        "basketsDeleted": 1,
    }
    served = db_client.get(f"/api/programs/{program_id}")
    assert served.headers["x-catalog-source"] == "database"
    assert served.json()["courses"] == [] and served.json()["baskets"] == []
    assert program_ids(db_session, OTHER[program_id]) == other
    assert {course.id for course in db_session.query(Course)} == other
    assert {rule.course_id for rule in db_session.query(PrerequisiteRule)} <= other


def test_a_reset_keeps_extraction_history_without_the_deleted_course(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str]
):
    seed_database(db_session)
    ce_only = min(program_ids(db_session, "computer-eng") - program_ids(db_session, "electrical-eng"))
    db_session.add(ExtractionJob(id="job-1", filename="mis.pdf", content_type="application/pdf", file_hash="a" * 64,
                                 status="COMMITTED", committed_course_id=ce_only))
    db_session.commit()

    assert reset(db_client, "computer-eng", admin_headers).status_code == 200

    db_session.expire_all()
    job = db_session.get(ExtractionJob, "job-1")
    assert job is not None and job.status == "COMMITTED" and job.committed_course_id is None


def test_a_reset_is_refused_while_another_program_needs_one_of_its_courses(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str]
):
    seed_database(db_session)
    ce_only = min(program_ids(db_session, "computer-eng") - program_ids(db_session, "electrical-eng"))
    ee_only = min(program_ids(db_session, "electrical-eng") - program_ids(db_session, "computer-eng"))
    dependent = db_session.get(Course, ee_only)
    assert dependent is not None
    dependent.prerequisite_rule = {"type": "COURSE", "courseId": ce_only}
    db_session.commit()
    before = program_ids(db_session, "computer-eng")

    response = reset(db_client, "computer-eng", admin_headers)

    assert response.status_code == 409
    assert f"{ee_only} requires {ce_only}" in response.json()["detail"]
    assert program_ids(db_session, "computer-eng") == before


def test_a_reset_needs_the_program_typed_out_and_an_administrator(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], reviewer_headers: dict[str, str]
):
    seed_database(db_session)
    before = program_ids(db_session, "computer-eng")

    wrong = reset(db_client, "computer-eng", admin_headers, confirm="electrical-eng")
    assert wrong.status_code == 422
    assert wrong.json()["detail"][0]["loc"] == ["body", "confirmProgramId"]
    assert reset(db_client, "computer-eng", reviewer_headers).status_code == 403
    assert db_client.post("/api/v1/catalog/computer-eng/reset", json={"confirmProgramId": "computer-eng"}).status_code == 401
    assert reset(db_client, "civil-eng", admin_headers).status_code == 404
    assert program_ids(db_session, "computer-eng") == before


@pytest.mark.parametrize("program_id", PROGRAMS)
def test_an_existing_course_can_join_another_program_and_students_see_it(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], program_id: str
):
    seed_database(db_session)
    candidates = program_ids(db_session, OTHER[program_id]) - program_ids(db_session, program_id)
    course_id = min(candidates)

    added = db_client.put(f"/api/v1/catalog/{program_id}/courses/{course_id}", headers=admin_headers)

    assert added.status_code == 200, added.text
    served = db_client.get(f"/api/programs/{program_id}").json()
    assert course_id in {course["id"] for course in served["courses"]}
    assert course_id in program_ids(db_session, OTHER[program_id])
    again = db_client.put(f"/api/v1/catalog/{program_id}/courses/{course_id}", headers=admin_headers)
    assert again.status_code == 409


def test_adding_a_course_the_catalog_does_not_have_points_to_the_syllabus_flow(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str], reviewer_headers: dict[str, str]
):
    seed_database(db_session)

    missing = db_client.put("/api/v1/catalog/computer-eng/courses/XX9999", headers=admin_headers)
    assert missing.status_code == 404
    assert "Commit its syllabus" in missing.json()["detail"]
    assert db_client.put("/api/v1/catalog/computer-eng/courses/XX9999", headers=reviewer_headers).status_code == 403


def test_a_course_can_be_shared_into_a_program_that_was_reset(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str]
):
    seed_database(db_session)
    ee_course = min(program_ids(db_session, "electrical-eng"))
    assert reset(db_client, "computer-eng", admin_headers).status_code == 200

    assert db_client.put(f"/api/v1/catalog/computer-eng/courses/{ee_course}", headers=admin_headers).status_code == 200
    assert [c["id"] for c in db_client.get("/api/programs/computer-eng").json()["courses"]] == [ee_course]


# ==========================================
# Export back into the catalog files
# ==========================================


def without_description(course: dict) -> dict:
    return {key: value for key, value in course.items() if key != "description"}


def test_exporting_a_freshly_seeded_database_reproduces_the_catalogs(db_session: Session):
    seed_database(db_session)
    # A course shared by both programs is one database row; the catalogs disagree on some shared descriptions,
    # so the export writes the database's one description to both files.
    shared = program_ids(db_session, "computer-eng") & program_ids(db_session, "electrical-eng")

    files = export_catalogs(db_session)

    assert set(files) == set(CATALOG_FILES.values())
    for filename, contents in files.items():
        assert "\r\n" in contents and not contents.endswith("\n")
        exported = json.loads(contents)
        with open(settings.DATA_PROGRAMS_DIR / filename, encoding="utf-8") as f:
            bundled = json.load(f)
        assert {key: value for key, value in exported.items() if key != "courses"} == {
            key: value for key, value in bundled.items() if key != "courses"
        }
        exported_by_id = {course["id"]: course for course in exported["courses"]}
        assert set(exported_by_id) == {course["id"] for course in bundled["courses"]}
        for course in bundled["courses"]:
            if course["id"] in shared:
                assert without_description(exported_by_id[course["id"]]) == without_description(course)
            else:
                assert exported_by_id[course["id"]] == course
        assert [list(course) for course in exported["courses"]] == [list(course) for course in bundled["courses"]]


def test_the_export_carries_staff_edits_and_refuses_a_missing_program(
    db_client: TestClient, db_session: Session, admin_headers: dict[str, str]
):
    seed_database(db_session)
    course_id = min(program_ids(db_session, "electrical-eng"))
    db_client.patch(f"/api/v1/courses/{course_id}", json={"description": "Real syllabus text."}, headers=admin_headers)
    db_session.expire_all()

    exported = json.loads(export_catalogs(db_session)["electrical_engineering.json"])
    assert next(c for c in exported["courses"] if c["id"] == course_id)["description"] == "Real syllabus text."

    db_session.delete(db_session.get(DegreeProgram, "computer-eng"))
    db_session.commit()
    with pytest.raises(ValueError, match="computer-eng"):
        export_catalogs(db_session)
