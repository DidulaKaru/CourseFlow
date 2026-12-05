"""Tests for the live extraction smoke script (CF-207). The Gemini client is replaced: no network, no API key."""

import json
from pathlib import Path
from typing import Any, ClassVar

import pytest
from app.core.config import settings
from app.services.llm_client import LLMCompletion, LLMError, LLMTelemetry

from scripts import smoke_extraction
from tests.document_factory import PdfPage, make_pdf

CE_LINES = [
    "Course Code: CE3301",
    "Course Title: Digital Signal Processing",
    "Course Type: Core",
    "Credits: 3",
    "Semester: 5",
    "Prerequisites: CE2201 and EE2201",
]
CE_ANSWER: dict[str, Any] = {
    "code": "CE3301",
    "title": "Digital Signal Processing",
    "description": "",
    "totalCredits": 3,
    "durationSemesters": 1,
    "courseType": "CORE",
    "offeredSemesters": ["FALL"],
    "recommendedSemester": 5,
    "corequisites": [],
    "syllabusObjectives": [],
    "contactHours": None,
    "contactHoursPerWeek": False,
    "prerequisiteText": "CE2201 and EE2201",
}
CE_RULE = {"type": "AND", "children": [{"type": "COURSE", "courseId": "CE2201"}, {"type": "COURSE", "courseId": "EE2201"}]}


class ScriptedGemini:
    """Stands in for ``GeminiClient``: same constructor, replayed answers with telemetry."""

    answers: ClassVar[list[dict[str, Any] | Exception]] = []
    constructed: ClassVar[list[tuple[str, str, float]]] = []

    def __init__(self, api_key: str, model: str, *, timeout_seconds: float) -> None:
        type(self).constructed.append((api_key, model, timeout_seconds))

    async def check_health(self) -> None:
        return None

    async def chat(self, messages: list[dict[str, str]], *, json_schema: dict[str, Any]) -> LLMCompletion:
        answer = type(self).answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        telemetry = LLMTelemetry(prompt_tokens=1_000, completion_tokens=50, seconds=1.5, thinking_tokens=200)
        return LLMCompletion(json.dumps(answer), telemetry)


@pytest.fixture
def gemini(monkeypatch: pytest.MonkeyPatch) -> type[ScriptedGemini]:
    monkeypatch.setattr(smoke_extraction, "GeminiClient", ScriptedGemini)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-test-model")
    ScriptedGemini.answers = [CE_ANSWER, {"rule": CE_RULE}]
    ScriptedGemini.constructed = []
    return ScriptedGemini


@pytest.fixture
def mis_pdf(tmp_path: Path) -> Path:
    path = tmp_path / "CE3301.pdf"
    path.write_bytes(make_pdf(PdfPage(lines=CE_LINES)))
    return path


def test_the_report_shows_the_course_confidence_rule_and_usage(
    gemini: type[ScriptedGemini], mis_pdf: Path, capsys: pytest.CaptureFixture[str]
):
    assert smoke_extraction.main([str(mis_pdf)]) == 0

    report = json.loads(capsys.readouterr().out)
    assert report["model"] == "gemini-test-model"
    assert report["extractedData"]["code"] == "CE3301"
    assert report["confidenceScores"]["code"] >= 0.9
    assert report["prerequisiteRule"] == CE_RULE
    assert [call["purpose"] for call in report["calls"]] == ["structured", "structured"]
    assert report["totalTokens"] == {"promptTokens": 2_000, "completionTokens": 100, "thinkingTokens": 400}
    assert report["totalSeconds"] >= 0
    assert gemini.constructed == [("test-key", "gemini-test-model", settings.GEMINI_TIMEOUT_SECONDS)]


@pytest.mark.parametrize("program", ["computer-eng", "electrical-eng"])
def test_prerequisites_are_checked_against_the_chosen_catalog(
    gemini: type[ScriptedGemini], mis_pdf: Path, program: str, capsys: pytest.CaptureFixture[str]
):
    assert smoke_extraction.main([str(mis_pdf), "--program", program]) == 0
    assert json.loads(capsys.readouterr().out)["program"] == program


def test_a_missing_key_or_model_explains_what_to_set(mis_pdf: Path, capsys: pytest.CaptureFixture[str]):
    assert smoke_extraction.main([str(mis_pdf)]) == 2  # conftest blanks both settings.
    error = capsys.readouterr().err
    assert "GEMINI_API_KEY" in error and "GEMINI_MODEL" in error


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        (["notes.txt"], "Only .pdf and .docx"),
        (["missing.pdf"], "No such file"),
    ],
)
def test_unusable_arguments_fail_before_calling_gemini(
    gemini: type[ScriptedGemini], arguments: list[str], message: str, capsys: pytest.CaptureFixture[str]
):
    assert smoke_extraction.main(arguments) == 2
    assert message in capsys.readouterr().err
    assert gemini.constructed == []


def test_an_unknown_program_is_named(gemini: type[ScriptedGemini], mis_pdf: Path, capsys: pytest.CaptureFixture[str]):
    assert smoke_extraction.main([str(mis_pdf), "--program", "civil-eng"]) == 2
    assert "Unknown program 'civil-eng'" in capsys.readouterr().err


def test_an_extraction_failure_prints_the_faculty_message(
    gemini: type[ScriptedGemini], mis_pdf: Path, capsys: pytest.CaptureFixture[str]
):
    gemini.answers = [LLMError("The language model is busy right now. Try again in a few minutes.")]
    assert smoke_extraction.main([str(mis_pdf)]) == 1
    assert "Extraction failed: The language model is busy" in capsys.readouterr().err
