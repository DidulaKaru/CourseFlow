"""CF-208: who may read admin data. Course reads are ADMIN-only; the job list and stored documents are open to
every faculty staff role (ADMIN and FACULTY_REVIEWER); anonymous callers get 401; student routes stay public."""

import pytest
from app.models.curriculum import DegreeProgram
from app.models.extraction import ExtractionJob as ExtractionJobRecord
from app.services.extraction_service import PDF_CONTENT_TYPE
from fastapi.testclient import TestClient
from scripts.seed_db import seed_database
from sqlalchemy.orm import Session

PDF_BYTES = b"%PDF-1.7\n% CF-208 access fixture\n"
PROGRAM_IDS = ["computer-eng", "electrical-eng"]


@pytest.fixture
def seeded_job(db_session: Session) -> str:
    """Both real catalogs plus one EXTRACTED job with a stored document."""
    seed_database(db_session)
    job = ExtractionJobRecord(
        filename="syllabus.pdf",
        content_type=PDF_CONTENT_TYPE,
        file_hash="d" * 64,
        status="EXTRACTED",
        document=PDF_BYTES,
        uploaded_by="admin",
    )
    db_session.add(job)
    db_session.commit()
    return job.id


def course_read_urls(course_id: str) -> list[str]:
    return [
        "/api/v1/courses",
        "/api/v1/courses?programId=computer-eng",
        f"/api/v1/courses/{course_id}",
        f"/api/courses/{course_id}",
    ]


def staff_read_urls(job_id: str) -> list[str]:
    return [
        "/api/v1/extraction/jobs",
        "/api/v1/extraction/jobs?status=EXTRACTED",
        f"/api/v1/extraction/jobs/{job_id}/document",
        f"/api/extraction/jobs/{job_id}/document",
    ]


def test_lecturer_role_cannot_read_courses_but_can_read_jobs_and_documents(
    seeded_job: str, db_client: TestClient, reviewer_headers: dict[str, str]
):
    for url in course_read_urls("CE1101"):
        assert db_client.get(url, headers=reviewer_headers).status_code == 403, url
    for url in staff_read_urls(seeded_job):
        assert db_client.get(url, headers=reviewer_headers).status_code == 200, url


def test_admin_can_read_courses_jobs_and_documents(
    seeded_job: str, db_client: TestClient, admin_headers: dict[str, str]
):
    for url in [*course_read_urls("CE1101"), *staff_read_urls(seeded_job)]:
        assert db_client.get(url, headers=admin_headers).status_code == 200, url


def test_admin_reads_reject_anonymous_requests_while_student_routes_stay_public(
    seeded_job: str, db_client: TestClient
):
    for url in [*course_read_urls("CE1101"), *staff_read_urls(seeded_job)]:
        response = db_client.get(url)
        assert response.status_code == 401, url
        assert response.headers["www-authenticate"] == "Bearer"
    for program_id in PROGRAM_IDS:
        assert db_client.get(f"/api/v1/programs/{program_id}").status_code == 200
    assert db_client.get("/api/v1/programs").status_code == 200
    plan = {"programId": "computer-eng", "selectedElectiveIds": [], "completedCourseIds": []}
    assert db_client.post("/api/v1/plans/validate", json=plan).status_code == 200


@pytest.mark.parametrize("program_id", PROGRAM_IDS)
def test_course_list_matches_each_real_catalog_in_semester_order(
    program_id: str, seeded_job: str, db_session: Session, db_client: TestClient, admin_headers: dict[str, str]
):
    program = db_session.get(DegreeProgram, program_id)
    assert program is not None

    courses = db_client.get("/api/v1/courses", params={"programId": program_id}, headers=admin_headers).json()["data"]

    assert sorted(course["id"] for course in courses) == sorted(course.id for course in program.courses)
    keys = [(course["recommendedSemester"], course["id"]) for course in courses]
    assert keys == sorted(keys)
