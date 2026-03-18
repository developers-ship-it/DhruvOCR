# ==============================================================
# app/services/ocr.py — OCR Processing Service
# Converts PDF pages → enhanced images → Tesseract OCR text.
# Yields SSE-compatible progress events for real-time streaming.
# ==============================================================

import os
import json
import asyncio
from typing import AsyncGenerator

import fitz  # PyMuPDF
import pytesseract
from PIL import Image, ImageEnhance, ImageFilter
from loguru import logger

from app.config import get_settings


def _configure_tesseract():
    """Set Tesseract binary path from config."""
    settings = get_settings()
    pytesseract.pytesseract.tesseract_cmd = settings.tesseract_path


def _preprocess_image(img: Image.Image, contrast: float = 2.0) -> Image.Image:
    """
    Convert to grayscale, boost contrast, and sharpen.
    These steps dramatically improve OCR accuracy for
    scanned Gujarati government documents.
    """
    gray = img.convert("L")
    enhanced = ImageEnhance.Contrast(gray).enhance(contrast)
    sharpened = enhanced.filter(ImageFilter.SHARPEN)
    return sharpened


def extract_text_from_page(page: fitz.Page, dpi: int, contrast: float) -> str:
    """Render a single PDF page to image and run OCR."""
    settings = get_settings()

    zoom = dpi / 72
    mat = fitz.Matrix(zoom, zoom)
    pix = page.get_pixmap(matrix=mat)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

    processed = _preprocess_image(img, contrast)
    text = pytesseract.image_to_string(processed, lang=settings.OCR_LANGUAGES)
    return text


async def process_ocr_stream(
    pdf_path: str,
    dpi: int = 300,
) -> AsyncGenerator[str, None]:
    """
    Generator that yields SSE events as each PDF page is processed.

    Events emitted:
      - rendering  → PDF opened, starting page processing
      - ocr        → per-page progress update
      - ocr_complete → final combined text
      - error      → something went wrong
    """
    _configure_tesseract()
    settings = get_settings()

    try:
        yield _sse({"step": "rendering", "status": "started"})
        await asyncio.sleep(0.3)  # small delay so the client can render UI

        doc = fitz.open(pdf_path)
        total_pages = len(doc)
        full_text: list[str] = []

        for i, page in enumerate(doc):
            page_num = i + 1
            yield _sse({
                "step": "ocr",
                "page": page_num,
                "total_pages": total_pages,
                "status": "processing",
            })

            # Run CPU-heavy OCR in a thread so we don't block the event loop
            text = await asyncio.to_thread(
                extract_text_from_page,
                page,
                dpi,
                settings.OCR_CONTRAST,
            )
            full_text.append(f"--- Page {page_num} ---\n{text}")

            yield _sse({
                "step": "ocr",
                "page": page_num,
                "total_pages": total_pages,
                "status": "done",
            })

        doc.close()
        combined = "\n\n".join(full_text)

        if not combined.strip():
            yield _sse({"error": "No text could be extracted from the PDF."})
            return

        yield _sse({"step": "ocr_complete", "raw_text": combined})
        logger.info(f"OCR complete: {total_pages} pages, {len(combined)} chars")

    except Exception as exc:
        logger.error(f"OCR processing failed: {exc}")
        yield _sse({"error": str(exc)})

    finally:
        # Cleanup temp file
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
            logger.debug(f"Cleaned up temp file: {pdf_path}")


def _sse(data: dict) -> str:
    """Format a dict as an SSE data line."""
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"