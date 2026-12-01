"""Client for the Gemini API serving the extraction model (CF-232).

``get_llm_client`` is a FastAPI dependency returning anything that satisfies ``LLMClient``; tests (CF-222) replace
it through ``app.dependency_overrides`` with a deterministic mock, so no network or API key is needed.
"""

import logging
import time
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.config import settings
from app.services.extraction_contract import ExtractionError

logger = logging.getLogger(__name__)

ChatMessage = dict[str, str]

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
# Gemini's thinking models spend part of this budget before the JSON starts, so it is well above the answer size.
_MAX_ANSWER_TOKENS = 8_192
_CHAT_TIMEOUT = httpx.Timeout(10.0, read=120.0)
_HEALTH_TIMEOUT = httpx.Timeout(5.0, read=10.0)
_LOGGED_ERROR_CHARS = 300
_NOT_AVAILABLE = "Automatic extraction is not available on this server"


class LLMError(ExtractionError):
    """The language model did not produce a usable answer."""


class LLMUnavailableError(LLMError):
    """The language model is not configured or cannot be reached from this server."""


@dataclass(frozen=True)
class LLMTelemetry:
    """Cost and speed of one completion (``seconds`` is wall-clock time for the whole request)."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    seconds: float = 0.0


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


def _request_body(messages: list[ChatMessage], json_schema: dict[str, Any]) -> dict[str, Any]:
    """Map chat messages onto Gemini's request: system text is an instruction, assistant turns are ``model``."""
    system = [{"text": message["content"]} for message in messages if message["role"] == "system"]
    contents = [
        {"role": "model" if message["role"] == "assistant" else "user", "parts": [{"text": message["content"]}]}
        for message in messages
        if message["role"] != "system"
    ]
    body: dict[str, Any] = {
        "contents": contents,
        "generationConfig": {
            "temperature": 0,
            "maxOutputTokens": _MAX_ANSWER_TOKENS,
            "responseMimeType": "application/json",
            "responseJsonSchema": json_schema,
        },
    }
    if system:
        body["systemInstruction"] = {"parts": system}
    return body


def _error_message(response: httpx.Response) -> str:
    """Gemini's own explanation of a rejected request (never contains the API key), shortened for the log."""
    try:
        return str(response.json()["error"]["message"])[:_LOGGED_ERROR_CHARS]
    except (ValueError, KeyError, TypeError):
        return ""


class GeminiClient:
    """``LLMClient`` over the Gemini ``generateContent`` REST API."""

    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        base_url: str = GEMINI_BASE_URL,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._base_url = base_url
        self._transport = transport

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
            raise LLMUnavailableError(f"{_NOT_AVAILABLE}: the configured language model does not exist.")
        if response.is_error:
            logger.warning("Gemini health check rejected: %d %s", response.status_code, _error_message(response))
            raise LLMUnavailableError(f"{_NOT_AVAILABLE}: the language model rejected the server's credentials.")

    async def chat(self, messages: list[ChatMessage], *, json_schema: dict[str, Any]) -> LLMCompletion:
        """Return one deterministic completion constrained to ``json_schema``."""
        started = time.perf_counter()
        try:
            async with self._http(_CHAT_TIMEOUT) as http:
                response = await http.post(
                    f"/models/{self._model}:generateContent", json=_request_body(messages, json_schema)
                )
        except httpx.TimeoutException as error:
            raise LLMError("The language model took too long to answer. Try again later.") from error
        except (httpx.HTTPError, httpx.InvalidURL) as error:
            logger.warning("Gemini chat failed: %s", type(error).__name__)
            raise LLMError("The language model could not process the document. Try again later.") from error

        completion = self._read_answer(response, time.perf_counter() - started)
        telemetry = completion.telemetry
        logger.info(
            "Gemini %s: prompt_tokens=%d completion_tokens=%d seconds=%.2f",
            self._model,
            telemetry.prompt_tokens,
            telemetry.completion_tokens,
            telemetry.seconds,
        )
        return completion

    @staticmethod
    def _read_answer(response: httpx.Response, seconds: float) -> LLMCompletion:
        if response.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise LLMError("The language model is busy right now. Try again in a minute.")
        if response.is_error:
            # A 400 here usually means Gemini rejected the request or schema; its message says which.
            logger.warning("Gemini rejected the request: %d %s", response.status_code, _error_message(response))
            raise LLMError("The language model could not process the document. Try again later.")
        try:
            body = response.json()
            candidate = body["candidates"][0]
            # A model that spends its whole token budget thinking finishes with MAX_TOKENS and no parts at all.
            text = "".join(part.get("text", "") for part in candidate.get("content", {}).get("parts", []))
            finish_reason = candidate.get("finishReason", "STOP")
            usage = body.get("usageMetadata", {})
        except (ValueError, KeyError, IndexError, TypeError, AttributeError) as error:
            # No candidate also covers a prompt blocked by Gemini's safety filters.
            logger.warning("Gemini returned no usable answer: %s", type(error).__name__)
            raise LLMError("The language model could not process the document. Try again later.") from error
        if finish_reason == "MAX_TOKENS":
            raise LLMError("The document is too long for the language model to summarize reliably.")
        if finish_reason != "STOP" or not text.strip():
            logger.warning("Gemini stopped with finishReason=%s", finish_reason)
            raise LLMError("The language model could not process the document. Try again later.")
        return LLMCompletion(
            text,
            LLMTelemetry(
                prompt_tokens=usage.get("promptTokenCount", 0),
                completion_tokens=usage.get("candidatesTokenCount", 0),
                seconds=seconds,
            ),
        )


def get_llm_client() -> LLMClient:
    """FastAPI dependency providing the extraction model. A blank ``GEMINI_API_KEY`` disables extraction."""
    return GeminiClient(settings.GEMINI_API_KEY, settings.GEMINI_MODEL)
