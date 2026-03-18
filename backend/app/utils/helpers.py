# ==============================================================
# app/utils/helpers.py — Shared utility functions
# ==============================================================

import re
from typing import Optional


def sanitize_filename(filename: str) -> str:
    """Remove unsafe characters from uploaded filenames."""
    return re.sub(r"[^\w\-.]", "_", filename)


def truncate_text(text: str, max_chars: int = 50000) -> str:
    """
    Truncate OCR text to stay within LLM context limits.
    Most Ollama models have 4k-8k context; OpenAI models go up to 128k.
    This is a safety net — the caller should pick a sensible limit.
    """
    if len(text) <= max_chars:
        return text
    return text[:max_chars] + "\n\n[... truncated due to length ...]"


def clean_ocr_text(text: str) -> str:
    """
    Light cleanup of OCR artifacts without destroying Gujarati script.
    - Collapse excessive whitespace
    - Remove isolated special characters
    """
    # Collapse multiple blank lines into max 2
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Collapse spaces (but not newlines)
    text = re.sub(r"[ \t]{3,}", "  ", text)
    return text.strip()


def estimate_tokens(text: str) -> int:
    """Rough token estimate: ~4 chars per token for mixed Gujarati/English."""
    return len(text) // 4
