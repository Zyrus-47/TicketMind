"""Gemini chat model factory and structured-output invocation wrapper."""

from __future__ import annotations

from typing import Any, TypeVar

from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, ValidationError

from app.config import get_settings

T = TypeVar("T", bound=BaseModel)

_PLACEHOLDER_KEYS = {"", "your_gemini_api_key_here", "replace_me"}
_QUOTA_MARKERS = (
    "429",
    "resource_exhausted",
    "resourceexhausted",
    "quota",
    "rate limit",
    "rate_limit",
    "too many requests",
)


class AgentLLMError(RuntimeError):
    """Base error for LLM invocation failures."""


class LLMConfigurationError(AgentLLMError):
    """Raised when GEMINI_API_KEY is missing or invalidly configured."""


class LLMQuotaError(AgentLLMError):
    """Raised when Gemini API quota or rate limits are exhausted."""


class LLMUnavailableError(AgentLLMError):
    """Raised when Gemini API is unreachable or returns an invalid payload."""


def resolve_gemini_credentials(
    *,
    api_key_override: str | None = None,
    model_override: str | None = None,
) -> tuple[str, str]:
    """Resolve Gemini API key and model name from override or environment settings."""
    settings = get_settings()
    api_key = (api_key_override if api_key_override is not None else settings.gemini_api_key).strip()
    model_name = (model_override if model_override is not None else settings.gemini_model).strip()
    if not model_name:
        model_name = "gemini-3.5-flash-lite"

    if api_key.lower() in _PLACEHOLDER_KEYS:
        raise LLMConfigurationError(
            "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in backend/.env "
            "or provide an X-Gemini-API-Key header to run live AI agents."
        )

    return api_key, model_name


def get_gemini_chat_model(
    *,
    api_key_override: str | None = None,
    model_override: str | None = None,
    temperature: float = 0.0,
) -> ChatGoogleGenerativeAI:
    """Create a configured LangChain ChatGoogleGenerativeAI client."""
    api_key, model_name = resolve_gemini_credentials(
        api_key_override=api_key_override,
        model_override=model_override,
    )
    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=temperature,
        max_retries=1,
    )


def _is_quota_error(exc: Exception) -> bool:
    detail = f"{type(exc).__name__}: {exc}".lower()
    return any(marker in detail for marker in _QUOTA_MARKERS)


def invoke_structured_llm(
    llm: Any,
    messages: Any,
    output_schema: type[T],
) -> T:
    """Invoke a LangChain chat model with Pydantic structured output and clean error mapping.

    Never silently fabricates responses on provider failure or quota exhaustion.
    """
    try:
        structured_runnable = llm.with_structured_output(output_schema)
        raw_result = structured_runnable.invoke(messages)
    except AgentLLMError:
        raise
    except Exception as exc:
        if _is_quota_error(exc):
            raise LLMQuotaError(
                "Gemini API quota or rate limit was exceeded. Please wait or verify your API billing/quota."
            ) from exc
        if "modelnotfound" in type(exc).__name__.lower() or "404" in str(exc):
            raise LLMUnavailableError(
                f"Configured Gemini model is unavailable ({type(exc).__name__}). "
                "Update GEMINI_MODEL in backend/.env (e.g. gemini-3.5-flash-lite)."
            ) from exc
        raise LLMUnavailableError(
            f"Gemini API request failed ({type(exc).__name__}). Verify network access and API key."
        ) from exc

    if raw_result is None:
        raise LLMUnavailableError("Gemini returned an empty structured response.")

    if isinstance(raw_result, output_schema):
        return raw_result

    try:
        if isinstance(raw_result, BaseModel):
            return output_schema.model_validate(raw_result.model_dump())
        if isinstance(raw_result, dict):
            return output_schema.model_validate(raw_result)
    except ValidationError as exc:
        raise LLMUnavailableError(
            f"Gemini response failed structured schema validation: {exc.error_count()} error(s)."
        ) from exc

    raise LLMUnavailableError(
        f"Unexpected structured output type from Gemini: {type(raw_result).__name__}."
    )
