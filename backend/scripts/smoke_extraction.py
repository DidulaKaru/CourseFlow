"""Live smoke test of MIS extraction against the Gemini API (CF-207).

Runs the real pipeline (parse, Gemini extraction, prerequisite synthesis) on one PDF or DOCX, without a database,
and prints what a reviewer would see as JSON on stdout. Progress, retries and Google's reasons for a rejected request
are logged to stderr. Needs GEMINI_API_KEY and GEMINI_MODEL in the environment (or the .env file read by the
backend settings). Every run is billed to the key's project, and the document is sent to Google.

    python backend/scripts/smoke_extraction.py path/to/mis.pdf [--program computer-eng]
"""

import argparse
import json
import logging
import sys
import time
from pathlib import Path
from typing import Any

# Ensure backend root is on sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from app.core.config import settings
from app.services.extraction_contract import (
    DOCX_CONTENT_TYPE,
    PDF_CONTENT_TYPE,
    ExtractionError,
)
from app.services.extractor import SyllabusPipeline
from app.services.llm_client import ChatMessage, GeminiClient, LLMClient, LLMCompletion
from app.services.program_service import load_catalog_program

CONTENT_TYPES = {".pdf": PDF_CONTENT_TYPE, ".docx": DOCX_CONTENT_TYPE}


class MeteredClient:
    """Passes every call through to the model and records each answer's tokens and time."""

    def __init__(self, client: LLMClient) -> None:
        self._client = client
        self.calls: list[dict[str, Any]] = []

    async def check_health(self) -> None:
        await self._client.check_health()

    async def chat(self, messages: list[ChatMessage], *, json_schema: dict[str, Any]) -> LLMCompletion:
        return self._record("structured", await self._client.chat(messages, json_schema=json_schema))

    async def transcribe(self, document: bytes, *, mime_type: str, messages: list[ChatMessage]) -> LLMCompletion:
        return self._record(
            "transcribe", await self._client.transcribe(document, mime_type=mime_type, messages=messages)
        )

    def _record(self, purpose: str, completion: LLMCompletion) -> LLMCompletion:
        telemetry = completion.telemetry
        self.calls.append(
            {
                "purpose": purpose,
                "promptTokens": telemetry.prompt_tokens,
                "completionTokens": telemetry.completion_tokens,
                "thinkingTokens": telemetry.thinking_tokens,
                "seconds": round(telemetry.seconds, 2),
            }
        )
        return completion


def _fail(message: str, code: int) -> int:
    print(message, file=sys.stderr)
    return code


def main(argv: list[str] | None = None) -> int:
    """Extract one document with the live model; returns the process exit code."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("document", type=Path, help="A module information sheet (.pdf or .docx)")
    parser.add_argument(
        "--program",
        default="computer-eng",
        help="Catalog whose course codes the prerequisite rule is checked against (default: computer-eng)",
    )
    args = parser.parse_args(argv)

    if not settings.GEMINI_API_KEY or not settings.GEMINI_MODEL:
        return _fail(
            "Set GEMINI_API_KEY and GEMINI_MODEL first, for example in PowerShell:\n"
            "  $env:GEMINI_API_KEY = '<key from Google AI Studio>'\n"
            "  $env:GEMINI_MODEL = 'gemini-3.5-flash-lite'",
            2,
        )
    content_type = CONTENT_TYPES.get(args.document.suffix.lower())
    if content_type is None:
        return _fail("Only .pdf and .docx documents can be extracted.", 2)
    if not args.document.is_file():
        return _fail(f"No such file: {args.document}", 2)
    program = load_catalog_program(args.program)
    if program is None:
        return _fail(f"Unknown program '{args.program}'. Use computer-eng or electrical-eng.", 2)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

    client = MeteredClient(
        GeminiClient(settings.GEMINI_API_KEY, settings.GEMINI_MODEL, timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS)
    )
    known_course_ids = {course.id for course in program.courses}
    pipeline = SyllabusPipeline(client, lambda: known_course_ids)

    started = time.perf_counter()
    try:
        result = pipeline.extract(
            args.document.read_bytes(), filename=args.document.name, content_type=content_type
        )
    except ExtractionError as error:
        return _fail(f"Extraction failed: {error}", 1)
    seconds = time.perf_counter() - started

    report = {
        "model": settings.GEMINI_MODEL,
        "document": args.document.name,
        "program": args.program,
        "extractedData": result.extracted_data,
        "confidenceScores": result.confidence_scores,
        "prerequisiteRule": result.extracted_data.get("prerequisiteRule"),
        "calls": client.calls,
        "totalTokens": {
            key: sum(call[key] for call in client.calls)
            for key in ("promptTokens", "completionTokens", "thinkingTokens")
        },
        "totalSeconds": round(seconds, 2),
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
