# ==============================================================
# app/api/routes.py — All API Endpoints
# Upload → SSE OCR Stream → AI Analysis (3-phase pipeline)
# ==============================================================

import os
import uuid
from typing import Dict

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse
from loguru import logger

from app.config import get_settings
from app.models.schemas import (
    UploadResponse,
    AnalyzeRequest,
    ExtractionResult,
    OCRJob,
    JobStatus,
)
from app.services.ocr import process_ocr_stream
from app.services.analyzer import analyze_document


router = APIRouter(prefix="/api", tags=["e-Tappal"])

# In-memory job store (swap with Redis/DB for horizontal scaling)
_jobs: Dict[str, OCRJob] = {}


# ── Health Check ───────────────────────────────────────────────

@router.get("/health")
async def health_check():
    settings = get_settings()
    info = {
        "status": "healthy",
        "version": settings.APP_VERSION,
        "llm_provider": settings.DEFAULT_LLM_PROVIDER,
        "llm_model": settings.DEFAULT_LLM_MODEL,
    }
    # Add Azure-specific details when relevant
    if settings.DEFAULT_LLM_PROVIDER.lower() == "azure_openai":
        info["azure_endpoint"] = settings.AZURE_OPENAI_ENDPOINT
        info["azure_deployment"] = settings.AZURE_OPENAI_DEPLOYMENT
        info["azure_api_version"] = settings.AZURE_OPENAI_API_VERSION
    return info


# ── Phase 1a: Upload PDF ──────────────────────────────────────

@router.post("/upload", response_model=UploadResponse)
async def upload_pdf(
    file: UploadFile = File(...),
    dpi: str = Form("300"),
):
    """
    Accepts a PDF file and returns a job_id.
    The client then connects to /api/stream/ocr/{job_id} for progress.
    """
    settings = get_settings()

    # Validate file type
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    # Validate file size
    content = await file.read()
    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds {settings.MAX_FILE_SIZE_MB}MB limit.",
        )

    # Validate DPI
    try:
        dpi_val = int(dpi)
        if dpi_val not in (150, 200, 300, 400, 600):
            raise ValueError
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="DPI must be one of: 150, 200, 300, 400, 600",
        )

    # Save to temp directory
    job_id = str(uuid.uuid4())
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    file_path = os.path.join(settings.UPLOAD_DIR, f"{job_id}.pdf")

    with open(file_path, "wb") as f:
        f.write(content)

    # Register job
    _jobs[job_id] = OCRJob(
        job_id=job_id,
        status=JobStatus.PENDING,
        file_path=file_path,
        dpi=dpi_val,
    )

    logger.info(f"PDF uploaded: {file.filename} → job {job_id} (DPI: {dpi_val})")
    return UploadResponse(job_id=job_id)


# ── Phase 1b: Stream OCR Progress (SSE) ──────────────────────

@router.get("/stream/ocr/{job_id}")
async def stream_ocr_progress(job_id: str):
    """
    Server-Sent Events endpoint.
    Streams real-time OCR progress per page, then emits
    the final combined text in an `ocr_complete` event.
    """
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    if not os.path.exists(job.file_path):
        raise HTTPException(status_code=410, detail="PDF file no longer available.")

    job.status = JobStatus.PROCESSING
    logger.info(f"Starting OCR stream for job {job_id}")

    return StreamingResponse(
        process_ocr_stream(pdf_path=job.file_path, dpi=job.dpi),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # disable nginx buffering
        },
    )


# ── Phase 2: AI Analysis ─────────────────────────────────────

@router.post("/analyze", response_model=ExtractionResult)
async def analyze_ocr_text(request: AnalyzeRequest):
    """
    Receives the verified/edited OCR text and runs it through
    the Agno extraction agent. Returns structured metadata.
    """
    logger.info(f"Analyze request: {len(request.ocr_text)} chars of OCR text")

    try:
        result = await analyze_document(request.ocr_text)
        return result
    except Exception as exc:
        logger.error(f"Analysis endpoint error: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))


# ── Job Status (optional utility) ─────────────────────────────

@router.get("/job/{job_id}")
async def get_job_status(job_id: str):
    """Check the status of a specific OCR job."""
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job