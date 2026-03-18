# ==============================================================
# app/services/llm.py — LLM Provider Factory
# Reads DEFAULT_LLM_PROVIDER from .env and returns the matching
# Agno model instance (Ollama, OpenAI, Azure OpenAI, Groq, etc.)
# ==============================================================

from loguru import logger
from app.config import get_settings


def build_model():
    """
    Factory that returns an Agno Model instance based on the
    DEFAULT_LLM_PROVIDER env var.

    Supported providers:
      - ollama        → agno.models.ollama.Ollama
      - openai        → agno.models.openai.OpenAIChat
      - azure_openai  → agno.models.azure.AzureOpenAI
      - groq          → agno.models.groq.Groq

    All connection details (model id, base_url, api_key) come
    from the Settings object so there is zero hard-coding.
    """
    settings = get_settings()
    provider = settings.DEFAULT_LLM_PROVIDER.lower().strip()
    model_id = settings.DEFAULT_LLM_MODEL

    logger.info(f"Initializing LLM provider: {provider} | model: {model_id}")

    # ── Ollama (local inference) ──────────────────────────
    if provider == "ollama":
        from agno.models.ollama import Ollama

        host = settings.llm_base_url
        return Ollama(id=model_id, host=host)

    # ── OpenAI (direct API) ───────────────────────────────
    elif provider == "openai":
        from agno.models.openai import OpenAIChat

        kwargs = {"id": model_id}
        if settings.DEFAULT_LLM_API_KEY:
            kwargs["api_key"] = settings.DEFAULT_LLM_API_KEY
        if settings.DEFAULT_LLM_BASE_URL:
            kwargs["base_url"] = settings.DEFAULT_LLM_BASE_URL
        return OpenAIChat(**kwargs)

    # ── Azure OpenAI ──────────────────────────────────────
    elif provider == "azure_openai":
        from agno.models.azure import AzureOpenAI

        # Validate required Azure config
        if not settings.AZURE_OPENAI_ENDPOINT:
            raise ValueError("AZURE_OPENAI_ENDPOINT is required for azure_openai provider")
        if not settings.AZURE_OPENAI_API_KEY:
            raise ValueError("AZURE_OPENAI_API_KEY is required for azure_openai provider")

        # Deployment name defaults to model name if not set separately
        deployment = settings.AZURE_OPENAI_DEPLOYMENT or model_id

        logger.info(
            f"Azure OpenAI — endpoint: {settings.AZURE_OPENAI_ENDPOINT} | "
            f"deployment: {deployment} | api_version: {settings.AZURE_OPENAI_API_VERSION}"
        )

        return AzureOpenAI(
            id=model_id,
            api_key=settings.AZURE_OPENAI_API_KEY,
            azure_endpoint=settings.AZURE_OPENAI_ENDPOINT,
            azure_deployment=deployment,
            api_version=settings.AZURE_OPENAI_API_VERSION,
        )

    # ── Groq (fast cloud inference) ───────────────────────
    elif provider == "groq":
        from agno.models.groq import Groq

        kwargs = {"id": model_id}
        if settings.DEFAULT_LLM_API_KEY:
            kwargs["api_key"] = settings.DEFAULT_LLM_API_KEY
        return Groq(**kwargs)

    else:
        raise ValueError(
            f"Unsupported LLM provider: '{provider}'. "
            "Choose from: ollama, openai, azure_openai, groq"
        )