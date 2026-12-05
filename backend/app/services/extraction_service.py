"""MIS extraction job orchestration (CF-204).

Owns the job lifecycle behind the extraction endpoints: validating uploads, SHA256 deduplication,
running the extraction pipeline in the background and handing reviewed courses to ``ingestion_service``.

The pipeline is a seam: ``get_extraction_pipeline`` is a FastAPI dependency returning anything that
satisfies ``ExtractionPipeline`` (the CF-231 to CF-234 parser and language model extractor). On a server without
a reachable language model, uploads are accepted and their jobs end ``FAILED`` with a clear message.
Tests replace the pipeline, or only its language model, through ``app.dependency_overrides``.
"""

import hashlib
import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import get_session_factory
from app.models.curriculum import Course as CourseRecord
from app.models.extraction import ExtractionJob as ExtractionJobRecord
from app.schemas.extraction_jobs import (
    ExtractionCommitRequest,
    ExtractionCommitResult,
    ExtractionJob,
    ExtractionJobStatus,
)
from app.services import course_service, ingestion_service
from app.services.extraction_contract import (
    DOCX_CONTENT_TYPE,
    PDF_CONTENT_TYPE,
    ExtractionError,
    ExtractionPipeline,
    ExtractionResult,  # noqa: F401  (re-exported: the import path CF-204 documents)
)
from app.services.extractor import SyllabusPipeline
from app.services.llm_client import LLMClient, get_llm_client

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
# The declared MIME type must agree with the file's leading bytes (a DOCX is a ZIP container).
_FILE_SIGNATURES = {PDF_CONTENT_TYPE: b"%PDF-", DOCX_CONTENT_TYPE: b"PK\x03\x04"}
_MAX_FILENAME_LENGTH = 255
# A PENDING/PROCESSING job untouched this long lost its worker (restart, serverless freeze); re-uploading retries it.
STALE_JOB_AFTER = timedelta(minutes=15)


# ==========================================
# Extraction pipeline seam
# ==========================================


def get_extraction_pipeline(
    llm: Annotated[LLMClient, Depends(get_llm_client)],
    session_factory: Annotated[sessionmaker, Depends(get_session_factory)],
) -> ExtractionPipeline:
    """FastAPI dependency providing the extraction pipeline."""

    def catalog_course_ids() -> set[str]:
        with session_factory() as db:
            return set(db.scalars(select(CourseRecord.id)))

    return SyllabusPipeline(llm, catalog_course_ids)


# ==========================================
# Errors
# ==========================================


class ExtractionJobError(Exception):
    """Base class for expected, client-facing extraction job errors."""


class UnsupportedDocumentError(ExtractionJobError):
    """The upload is not a PDF or DOCX document."""


class DocumentTooLargeError(ExtractionJobError):
    """The upload exceeds ``MAX_UPLOAD_BYTES``."""


class JobNotFoundError(ExtractionJobError):
    """No extraction job has the requested ID."""


class JobStateError(ExtractionJobError):
    """The job is not in a state that allows the requested action."""


class DocumentNotStoredError(ExtractionJobError):
    """The job exists but its original file was not kept (uploaded before CF-208)."""


# ==========================================
# Helpers
# ==========================================


def to_extraction_job(job: ExtractionJobRecord) -> ExtractionJob:
    """Convert an ORM job row into the API contract."""
    return ExtractionJob(
        job_id=job.id,
        filename=job.filename,
        content_type=job.content_type,
        file_hash=job.file_hash,
        status=ExtractionJobStatus(job.status),
        extracted_data=job.extracted_data,
        confidence_scores=job.confidence_scores,
        error_message=job.error_message,
        committed_course_id=job.committed_course_id,
        uploaded_by=job.uploaded_by,
        committed_by=job.committed_by,
        has_document=bool(job.has_document),
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def validate_document(document: bytes, content_type: str | None) -> str:
    """Return the normalized MIME type of a valid upload, or raise why it cannot be accepted."""
    media_type = (content_type or "").split(";", 1)[0].strip().lower()
    signature = _FILE_SIGNATURES.get(media_type)
    if signature is None:
        raise UnsupportedDocumentError("Only PDF or DOCX documents can be uploaded.")
    if len(document) > MAX_UPLOAD_BYTES:
        raise DocumentTooLargeError(f"Documents must be {MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller.")
    if not document.startswith(signature):
        kind = "PDF" if media_type == PDF_CONTENT_TYPE else "DOCX"
        raise UnsupportedDocumentError(f"The file is not a valid {kind} document.")
    return media_type


def _display_filename(filename: str | None) -> str:
    """Keep only the base name a browser sent (some include a client path)."""
    name = (filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    return name[:_MAX_FILENAME_LENGTH] or "document"


def _is_retryable(job: ExtractionJobRecord) -> bool:
    if job.status == ExtractionJobStatus.FAILED.value:
        return True
    if job.status not in (ExtractionJobStatus.PENDING.value, ExtractionJobStatus.PROCESSING.value):
        return False
    # SQLite returns naive timestamps; every stored timestamp is UTC.
    touched = job.updated_at if job.updated_at.tzinfo else job.updated_at.replace(tzinfo=UTC)
    return datetime.now(UTC) - touched > STALE_JOB_AFTER


def _get_job(db: Session, job_id: str, *, for_update: bool = False) -> ExtractionJobRecord:
    query = select(ExtractionJobRecord).where(ExtractionJobRecord.id == job_id)
    job = db.scalar(query.with_for_update() if for_update else query)
    if job is None:
        raise JobNotFoundError(f"Extraction job '{job_id}' was not found.")
    return job


# ==========================================
# Public service API
# ==========================================


def submit_document(
    db: Session, document: bytes, filename: str | None, content_type: str | None, *, uploaded_by: str
) -> tuple[ExtractionJob, bool]:
    """Register an upload as a PENDING job; return it and whether it still needs processing.

    Identical bytes reuse their existing job (no reprocessing) unless that job FAILED or stalled
    (see ``STALE_JOB_AFTER``), in which case the same job is reset to PENDING and tried again.
    The file itself is stored with the job; a reused job uploaded before CF-208 gets it attached.
    """
    media_type = validate_document(document, content_type)
    file_hash = hashlib.sha256(document).hexdigest()

    job = db.scalar(select(ExtractionJobRecord).where(ExtractionJobRecord.file_hash == file_hash))
    if job is not None and not _is_retryable(job):
        if not job.has_document:
            _backfill_document(db, job, document, uploaded_by)
        return to_extraction_job(job), False
    if job is None:
        job = ExtractionJobRecord(file_hash=file_hash)
        db.add(job)
    job.document = document
    job.uploaded_by = uploaded_by
    job.filename = _display_filename(filename)
    job.content_type = media_type
    job.status = ExtractionJobStatus.PENDING.value
    job.extracted_data = None
    job.confidence_scores = None
    job.error_message = None
    job.updated_at = func.now()

    try:
        db.commit()
    except IntegrityError:
        # A concurrent upload of the same bytes won the unique file_hash race; answer with its job.
        db.rollback()
        existing = db.scalar(select(ExtractionJobRecord).where(ExtractionJobRecord.file_hash == file_hash))
        if existing is None:
            raise
        return to_extraction_job(existing), False
    db.refresh(job)
    return to_extraction_job(job), True


def _backfill_document(db: Session, job: ExtractionJobRecord, document: bytes, uploaded_by: str) -> None:
    """Attach the bytes to a job stored before CF-208 without touching its review state."""
    job.document = document
    job.uploaded_by = job.uploaded_by or uploaded_by
    db.commit()
    db.refresh(job)


def process_job(
    session_factory: sessionmaker, job_id: str, document: bytes, pipeline: ExtractionPipeline
) -> None:
    """Run the pipeline for a PENDING job (as a background task) and record EXTRACTED or FAILED."""
    with session_factory() as db:
        job = db.scalar(select(ExtractionJobRecord).where(ExtractionJobRecord.id == job_id).with_for_update())
        if job is None or job.status != ExtractionJobStatus.PENDING.value:
            return
        job.status = ExtractionJobStatus.PROCESSING.value
        job.updated_at = func.now()
        db.commit()

        try:
            result = pipeline.extract(document, filename=job.filename, content_type=job.content_type)
        except ExtractionError as error:
            job.status = ExtractionJobStatus.FAILED.value
            job.error_message = str(error) or "The document could not be processed."
        except Exception:
            logger.exception("Extraction pipeline crashed for job %s", job_id)
            job.status = ExtractionJobStatus.FAILED.value
            job.error_message = "Extraction failed unexpectedly. Try uploading the document again."
        else:
            job.status = ExtractionJobStatus.EXTRACTED.value
            job.extracted_data = result.extracted_data
            job.confidence_scores = result.confidence_scores
        job.updated_at = func.now()
        db.commit()


def get_job(db: Session, job_id: str) -> ExtractionJob:
    """Return one extraction job."""
    return to_extraction_job(_get_job(db, job_id))


def list_jobs(db: Session, *, status: ExtractionJobStatus | None, limit: int) -> list[ExtractionJob]:
    """Return up to ``limit`` jobs, newest first, optionally only those in ``status``."""
    query = select(ExtractionJobRecord)
    if status is not None:
        query = query.where(ExtractionJobRecord.status == status.value)
    query = query.order_by(ExtractionJobRecord.created_at.desc(), ExtractionJobRecord.id).limit(limit)
    return [to_extraction_job(job) for job in db.scalars(query)]


def get_job_document(db: Session, job_id: str) -> tuple[bytes, ExtractionJob]:
    """Return the stored upload of a job together with the job (for its filename and content type)."""
    job = _get_job(db, job_id)
    if job.document is None:
        raise DocumentNotStoredError(
            "The original document for this job was not kept. Upload the same file again to attach it."
        )
    return job.document, to_extraction_job(job)


def commit_job(
    db: Session, job_id: str, review: ExtractionCommitRequest, *, committed_by: str
) -> ExtractionCommitResult:
    """Write the reviewed course and mark the job COMMITTED in a single transaction.

    Raises ``course_service.CourseServiceError`` when the reviewed course breaks a catalog rule;
    nothing is written in that case and the job stays EXTRACTED.
    """
    job = _get_job(db, job_id, for_update=True)
    if job.status == ExtractionJobStatus.COMMITTED.value:
        raise JobStateError("This extraction job has already been committed.")
    if job.status != ExtractionJobStatus.EXTRACTED.value:
        raise JobStateError(
            f"Only jobs that are ready for review (EXTRACTED) can be committed; this job is {job.status}."
        )

    # Part of the ingestion transaction: a failed commit rolls this back with everything else.
    job.committed_by = committed_by
    course = ingestion_service.ingest_reviewed_course(db, job, review)
    return ExtractionCommitResult(job=to_extraction_job(job), course=course_service.to_admin_course(course))
