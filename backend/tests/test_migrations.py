"""Alembic migration chain tests (runs the real revisions against a throwaway SQLite file)."""

import os
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent


def alembic(database_path: Path, *args: str) -> str:
    """Run the alembic CLI in a subprocess so its logging setup cannot leak into other tests."""
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{database_path.as_posix()}"}
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout + result.stderr


def course_columns(database_path: Path) -> set[str]:
    with sqlite3.connect(database_path) as connection:
        return {row[1] for row in connection.execute("PRAGMA table_info(courses)")}


def test_migration_chain_has_a_single_head(tmp_path: Path):
    """Two heads would make `alembic upgrade head` fail; new migrations must chain onto the latest one."""
    heads = [line for line in alembic(tmp_path / "heads.db", "heads").splitlines() if "(head)" in line]
    assert len(heads) == 1, heads


def test_revision_ids_fit_the_postgresql_version_column():
    """alembic_version.version_num is VARCHAR(32) on PostgreSQL; SQLite ignores the limit, so only CI's Postgres job would notice."""
    revisions = {}
    for path in sorted((BACKEND_DIR / "alembic" / "versions").glob("*.py")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith("revision"):
                revisions[path.name] = line.split("=", 1)[1].strip().strip("\"'")
    assert revisions
    too_long = {name: revision for name, revision in revisions.items() if len(revision) > 32}
    assert too_long == {}, too_long


def test_updated_at_migration_upgrades_and_downgrades(tmp_path: Path):
    database = tmp_path / "migrate.db"

    alembic(database, "upgrade", "0001_initial_curriculum_tables")
    assert "updated_at" not in course_columns(database)
    with sqlite3.connect(database) as connection:
        connection.execute(
            "INSERT INTO courses (id, code, title, description, total_credits, duration_semesters, "
            "recommended_semester, type, corequisites, offered_semesters) "
            "VALUES ('OLD1001', 'OLD1001', 'Pre-existing', '', 3, 1, 1, 'CORE', '[]', '[]')"
        )

    alembic(database, "upgrade", "head")
    assert "updated_at" in course_columns(database)
    with sqlite3.connect(database) as connection:
        stamp = connection.execute("SELECT updated_at FROM courses WHERE id = 'OLD1001'").fetchone()[0]
    assert stamp, "rows that existed before the migration must receive a timestamp"

    alembic(database, "downgrade", "0001_initial_curriculum_tables")
    assert "updated_at" not in course_columns(database)
    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT COUNT(*) FROM courses").fetchone()[0] == 1


def table_names(database_path: Path) -> set[str]:
    with sqlite3.connect(database_path) as connection:
        return {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def test_extraction_jobs_migration_upgrades_and_downgrades(tmp_path: Path):
    """CF-204: 0003 creates extraction_jobs with a unique file_hash and removes it cleanly."""
    database = tmp_path / "extraction.db"

    alembic(database, "upgrade", "0002_course_updated_at")
    assert "extraction_jobs" not in table_names(database)

    alembic(database, "upgrade", "head")
    assert "extraction_jobs" in table_names(database)
    insert = (
        "INSERT INTO extraction_jobs (id, filename, content_type, file_hash, status) "
        "VALUES (?, 'mis.pdf', 'application/pdf', ?, 'PENDING')"
    )
    with sqlite3.connect(database) as connection:
        connection.execute(insert, ("job-1", "f" * 64))
        stamps = connection.execute("SELECT created_at, updated_at FROM extraction_jobs").fetchone()
        assert all(stamps)
        # file_hash is unique so identical uploads share one job.
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(insert, ("job-2", "f" * 64))

    alembic(database, "downgrade", "0002_course_updated_at")
    assert "extraction_jobs" not in table_names(database)
    assert "courses" in table_names(database)


def extraction_job_columns(database_path: Path) -> set[str]:
    with sqlite3.connect(database_path) as connection:
        return {row[1] for row in connection.execute("PRAGMA table_info(extraction_jobs)")}


def test_extraction_job_document_migration_keeps_existing_jobs(tmp_path: Path):
    """CF-208: 0004 adds nullable document/uploaded_by/committed_by; jobs from before keep their data."""
    database = tmp_path / "documents.db"
    new_columns = {"document", "uploaded_by", "committed_by"}

    alembic(database, "upgrade", "0003_extraction_jobs_table")
    assert not new_columns & extraction_job_columns(database)
    with sqlite3.connect(database) as connection:
        connection.execute(
            "INSERT INTO extraction_jobs (id, filename, content_type, file_hash, status) "
            "VALUES ('old-job', 'old.pdf', 'application/pdf', ?, 'EXTRACTED')",
            ("e" * 64,),
        )

    alembic(database, "upgrade", "head")
    assert new_columns <= extraction_job_columns(database)
    with sqlite3.connect(database) as connection:
        row = connection.execute(
            "SELECT filename, document, uploaded_by, committed_by FROM extraction_jobs WHERE id = 'old-job'"
        ).fetchone()
        assert row == ("old.pdf", None, None, None)
        connection.execute("UPDATE extraction_jobs SET document = ? WHERE id = 'old-job'", (b"%PDF-1.7",))
        assert connection.execute("SELECT document FROM extraction_jobs").fetchone()[0] == b"%PDF-1.7"

    alembic(database, "downgrade", "0003_extraction_jobs_table")
    assert not new_columns & extraction_job_columns(database)
    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT filename FROM extraction_jobs WHERE id = 'old-job'").fetchone() == ("old.pdf",)


def test_baskets_accounts_migration_splits_electives_and_round_trips(tmp_path: Path):
    """0005 adds credit baskets and portal accounts and splits ELECTIVE into general (IS-coded) and technical."""
    database = tmp_path / "baskets.db"
    new_tables = {"credit_baskets", "basket_courses", "staff_accounts"}

    alembic(database, "upgrade", "0004_extraction_job_document")
    assert not new_tables & table_names(database)
    with sqlite3.connect(database) as connection:
        for code, course_type in (("IS4224", "ELECTIVE"), ("EE5211", "ELECTIVE"), ("EE1101", "CORE")):
            connection.execute(
                "INSERT INTO courses (id, code, title, description, total_credits, duration_semesters, "
                "recommended_semester, type, corequisites, offered_semesters) "
                f"VALUES ('{code}', '{code}', 'Course', '', 2, 1, 4, '{course_type}', '[]', '[]')"
            )

    alembic(database, "upgrade", "head")
    assert new_tables <= table_names(database)
    with sqlite3.connect(database) as connection:
        types = dict(connection.execute("SELECT id, type FROM courses"))
        assert types == {"IS4224": "GENERAL_ELECTIVE", "EE5211": "TECHNICAL_ELECTIVE", "EE1101": "CORE"}
        connection.execute("INSERT INTO degree_programs (id, name, department, total_credits_required, "
                           "min_credits_per_semester, max_credits_per_semester, semesters_count) "
                           "VALUES ('electrical-eng', 'EE', 'EE', 150, 18, 24, 8)")
        connection.execute("INSERT INTO credit_baskets (program_id, name, required_credits) "
                           "VALUES ('electrical-eng', 'Management', 2)")
        connection.execute("INSERT INTO basket_courses (basket_id, course_id) VALUES (1, 'IS4224')")
        connection.execute("INSERT INTO staff_accounts (username, password_hash, role) VALUES ('nimal', 'x', 'ADMIN')")

    alembic(database, "downgrade", "0004_extraction_job_document")
    assert not new_tables & table_names(database)
    with sqlite3.connect(database) as connection:
        types = dict(connection.execute("SELECT id, type FROM courses"))
        assert types == {"IS4224": "ELECTIVE", "EE5211": "ELECTIVE", "EE1101": "CORE"}


def test_retire_capstone_migration_turns_capstones_into_core(tmp_path: Path):
    """0006 retires CAPSTONE: a capstone is a core module, and no other course type changes."""
    database = tmp_path / "capstone.db"

    alembic(database, "upgrade", "0005_baskets_and_accounts")
    with sqlite3.connect(database) as connection:
        for code, course_type in (("EC7802", "CAPSTONE"), ("EE5211", "TECHNICAL_ELECTIVE"), ("EE1101", "CORE")):
            connection.execute(
                "INSERT INTO courses (id, code, title, description, total_credits, duration_semesters, "
                "recommended_semester, type, corequisites, offered_semesters) "
                f"VALUES ('{code}', '{code}', 'Course', '', 2, 1, 4, '{course_type}', '[]', '[]')"
            )

    alembic(database, "upgrade", "head")
    with sqlite3.connect(database) as connection:
        types = dict(connection.execute("SELECT id, type FROM courses"))
    assert types == {"EC7802": "CORE", "EE5211": "TECHNICAL_ELECTIVE", "EE1101": "CORE"}
