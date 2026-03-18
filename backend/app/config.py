# ==============================================================
# app/config.py — Centralized configuration from .env
# Uses absolute path to .env so it works regardless of CWD.
# Also calls load_dotenv() explicitly as belt-and-suspenders.
# ==============================================================

import os
import platform
from pathlib import Path
from typing import Optional
from functools import lru_cache

from dotenv import load_dotenv
from pydantic_settings import BaseSettings


# ── Resolve the project root (where run.py / .env lives) ──────
# This file is at:  project_root/app/config.py
# So parent.parent = project_root
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = PROJECT_ROOT / ".env"

# Explicitly load .env into os.environ BEFORE pydantic reads it.
# This is the fix for Windows — pydantic-settings' relative path
# resolution doesn't always work with `uv run` or from subfolders.
if ENV_FILE.exists():
    load_dotenv(ENV_FILE, override=True)
    print(f"[config] Loaded .env from: {ENV_FILE}")
else:
    print(f"[config] WARNING: No .env found at: {ENV_FILE}")


# ── Helper functions ───────────────────────────────────────────

def _detect_tesseract() -> str:
    """Auto-detect Tesseract path based on OS."""
    if platform.system() == "Windows":
        win_path = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
        if os.path.exists(win_path):
            return win_path
    return "tesseract"


def _detect_ollama_url() -> str:
    """Use localhost for Windows/macOS, Docker internal for containers."""
    if os.path.exists("/.dockerenv"):
        return "http://host.docker.internal:11434"
    return "http://localhost:11434"


# ── Settings class ─────────────────────────────────────────────

class Settings(BaseSettings):
    """
    All configuration is loaded from environment variables / .env file.
    Fields are grouped by concern for readability.
    """

    # ── Server ──────────────────────────────────────────────
    APP_NAME: str = "e-Tappal Assist API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    CORS_ORIGINS: str = "*"

    # ── LLM Provider ───────────────────────────────────────
    DEFAULT_LLM_PROVIDER: str = "azure_openai"          # ollama | openai | azure_openai | groq
    DEFAULT_LLM_MODEL: str = "gpt-5.2-chat"
    DEFAULT_LLM_BASE_URL: Optional[str] = "https://syste-mmuo428a-eastus2.cognitiveservices.azure.com/"
    DEFAULT_LLM_API_KEY: Optional[str] = os.getenv("AZURE_OPENAI_API_KEY")

    # ── Azure OpenAI (only when provider = azure_openai) ───
    AZURE_OPENAI_ENDPOINT: Optional[str] = "https://syste-mmuo428a-eastus2.cognitiveservices.azure.com/"
    AZURE_OPENAI_API_KEY: Optional[str] = os.getenv("AZURE_OPENAI_API_KEY")
    AZURE_OPENAI_DEPLOYMENT: Optional[str] = "gpt-5.2-chat"
    AZURE_OPENAI_API_VERSION: str = "2024-12-01-preview"

    # ── Embedding (for future RAG / vector search) ─────────
    EMBEDDING_MODEL: str = "nomic-embed-text"
    EMBEDDING_DIMENSIONS: int = 768
    EMBEDDING_BASE_URL: Optional[str] = None

    # ── OCR Settings ───────────────────────────────────────
    TESSERACT_CMD: Optional[str] = None
    OCR_LANGUAGES: str = "guj+eng"
    DEFAULT_DPI: int = 300
    OCR_CONTRAST: float = 2.0
    MAX_FILE_SIZE_MB: int = 50

    # ── Storage ────────────────────────────────────────────
    UPLOAD_DIR: str = "temp_uploads"

    # ── Computed properties ────────────────────────────────

    @property
    def tesseract_path(self) -> str:
        return self.TESSERACT_CMD or _detect_tesseract()

    @property
    def llm_base_url(self) -> str:
        return self.DEFAULT_LLM_BASE_URL or _detect_ollama_url()

    @property
    def embedding_base_url_resolved(self) -> str:
        return self.EMBEDDING_BASE_URL or f"{self.llm_base_url}/v1"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",")]

    model_config = {
        # Absolute path — works on Windows regardless of CWD
        "env_file": str(ENV_FILE),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


@lru_cache()
def get_settings() -> Settings:
    """Cached singleton — avoids re-reading .env on every call."""
    return Settings()