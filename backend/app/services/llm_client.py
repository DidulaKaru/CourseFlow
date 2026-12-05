"""Client for the Gemini API serving the extraction model (CF-232).

``get_llm_client`` is a FastAPI dependency returning anything that satisfies ``LLMClient``; tests (CF-222) replace
it through ``app.dependency_overrides`` with a deterministic mock, so no network or API key is needed.

The request follows Google's ``generateContent`` reference (https://aistudio.google.com/api-reference/generate-content)
and structured output guide (https://aistudio.google.com/docs/structured-output): ``responseMimeType`` with
``responseJsonSchema``, which is also what the official ``google-genai`` SDK sends. Sampling parameters are left
out because Gemini 3.6 and later ignore them and later models reject them, and so is ``maxOutputTokens``: thinking
tokens count against it, and Google advises removing low caps instead of guessing one per model.
"""

import asyncio
import base64
import logging
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.config import settings
from app.services.extraction_contract import ExtractionError

logger = logging.getLogger(__name__)

ChatMessage = dict[str, str]
Sleep = Callable[[float], Awaitable[None]]

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
_HEALTH_TIMEOUT = httpx.Timeout(5.0, read=10.0)
_CONNECT_SECONDS = 10.0
_LOGGED_ERROR_CHARS = 300
_NOT_AVAILABLE = "Automatic extraction is not available on this server"

# Bounded retries for overload, rate limits and network faults: a job must finish well within the 15 minutes after
# which extraction_service treats it as stalled.
MAX_ATTEMPTS = 3
_BACKOFF_BASE_SECONDS = 4.0
_BACKOFF_CAP_SECONDS = 30.0
# Google asks for a longer wait only when a daily quota is spent; the job fails instead of holding a worker.
MAX_RETRY_AFTER_SECONDS = 60.0
_RETRYABLE_STATUS = frozenset({429, 500, 503, 504})
_CONTENT_FILTERS = frozenset({"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"})

_COULD_NOT_PROCESS = "The language model could not process the document. Try again later."
_REJECTED = "The language model could not process the document. An administrator can find the reason in the server log."
_FILTERED = "The language model could not process the document because its content filter blocked it."
_BUSY = "The language model is busy right now. Try again in a few minutes."
_TOO_SLOW = "The language model took too long to answer. Try again later."
_CREDENTIALS = f"{_NOT_AVAILABLE}: the language model rejected the server's credentials."
_NO_MODEL = f"{_NOT_AVAILABLE}: the configured language model does not exist."


class LLMError(ExtractionError):
    """The language model did not produce a usable answer."""


class LLMUnavailableError(LLMError):
    """The language model is not configured or cannot be reached from this server."""


@dataclass(frozen=True)
class LLMTelemetry:
    """Cost and speed of one completion (``seconds`` is wall-clock time, retries included)."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    seconds: float = 0.0
    thinking_tokens: int = 0


@dataclass(frozen=True)
class LLMCompletion:
    """The model's full answer."""

    text: str
    telemetry: LLMTelemetry = LLMTelemetry()


class LLMClient(Protocol):
    """Minimal language model seam used by the extraction pipeline."""

    async def check_health(self) -> None:
        """Raise ``LLMUnavailableError`` unless the model can be used."""
        ...

    async def chat(self, messages: list[ChatMessage], *, json_schema: dict[str, Any]) -> LLMCompletion:
        """Answer ``messages`` with JSON constrained to ``json_schema``, raising ``LLMError`` on failure."""
        ...

    async def transcribe(self, document: bytes, *, mime_type: str, messages: list[ChatMessage]) -> LLMCompletion:
        """Answer ``messages`` in plain text with ``document`` attached to the last user turn (scanned PDFs)."""
        ...


# ==========================================
# Request
# ==========================================

_SCHEMA_LISTS = ("anyOf", "oneOf", "allOf", "prefixItems")
_SCHEMA_MAPS = ("properties", "$defs")
_SCHEMA_SINGLES = ("items", "additionalProperties")


def gemini_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Rewrite a Pydantic JSON schema into the keyword subset Gemini's structured output enforces.

    Gemini ignores keywords outside its subset, which would leave the prerequisite tree unconstrained, so Pydantic's
    tagged unions (``oneOf``) become ``anyOf`` and ``const`` becomes a one-value ``enum``. The OpenAPI
    ``discriminator`` is dropped. ``$defs`` and ``$ref`` stay: Gemini supports recursive schemas.
    """
    adapted: dict[str, Any] = {}
    for key, value in schema.items():
        if key == "discriminator":
            continue
        if key == "const":
            adapted["enum"] = [value]
        elif key in _SCHEMA_LISTS and isinstance(value, list):
            adapted["anyOf" if key == "oneOf" else key] = [
                gemini_schema(item) if isinstance(item, dict) else item for item in value
            ]
        elif key in _SCHEMA_MAPS and isinstance(value, dict):
            # Keys here are property or definition names, never keywords, so only the values are rewritten.
            adapted[key] = {name: gemini_schema(item) if isinstance(item, dict) else item for name, item in value.items()}
        elif key in _SCHEMA_SINGLES and isinstance(value, dict):
            adapted[key] = gemini_schema(value)
        else:
            adapted[key] = value
    return adapted


def _request_body(
    messages: list[ChatMessage],
    *,
    json_schema: dict[str, Any] | None = None,
    attachment: tuple[str, bytes] | None = None,
) -> dict[str, Any]:
    """Map chat messages onto Gemini's request: system text is an instruction, assistant turns are ``model``.

    ``attachment`` (MIME type, bytes) is sent inline ahead of the last user turn's text.
    """
    system = [{"text": message["content"]} for message in messages if message["role"] == "system"]
    contents: list[dict[str, Any]] = [
        {"role": "model" if message["role"] == "assistant" else "user", "parts": [{"text": message["content"]}]}
        for message in messages
        if message["role"] != "system"
    ]
    if attachment is not None:
        mime_type, document = attachment
        inline = {"inlineData": {"mimeType": mime_type, "data": base64.b64encode(document).decode("ascii")}}
        contents[-1]["parts"].insert(0, inline)
    body: dict[str, Any] = {"contents": contents}
    if json_schema is not None:
        body["generationConfig"] = {
            "responseMimeType": "application/json",
            "responseJsonSchema": gemini_schema(json_schema),
        }
    if system:
        body["systemInstruction"] = {"parts": system}
    return body


# ==========================================
# Errors and retries
# ==========================================


@dataclass(frozen=True)
class _GoogleError:
    """The parts of Google's error body worth logging (it never contains the API key)."""

    status: str = ""
    reason: str = ""
    message: str = ""


def _google_error(response: httpx.Response) -> _GoogleError:
    try:
        error = response.json()["error"]
        details = error.get("details") or []
        reason = next((str(item["reason"]) for item in details if isinstance(item, dict) and "reason" in item), "")
        return _GoogleError(str(error.get("status", "")), reason, str(error.get("message", ""))[:_LOGGED_ERROR_CHARS])
    except (ValueError, KeyError, TypeError, AttributeError):
        return _GoogleError()


def _retry_after(response: httpx.Response) -> float | None:
    """Seconds Google asks the client to wait: the ``Retry-After`` header or the body's ``RetryInfo``."""
    header = response.headers.get("retry-after", "")
    try:
        return max(0.0, float(header))
    except ValueError:
        pass
    try:
        details = response.json()["error"]["details"]
        delay = next(item["retryDelay"] for item in details if str(item.get("@type", "")).endswith("rpc.RetryInfo"))
        return max(0.0, float(str(delay).removesuffix("s")))
    except (ValueError, KeyError, TypeError, AttributeError, StopIteration):
        return None


def _backoff(attempt: int) -> float:
    """Exponential backoff with jitter, so parallel jobs do not retry in lockstep."""
    ceiling = min(_BACKOFF_CAP_SECONDS, _BACKOFF_BASE_SECONDS * 2 ** (attempt - 1))
    return ceiling / 2 + random.uniform(0, ceiling / 2)


def _retry_delay(response: httpx.Response, attempt: int) -> float | None:
    """Seconds to wait before trying again, or None when this response is final."""
    if response.status_code not in _RETRYABLE_STATUS or attempt == MAX_ATTEMPTS:
        return None
    requested = _retry_after(response)
    if requested is not None and requested > MAX_RETRY_AFTER_SECONDS:
        return None
    logger.warning(
        "Gemini attempt %d/%d answered %d %s",
        attempt,
        MAX_ATTEMPTS,
        response.status_code,
        _google_error(response).status,
    )
    return _backoff(attempt) if requested is None else requested


def _rejection(response: httpx.Response) -> LLMError:
    """A faculty-readable error for a failed request; Google's own reason goes to the log."""
    code = response.status_code
    google = _google_error(response)
    logger.warning("Gemini rejected the request: %d %s %s %s", code, google.status, google.reason, google.message)
    if code in (401, 403) or google.reason == "API_KEY_INVALID":
        return LLMUnavailableError(_CREDENTIALS)
    if code == 402:
        return LLMUnavailableError(f"{_NOT_AVAILABLE}: the Gemini account behind this server has run out of credit.")
    if code == 404:
        return LLMUnavailableError(_NO_MODEL)
    if google.status == "FAILED_PRECONDITION":
        return LLMUnavailableError(f"{_NOT_AVAILABLE}: the Gemini project behind this server needs billing enabled.")
    if code == 429:
        return LLMError(_BUSY)
    if code >= 500:
        return LLMError(_COULD_NOT_PROCESS)
    return LLMError(_REJECTED)  # A 400: Gemini refused the request or the schema.


# ==========================================
# Client
# ==========================================


class GeminiClient:
    """``LLMClient`` over the Gemini ``generateContent`` REST API."""

    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        timeout_seconds: float = 120.0,
        base_url: str = GEMINI_BASE_URL,
        transport: httpx.AsyncBaseTransport | None = None,
        sleep: Sleep = asyncio.sleep,
    ) -> None:
        self._api_key = api_key.strip()
        # Google lists models by resource name ("models/gemini-..."), so operators may paste either form.
        self._model = model.strip().removeprefix("models/")
        self._timeout = httpx.Timeout(timeout_seconds, connect=_CONNECT_SECONDS)
        self._base_url = base_url
        self._transport = transport
        self._sleep = sleep

    def _http(self, timeout: httpx.Timeout) -> httpx.AsyncClient:
        if not self._api_key or not self._model:
            raise LLMUnavailableError(f"{_NOT_AVAILABLE}.")
        return httpx.AsyncClient(
            base_url=self._base_url,
            headers={"x-goog-api-key": self._api_key},
            timeout=timeout,
            transport=self._transport,
        )

    async def check_health(self) -> None:
        """Verify that the API key is accepted and the configured model exists."""
        try:
            async with self._http(_HEALTH_TIMEOUT) as http:
                response = await http.get(f"/models/{self._model}")
        except (httpx.HTTPError, httpx.InvalidURL) as error:
            logger.warning("Gemini health check failed: %s", type(error).__name__)
            raise LLMUnavailableError(f"{_NOT_AVAILABLE}: the language model could not be reached.") from error
        if response.status_code == httpx.codes.NOT_FOUND:
            logger.warning("Gemini model %s was not found", self._model)
            raise LLMUnavailableError(_NO_MODEL)
        if response.is_error:
            google = _google_error(response)
            logger.warning("Gemini health check rejected: %d %s %s", response.status_code, google.reason, google.message)
            raise LLMUnavailableError(_CREDENTIALS)

    async def chat(self, messages: list[ChatMessage], *, json_schema: dict[str, Any]) -> LLMCompletion:
        """Return one completion constrained to ``json_schema``."""
        return await self._generate(_request_body(messages, json_schema=json_schema), "chat")

    async def transcribe(self, document: bytes, *, mime_type: str, messages: list[ChatMessage]) -> LLMCompletion:
        """Return the plain-text answer to ``messages`` about an attached document."""
        return await self._generate(_request_body(messages, attachment=(mime_type, document)), "transcribe")

    async def _generate(self, body: dict[str, Any], purpose: str) -> LLMCompletion:
        started = time.perf_counter()
        response = await self._post(f"/models/{self._model}:generateContent", body)
        completion = _read_answer(response, time.perf_counter() - started)
        telemetry = completion.telemetry
        logger.info(
            "Gemini %s %s: prompt_tokens=%d completion_tokens=%d thinking_tokens=%d seconds=%.2f",
            self._model,
            purpose,
            telemetry.prompt_tokens,
            telemetry.completion_tokens,
            telemetry.thinking_tokens,
            telemetry.seconds,
        )
        return completion

    async def _post(self, path: str, body: dict[str, Any]) -> httpx.Response:
        """POST with up to ``MAX_ATTEMPTS`` tries; returns the final response, or raises once the network fails."""
        async with self._http(self._timeout) as http:
            attempt = 1
            while True:
                try:
                    response = await http.post(path, json=body)
                except httpx.TransportError as error:  # Timeouts, refused or dropped connections.
                    logger.warning("Gemini attempt %d/%d failed: %s", attempt, MAX_ATTEMPTS, type(error).__name__)
                    if attempt == MAX_ATTEMPTS:
                        timed_out = isinstance(error, httpx.TimeoutException)
                        raise LLMError(_TOO_SLOW if timed_out else _COULD_NOT_PROCESS) from error
                    delay = _backoff(attempt)
                except (httpx.HTTPError, httpx.InvalidURL) as error:
                    logger.warning("Gemini request failed: %s", type(error).__name__)
                    raise LLMError(_COULD_NOT_PROCESS) from error
                else:
                    retry_delay = _retry_delay(response, attempt)
                    if retry_delay is None:
                        return response
                    delay = retry_delay
                logger.info("Retrying Gemini in %.1f seconds", delay)
                await self._sleep(delay)
                attempt += 1


def _read_answer(response: httpx.Response, seconds: float) -> LLMCompletion:
    if response.is_error:
        raise _rejection(response)
    try:
        body = response.json()
        candidates = body.get("candidates") or []
        if not candidates:
            block_reason = (body.get("promptFeedback") or {}).get("blockReason")
            logger.warning("Gemini returned no candidate (blockReason=%s)", block_reason)
            raise LLMError(_FILTERED if block_reason else _COULD_NOT_PROCESS)
        candidate = candidates[0]
        # Thought summaries are only sent on request, but never belong in the answer.
        parts = (candidate.get("content") or {}).get("parts") or []
        text = "".join(part.get("text", "") for part in parts if not part.get("thought"))
        finish_reason = candidate.get("finishReason", "STOP")
        usage = body.get("usageMetadata") or {}
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        logger.warning("Gemini returned no usable answer: %s", type(error).__name__)
        raise LLMError(_COULD_NOT_PROCESS) from error
    if finish_reason == "MAX_TOKENS":
        # A thinking model that spends its whole budget finishes like this, possibly with no parts at all.
        raise LLMError("The document is too long for the language model to summarize reliably.")
    if finish_reason != "STOP" or not text.strip():
        logger.warning("Gemini stopped with finishReason=%s", finish_reason)
        raise LLMError(_FILTERED if finish_reason in _CONTENT_FILTERS else _COULD_NOT_PROCESS)
    return LLMCompletion(
        text,
        LLMTelemetry(
            prompt_tokens=usage.get("promptTokenCount", 0),
            completion_tokens=usage.get("candidatesTokenCount", 0),
            seconds=seconds,
            thinking_tokens=usage.get("thoughtsTokenCount", 0),
        ),
    )


def get_llm_client() -> LLMClient:
    """FastAPI dependency providing the extraction model. A blank ``GEMINI_API_KEY`` disables extraction."""
    return GeminiClient(
        settings.GEMINI_API_KEY, settings.GEMINI_MODEL, timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS
    )
